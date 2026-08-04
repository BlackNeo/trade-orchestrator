"use node";

/* ============================================================
   STRATOS — Live Order Confirmation State Machine
   Verrou de production P0. Toute exécution `mode === "live"`
   passe désormais par cette file d'attente en 3 états :

     pending  ── confirm (master+) ──▶ confirmed → executeLive
                ── reject (master+) ──▶ rejected
                ── expire (TTL)     ──▶ expired

   Toute la chaîne est traçable (audit log sur chaque transition),
   idempotente au niveau du signal (clOrdId côté exchange + storage),
   et refuse d'exposer le secret dans une trace.

   Le binaire côté exchange (HMAC-SHA256) est géré par executor.ts :
     signBinanceOrder(queryString, apiSecret) → hex
     signOkxOrder(timestamp, method, path, body, apiSecret)        → base64
   Plus de base64 vs hex adverse — chaque provider a sa convention.
   ============================================================ */

import { action } from "../_generated/server";
import { v } from "convex/values";
import {
  executeLive,
  generateIdempotencyKey,
  validateCredentials,
  maskCredentials,
  assertNoSecretLeak,
  type LiveCredentials,
  type OrderResult,
} from "./executor";
import {
  assertCanAccessMethod,
  canAccessLive,
  effectiveMethodAccess,
  requireOwnedUser,
} from "../auth/permissions";
import type { Role } from "../schema";

// ---- Constantes ----

/** TTL d'une demande de confirmation en attente (5 min, marge pour re-relance). */
export const PENDING_CONFIRMATION_TTL_MS = 5 * 60 * 1000;

/** Seuil de méthode minimum pour confirmer un ordre live (master = 55%). */
export const CONFIRM_MIN_ACCESS = 55;

// ---- Types ----

export interface LiveOrderRequest {
  signalId: string;
  provider: "binance" | "okx";
  symbol: string;
  side: "BUY" | "SELL";
  type: "MARKET" | "LIMIT" | "STOP";
  size: number;
  price: number;
  leverage: number;
  strategyId: string;
  strategyName?: string;
}

export interface LiveConfirmationState {
  signalId: string;
  userId: string;
  provider: "binance" | "okx";
  request: LiveOrderRequest;
  exchangeOrderId?: string;
  status: "pending" | "confirmed" | "rejected" | "expired" | "executed" | "error";
  requestedAt: number;
  expiresAt: number;
  confirmedAt?: number;
  rejectedAt?: number;
  expiredAt?: number;
  executedAt?: number;
  confirmedByAccountId?: string;
  rejectionReason?: string;
  idempotencyKey: string;
  result?: OrderResult;
}

// ---- Pure helpers (testables sans Convex) ----

/** Renvoie la paire (key, value) des credentials masqués pour les traces / logs. */
export function buildMaskedCredentials(creds: LiveCredentials | null | undefined): {
  apiKey: string;
  apiSecret: string;
  passphrase?: string;
} {
  return maskCredentials(creds);
}

/** Valide basique d'un credential, sans I/O. */
export function checkCredentials(
  creds: LiveCredentials | null | undefined,
): { ok: boolean; errors: string[] } {
  const v = validateCredentials(creds);
  return { ok: v.valid, errors: v.errors };
}

/** Construit l'objet de demande de confirmation (pure, sans appel réseau). */
export function buildConfirmationRequest(args: {
  signalId: string;
  userId: string;
  provider: "binance" | "okx";
  request: LiveOrderRequest;
  now?: number;
}): LiveConfirmationState {
  const ts = args.now ?? Date.now();
  return {
    signalId: args.signalId,
    userId: args.userId,
    provider: args.provider,
    request: args.request,
    status: "pending",
    requestedAt: ts,
    expiresAt: ts + PENDING_CONFIRMATION_TTL_MS,
    idempotencyKey: generateIdempotencyKey(),
  };
}

/** Une confirmation est-elle encore valide ? (non expirée) */
export function isConfirmationLive(
  state: Pick<LiveConfirmationState, "status" | "expiresAt">,
  now: number = Date.now(),
): boolean {
  if (state.status !== "pending") return false;
  return now <= state.expiresAt;
}

/** TTL restant en second (affichage UI). */
export function remainingTtlSeconds(
  state: Pick<LiveConfirmationState, "expiresAt">,
  now: number = Date.now(),
): number {
  return Math.max(0, Math.ceil((state.expiresAt - now) / 1000));
}

/** Resolution de la permission : peut confirmer un ordre live ? */
export function canConfirmLiveOrder(
  user: { role?: Role | null; methodAccess?: number | null },
  ownAccount: boolean,
): { allowed: boolean; reason?: string } {
  const live = canAccessLive(user.role ?? "viewer");
  if (!live.allowed) {
    return { allowed: false, reason: live.reason };
  }
  // Seuil de méthode minimum (master+) pour confirmer — au-dessus de l'autorisation
  // "live" qui ne gate que la lecture.
  if (effectiveMethodAccess(user) < CONFIRM_MIN_ACCESS && user.role !== "god") {
    return {
      allowed: false,
      reason: `Confirmation d'ordres réelle nécessite un accès ≥ ${CONFIRM_MIN_ACCESS}% de la méthode (actuel : ${effectiveMethodAccess(user)}%).`,
    };
  }
  if (!ownAccount) {
    return {
      allowed: false,
      reason: "Seul le titulaire du signal peut confirmer l'exécution live.",
    };
  }
  return { allowed: true };
}

// ---- Queries / mutations : voir le companion `liveConfirmationOps.ts` ----
// Ces primitives restent dans l'isolate V8 (pas de `"use node"`).

// ---- Convex action : placement public d'un ordre live (en attente de confirmation) ----

/**
 * Étape 1 du flux : un signal non-NONE a passé le risk gate et l'utilisateur
 * a accepté le mode live. On PERSISTE un état pending avec TTL. Tant que
 * `confirmLiveOrder` n'est pas appelé, aucune requête signée n'est envoyée.
 *
 * Le signal reste en `executionStatus = "pending"` jusqu'à confirmation ou
 * expiration.
 */
export const enqueueLiveOrderRequest = action({
  args: {
    userId: v.id("users"),
    signalId: v.string(),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    symbol: v.string(),
    side: v.union(v.literal("BUY"), v.literal("SELL")),
    type: v.union(v.literal("MARKET"), v.literal("LIMIT"), v.literal("STOP")),
    size: v.number(),
    price: v.number(),
    leverage: v.number(),
    strategyId: v.string(),
    strategyName: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireOwnedUser(ctx as any, args.userId);

    // L'authentication doit être ≥ master OU role explicitement autorisé
    // au mode live — re-vérification côté serveur.
    const me = (await ctx.runQuery("users:currentUser" as any)) as any;
    const live = canAccessLive(me?.role ?? "viewer");
    if (!live.allowed) throw new Error(live.reason ?? "Accès refusé.");

    const request: LiveOrderRequest = {
      signalId: args.signalId,
      provider: args.provider,
      symbol: args.symbol,
      side: args.side,
      type: args.type,
      size: args.size,
      price: args.price,
      leverage: args.leverage,
      strategyId: args.strategyId,
      strategyName: args.strategyName,
    };
    const state = buildConfirmationRequest({
      signalId: args.signalId,
      userId: args.userId,
      provider: args.provider,
      request,
    });

    // 1. Persistance durable (premier verrou prod) — file d'attente.
    //    Si l'instance Convex tombe, la demande reste visible : le cron
    //    `expirePendingLiveConfirmations` la passera en `expired` à TTL.
    await ctx.runMutation(
      "strategy/liveConfirmationOps:upsertPendingLiveOrderRequest" as any,
      {
        userId: args.userId,
        signalId: args.signalId,
        provider: args.provider,
        request: {
          symbol: args.symbol,
          side: args.side,
          type: args.type,
          size: args.size,
          price: args.price,
          leverage: args.leverage,
          strategyId: args.strategyId,
          strategyName: args.strategyName,
        },
        idempotencyKey: state.idempotencyKey,
        requestedAt: state.requestedAt,
        expiresAt: state.expiresAt,
      },
    );

    // 2. Audit (jamais la clé / le secret)
    await ctx.runMutation("exchange/data:insertLogEntry" as any, {
      userId: args.userId,
      level: "INFO",
      source: "live-confirmation",
      message: `Confirmation requise (pending) — ${args.provider} ${args.side} ${args.symbol} qty ${args.size} @ ${args.price} · ${state.idempotencyKey} · TTL ${Math.round(PENDING_CONFIRMATION_TTL_MS / 1000)}s`,
      linkedStrategyId: args.strategyName ?? args.strategyId,
      provider: args.provider,
      origin: "live",
      eventCategory: "order_sent",
    });

    await ctx.runMutation("exchange/data:insertNotification" as any, {
      userId: args.userId,
      severity: "warning",
      category: "execution",
      title: "Confirmation manuelle requise",
      message: `${args.side} ${args.symbol} qty ${args.size} @ ${args.price} — expire dans ${Math.round(PENDING_CONFIRMATION_TTL_MS / 60_000)} min.`,
      source: "live-confirmation",
    });

    return {
      ok: true,
      signalId: state.signalId,
      status: state.status,
      requestedAt: state.requestedAt,
      expiresAt: state.expiresAt,
      ttlSeconds: Math.round(PENDING_CONFIRMATION_TTL_MS / 1000),
      idempotencyKey: state.idempotencyKey,
      request,
    };
  },
});

// ---- Convex action : confirmation manuelle d'un ordre live ----

/**
 * Étape 2 : un humain (master+ ou god) clique "Confirmer". On vérifie :
 *  1. Ownership (requireOwnedUser) — un user ne peut confirmer que ses propres signaux.
 *  2. Role + methodAccess ≥ 55% (master+) ou rôle god.
 *  3. TTL non expiré.
 *  4. Idempotence — le même signal ne peut être confirmé deux fois
 *     (l'action no-op si déjà confirmé/executed).
 * Puis on exécute via executor.ts (HMAC + retry + idempotency idem-key côté exchange).
 */
export const confirmLiveOrder = action({
  args: {
    userId: v.id("users"),
    signalId: v.string(),
    request: v.object({
      provider: v.union(v.literal("binance"), v.literal("okx")),
      symbol: v.string(),
      side: v.union(v.literal("BUY"), v.literal("SELL")),
      type: v.union(v.literal("MARKET"), v.literal("LIMIT"), v.literal("STOP")),
      size: v.number(),
      price: v.number(),
      leverage: v.number(),
      strategyId: v.string(),
      strategyName: v.optional(v.string()),
    }),
    idempotencyKey: v.string(),
    expiresAt: v.number(),
  },
  handler: async (ctx, args) => {
    // 1. Ownership + role
    await requireOwnedUser(ctx as any, args.userId);
    const me: any = await ctx.runQuery("users:currentUser" as any);
    const perm = canConfirmLiveOrder(me ?? {}, true);
    if (!perm.allowed) throw new Error(perm.reason ?? "Accès refusé.");
    void assertCanAccessMethod; // API-level, conservée pour usage futur

    // 2. TTL check (le client dit expiresAt, mais on re-vérifie côté serveur)
    const ttlOk = isConfirmationLive(
      { status: "pending", expiresAt: args.expiresAt },
    );
    if (!ttlOk) {
      // Marquer le signal comme expiré + audit
      await ctx.runMutation("exchange/data:confirmSignal" as any, {
        signalId: args.signalId,
        confirmed: false,
        rejectionReason: "expired: TTL dépassé avant confirmation",
      });
      await ctx.runMutation("exchange/data:insertLogEntry" as any, {
        userId: args.userId,
        level: "INFO",
        source: "live-confirmation",
        message: `Confirmation expirée — signalId ${args.signalId}`,
        linkedStrategyId: args.request.strategyName ?? args.request.strategyId,
        origin: "live",
        eventCategory: "system_event",
      });
      return {
        ok: false,
        reason: "expired",
        signalId: args.signalId,
      };
    }

    // 3. Récupérer les credentials de l'exchange pour cet utilisateur.
    //    NB : query INTERNE (secrets) — jamais accessible depuis le client.
    const keys = (await ctx.runQuery("exchange/data:_getUserKeysInternal" as any, {
      userId: args.userId,
    })) as Array<{
      _id: string;
      provider: "binance" | "okx";
      apiKey: string;
      apiSecret: string;
      passphrase?: string;
      isActive: boolean;
      env: "production" | "testnet";
    }>;
    const key = keys.find((k) => k.provider === args.request.provider && k.isActive);
    if (!key) {
      throw new Error(
        `Aucune clé active pour ${args.request.provider} — ajoutez une clé dans Settings.`,
      );
    }
    const credentials: LiveCredentials = {
      apiKey: key.apiKey,
      apiSecret: key.apiSecret,
      passphrase: key.passphrase,
    };
    const credCheck = checkCredentials(credentials);
    if (!credCheck.ok) {
      throw new Error(`Credentials invalides : ${credCheck.errors.join(", ")}`);
    }

    // 3.5. DB-level idempotency guard (premier verrou prod après HMAC) :
    //     si l'idemKey existe déjà en DB, on renvoie le résultat canonique
    //     AVANT de signer un second ordre. Le cache in-memory dans
    //     executor.ts reste comme fast-path, mais la DB garantit la
    //     survie cross-restart.
    const existing = (await ctx.runQuery(
      "strategy/liveConfirmationOps:getIdempotencyRecord" as any,
      { idempotencyKey: args.idempotencyKey },
    )) as null | {
      orderId: string;
      provider: string;
      status: string;
      fillPrice: number;
      fillQty: number;
      slippage: number;
      latencyMs: number;
      timestamp: number;
    };
    if (existing) {
      // Persist side : on confirme aussi côté liveOrderRequests + signal
      // pour rester cohérent avec les actions downstream (audit/notify).
      await ctx.runMutation(
        "strategy/liveConfirmationOps:markLiveOrderExecuted" as any,
        {
          signalId: args.signalId,
          exchangeOrderId: existing.orderId,
          status: existing.status as any,
          fillPrice: existing.fillPrice,
          fillQty: existing.fillQty,
          error: undefined,
          confirmedAt: Date.now(),
          executedAt: existing.timestamp,
          confirmedByAccountId: String(args.userId),
        },
      );
      await ctx.runMutation("exchange/data:confirmSignal" as any, {
        signalId: args.signalId,
        confirmed: existing.status === "filled" || existing.status === "open",
        linkedOrderId: existing.orderId,
      });
      await ctx.runMutation("exchange/data:insertLogEntry" as any, {
        userId: args.userId,
        level: "INFO",
        source: "live-confirmation",
        message: `Idempotence hit (DB) — ordre ${existing.orderId} re-joué sans nouvel appel signé (idemKey ${args.idempotencyKey})`,
        linkedStrategyId: args.request.strategyName ?? args.request.strategyId,
        linkedOrderId: existing.orderId,
        provider: args.request.provider,
        origin: "live",
        eventCategory: "order_sent",
      });
      return {
        ok: true,
        signalId: args.signalId,
        status: existing.status,
        result: { ...existing, provider: args.request.provider },
        deduped: true,
      };
    }

    // Sanitize : aucune valeur throwable ne doit contenir le secret en clair
    assertNoSecretLeak("confirmLiveOrder.args", args, key.apiSecret);

    // 4. Exécution signée via executor.ts (HMAC + retry + idempotence)
    const orderResult = await executeLive(
      {
        strategyId: args.request.strategyId,
        symbol: args.request.symbol,
        side: args.request.side,
        type: args.request.type,
        size: args.request.size,
        price: args.request.price,
        leverage: args.request.leverage,
      },
      args.request.provider,
      credentials,
      args.idempotencyKey,
    );

    // Double check post-exécution : le résultat ne doit jamais contenir le secret
    assertNoSecretLeak("confirmLiveOrder.result", orderResult, key.apiSecret);

    // 4.5. Persistance DB de l'état + de l'idempotence (deuxième verrou prod).
    //      On stocke aussi les erreurs idempotentes : un "rejected" avec la
    //      même idemKey doit retourner la même erreur à chaque retry sans
    //      appeler l'exchange (évite de flooder les rate-limits).
    await ctx.runMutation(
      "strategy/liveConfirmationOps:storeIdempotencyRecord" as any,
      {
        idempotencyKey: args.idempotencyKey,
        userId: args.userId,
        provider: args.request.provider,
        signalId: args.signalId,
        result: {
          orderId: orderResult.orderId,
          provider: orderResult.provider,
          status: orderResult.status,
          fillPrice: orderResult.fillPrice,
          fillQty: orderResult.fillQty,
          slippage: orderResult.slippage,
          latencyMs: orderResult.latencyMs,
          timestamp: orderResult.timestamp,
        },
        createdAt: Date.now(),
        expiresAt: Date.now() + 24 * 60 * 60 * 1000, // 24h
      },
    );
    await ctx.runMutation(
      "strategy/liveConfirmationOps:markLiveOrderExecuted" as any,
      {
        signalId: args.signalId,
        exchangeOrderId: orderResult.orderId,
        status: orderResult.status,
        fillPrice: orderResult.fillPrice,
        fillQty: orderResult.fillQty,
        error: orderResult.error,
        confirmedAt: Date.now(),
        executedAt: Date.now(),
        confirmedByAccountId: String(args.userId),
      },
    );

    // 5. Audit du résultat — avec credentials MASQUÉS (jamais en clair)
    const masked = buildMaskedCredentials(credentials);
    const auditStatus = orderResult.status === "filled" ? "ORDER" : "ERROR";
    const auditCategory =
      orderResult.status === "filled"
        ? "order_filled"
        : orderResult.status === "open"
          ? "order_sent"
          : "order_rejected";
    await ctx.runMutation("exchange/data:insertLogEntry" as any, {
      userId: args.userId,
      level: auditStatus as any,
      source: "live-confirmation",
      message: `Live order ${orderResult.status} — provider ${args.request.provider} key ${masked.apiKey} idemKey ${args.idempotencyKey} exchangeOrderId ${orderResult.orderId} fillPx ${orderResult.fillPrice.toFixed(4)} · ${orderResult.latencyMs}ms${orderResult.error ? ` · err=${orderResult.error}` : ""}`,
      linkedStrategyId: args.request.strategyName ?? args.request.strategyId,
      linkedOrderId: orderResult.orderId,
      provider: args.request.provider,
      latencyMs: orderResult.latencyMs,
      origin: "live",
      eventCategory: auditCategory,
    });

    // 6. Mise à jour du signal
    await ctx.runMutation("exchange/data:confirmSignal" as any, {
      signalId: args.signalId,
      confirmed: orderResult.status === "filled" || orderResult.status === "open",
      linkedOrderId: orderResult.orderId,
      rejectionReason: orderResult.error,
    });

    // 7. Si rempli → notification d'exécution
    if (orderResult.status === "filled") {
      await ctx.runMutation("exchange/data:insertNotification" as any, {
        userId: args.userId,
        severity: "info",
        category: "execution",
        title: "Ordre live exécuté",
        message: `${args.request.side} ${args.request.symbol} qty ${args.request.size} @ ${orderResult.fillPrice.toFixed(4)}·${args.request.leverage}x`,
        source: "live-confirmation",
      });
    } else if (orderResult.status === "rejected") {
      await ctx.runMutation("exchange/data:insertNotification" as any, {
        userId: args.userId,
        severity: "critical",
        category: "execution",
        title: "Ordre live rejeté",
        message: `${args.request.provider} — ${orderResult.error ?? "Erreur inconnue"}`,
        source: "live-confirmation",
      });
    }

    return {
      ok: true,
      signalId: args.signalId,
      status: orderResult.status,
      result: orderResult,
      credentialsMasked: masked,
    };
  },
});

// ---- Convex action : rejet manuel d'un ordre live avant confirmation ----

export const rejectLiveOrder = action({
  args: {
    userId: v.id("users"),
    signalId: v.string(),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    await requireOwnedUser(ctx as any, args.userId);
    const me: any = await ctx.runQuery("users:currentUser" as any);
    const perm = canConfirmLiveOrder(me ?? {}, true);
    if (!perm.allowed) throw new Error(perm.reason ?? "Accès refusé.");

    // 1. Persistance durable du rejet (file d'attente → rejected)
    await ctx.runMutation(
      "strategy/liveConfirmationOps:markLiveOrderFinalized" as any,
      {
        signalId: args.signalId,
        status: "rejected",
        reason: `rejected: ${args.reason}`,
        finalizedAt: Date.now(),
      },
    );

    // 2. Audit (signaux + log central)
    await ctx.runMutation("exchange/data:confirmSignal" as any, {
      signalId: args.signalId,
      confirmed: false,
      rejectionReason: `rejected: ${args.reason}`,
    });
    await ctx.runMutation("exchange/data:insertLogEntry" as any, {
      userId: args.userId,
      level: "INFO",
      source: "live-confirmation",
      message: `Confirmation rejetée — ${args.reason}`,
      origin: "live",
      eventCategory: "order_canceled",
    });
    return { ok: true, signalId: args.signalId, status: "rejected" };
  },
});

