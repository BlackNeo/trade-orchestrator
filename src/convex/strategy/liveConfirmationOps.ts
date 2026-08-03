/* ============================================================
   Companion of `liveConfirmation.ts` — queries / internal muts
   qui PERSISTENT l'état du state-machine de confirmation live.

   Tables cibles (déclarées dans schema.ts) :
     • liveOrderRequests       : file d'attente durable des ordres
                                 signés en attente de confirmation.
     • liveOrderIdempotency    : persistance cross-restart de
                                 l'idempotencyKey → OrderResult.
                                 Le cache in-memory dans executor.ts
                                 reste comme fast-path ; cette table
                                 garantit qu'on ne re-pose JAMAIS le
                                 même ordre après un restart.

   Ce fichier ne porte PAS la directive `"use node"` :
     • queries / internalmutations = isolate V8 (Convex l'exige).
     • Les actions (`enqueueLiveOrderRequest` / `confirmLiveOrder`
       / `rejectLiveOrder`) restent dans `liveConfirmation.ts`.
   ============================================================ */

import {
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "../_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import type { Id } from "../_generated/dataModel";

// ---- Helpers pure (testables, sans I/O) ----

/** TTL par défaut d'un résultat idempotent en DB (24h). */
export const IDEMPOTENCY_DB_TTL_MS = 24 * 60 * 60 * 1000;

/** Renvoie true si l'entrée idempotente est encore valide. */
export function isIdempotencyEntryFresh(
  entry: { expiresAt: number },
  now: number = Date.now(),
): boolean {
  return entry.expiresAt > now;
}

/** Calcule la date d'expiration d'une entrée idempotente. */
export function computeIdempotencyExpiry(
  now: number = Date.now(),
  ttlMs: number = IDEMPOTENCY_DB_TTL_MS,
): number {
  return now + ttlMs;
}

// ===========================================================================
// liveOrderRequests — queries
// ===========================================================================

/** Lecture : état d'une demande de confirmation persistée. */
export const getConfirmationState = query({
  args: { signalId: v.string() },
  handler: async (ctx, args) => {
    const req = await ctx.db
      .query("liveOrderRequests")
      .withIndex("by_signal", (q) => q.eq("signalId", args.signalId))
      .first();
    if (!req) return null;
    return {
      signalId: req.signalId,
      userId: req.userId,
      provider: req.provider,
      request: req.request,
      idempotencyKey: req.idempotencyKey,
      status: req.status,
      requestedAt: req.requestedAt,
      expiresAt: req.expiresAt,
      remainingMs: Math.max(0, req.expiresAt - Date.now()),
      confirmedAt: req.confirmedAt,
      rejectedAt: req.rejectedAt,
      expiredAt: req.expiredAt,
      executedAt: req.executedAt,
      exchangeOrderId: req.exchangeOrderId,
      fillPrice: req.fillPrice,
      fillQty: req.fillQty,
      error: req.error,
      rejectionReason: req.rejectionReason,
    };
  },
});

/** Lecture interne pour actions : même chose sans check d'auth (caller
 *  côté serveur a déjà vérifié). Plus rapide que getConfirmationState
 *  car on évite le round-trip Convex Auth. */
export const _getConfirmationStateInternal = internalQuery({
  args: { signalId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("liveOrderRequests")
      .withIndex("by_signal", (q) => q.eq("signalId", args.signalId))
      .first();
  },
});

/** Liste les confirmations en attente du courant, pour l'UI Orders. */
export const listMyPendingConfirmations = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getAuthUserId(ctx);
    if (!auth) return [];
    const all = await ctx.db
      .query("liveOrderRequests")
      .withIndex("by_user", (q) => q.eq("userId", auth))
      .collect();
    return all
      .filter((r) => r.status === "pending" && r.expiresAt > Date.now())
      .sort((a, b) => a.expiresAt - b.expiresAt);
  },
});

// ===========================================================================
// liveOrderRequests — internal mutations (consumed by actions + crons)
// ===========================================================================

/** Insère une demande de confirmation en statut "pending" avec TTL.
 *  Idempotent : si une demande existe déjà pour ce signalId, on
 *  renvoie l'existante (sans toucher aux autres champs). */
export const upsertPendingLiveOrderRequest = internalMutation({
  args: {
    userId: v.id("users"),
    signalId: v.string(),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    request: v.object({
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
    requestedAt: v.number(),
    expiresAt: v.number(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("liveOrderRequests")
      .withIndex("by_signal", (q) => q.eq("signalId", args.signalId))
      .first();
    if (existing) {
      // Pas de replacement si déjà finalized (confirmed/rejected/executed).
      if (existing.status !== "pending") return existing._id;
      // Reset TTL si toujours pending.
      await ctx.db.patch(existing._id, {
        idempotencyKey: args.idempotencyKey,
        requestedAt: args.requestedAt,
        expiresAt: args.expiresAt,
      });
      return existing._id;
    }
    return await ctx.db.insert("liveOrderRequests", {
      ...args,
      status: "pending",
    });
  },
});

/** Marque la demande comme `confirmed` puis `executed` (ou `error`).
 *  Utilisé par l'action confirmLiveOrder après que le HMAC ait été
 *  signé et la réponse reçue. */
export const markLiveOrderExecuted = internalMutation({
  args: {
    signalId: v.string(),
    exchangeOrderId: v.string(),
    status: v.union(
      v.literal("filled"),
      v.literal("open"),
      v.literal("rejected"),
      v.literal("partial"),
      v.literal("canceled"),
    ),
    fillPrice: v.number(),
    fillQty: v.number(),
    error: v.optional(v.string()),
    confirmedAt: v.number(),
    executedAt: v.number(),
    confirmedByAccountId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const req = await ctx.db
      .query("liveOrderRequests")
      .withIndex("by_signal", (q) => q.eq("signalId", args.signalId))
      .first();
    if (!req) return null;
    const finalStatus =
      args.status === "rejected"
        ? "error"
        : args.status === "filled" || args.status === "open"
          ? "executed"
          : "error";
    await ctx.db.patch(req._id, {
      status: finalStatus as any,
      confirmedAt: args.confirmedAt,
      executedAt: args.executedAt,
      exchangeOrderId: args.exchangeOrderId,
      fillPrice: args.fillPrice,
      fillQty: args.fillQty,
      error: args.error,
      confirmedByAccountId: args.confirmedByAccountId,
    });
    return req._id;
  },
});

/** Refuse la demande (TTL expiré ou rejet utilisateur).
 *  Met aussi `executionStatus = expired` côté `signals`. */
export const markLiveOrderFinalized = internalMutation({
  args: {
    signalId: v.string(),
    status: v.union(
      v.literal("rejected"),
      v.literal("expired"),
    ),
    reason: v.optional(v.string()),
    finalizedAt: v.number(),
  },
  handler: async (ctx, args) => {
    const req = await ctx.db
      .query("liveOrderRequests")
      .withIndex("by_signal", (q) => q.eq("signalId", args.signalId))
      .first();
    if (!req) return null;
    await ctx.db.patch(req._id, {
      status: args.status,
      [args.status === "rejected" ? "rejectedAt" : "expiredAt"]:
        args.finalizedAt,
      rejectionReason: args.reason,
    });
    return req._id;
  },
});

// ===========================================================================
// Cron : expire les pending au cut-off
// ===========================================================================

/**
 * Cron / scheduler : passe toutes les `liveOrderRequests` pending dont
 * `expiresAt < cutoffTimestamp` au statut "expired". À câbler côté
 * `crons.ts` pour rouler toutes les 1-2 min (la TTL_pending est 5 min).
 */
export const expirePendingLiveConfirmations = internalMutation({
  args: {
    cutoffTimestamp: v.number(),
    pageSize: v.optional(v.number()),
    cursor: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const pageSize = args.pageSize ?? 100;
    const cutoff = args.cutoffTimestamp;
    // Itère avec l'index composé (status, expiresAt) — performant même
    // à très grande échelle (filtré côté serveur).
    let q = ctx.db
      .query("liveOrderRequests")
      .withIndex("by_status_expires", (q) =>
        q.eq("status", "pending").lt("expiresAt", cutoff),
      );
    if (args.cursor) q = (q as any).resume(args.cursor);
    const page = await q.take(pageSize);

    let expired = 0;
    for (const r of page) {
      await ctx.db.patch(r._id, {
        status: "expired" as any,
        expiredAt: Date.now(),
        rejectionReason: "expired: TTL dépassé (cron)",
      });
      expired++;
    }
    return {
      ok: true,
      cutoff,
      scanned: page.length,
      expired,
      hasMore: page.length === pageSize,
      cursor: page.length === pageSize ? page[page.length - 1]._id : null,
    };
  },
});

// ===========================================================================
// liveOrderIdempotency — guards cross-restart
// ===========================================================================

/** Consultation idempotente côté DB (read-only, rapide). */
export const getIdempotencyRecord = query({
  args: { idempotencyKey: v.string() },
  handler: async (ctx, args) => {
    const entry = await ctx.db
      .query("liveOrderIdempotency")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", args.idempotencyKey))
      .first();
    if (!entry) return null;
    if (!isIdempotencyEntryFresh(entry)) return null;
    return entry.result;
  },
});

/** Stocke (ou no-op si déjà présent) un résultat d'idempotence en DB.
 *  Idempotent au niveau DB : si la clé existe déjà, on garde
 *  l'entrée la plus ancienne (premier arrivé = référence canonique). */
export const storeIdempotencyRecord = internalMutation({
  args: {
    idempotencyKey: v.string(),
    userId: v.id("users"),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    signalId: v.string(),
    result: v.object({
      orderId: v.string(),
      provider: v.string(),
      status: v.string(),
      fillPrice: v.number(),
      fillQty: v.number(),
      slippage: v.number(),
      latencyMs: v.number(),
      timestamp: v.number(),
    }),
    createdAt: v.number(),
    expiresAt: v.number(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("liveOrderIdempotency")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", args.idempotencyKey))
      .first();
    if (existing && isIdempotencyEntryFresh(existing)) return existing._id;
    if (existing) {
      // Refresh : on remplace l'entrée expirée par la nouvelle référence.
      await ctx.db.patch(existing._id, args);
      return existing._id;
    }
    return await ctx.db.insert("liveOrderIdempotency", args);
  },
});

/** GC : supprime les entrées idempotence expirées (24h+).
 *  À câbler en cron quotidien pour éviter que la table grossisse. */
export const purgeExpiredIdempotencyRecords = internalMutation({
  args: {
    cutoffTimestamp: v.number(),
    pageSize: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const pageSize = args.pageSize ?? 200;
    const cutoff = args.cutoffTimestamp;
    let q = ctx.db
      .query("liveOrderIdempotency")
      .withIndex("by_expires", (q) => q.lt("expiresAt", cutoff));
    const page = await q.take(pageSize);
    let purged = 0;
    for (const r of page) {
      await ctx.db.delete(r._id);
      purged++;
    }
    return {
      ok: true,
      cutoff,
      scanned: page.length,
      purged,
      hasMore: page.length === pageSize,
    };
  },
});

// ===========================================================================
// User-facing mutation : cancel pending (depuis l'UI)
// ===========================================================================

/** Annulation manuelle côté client. Vérifie que l'utilisateur est bien
 *  le propriétaire et que la demande est encore pending non expirée. */
export const cancelMyPendingLiveOrder = mutation({
  args: {
    signalId: v.string(),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const auth = await getAuthUserId(ctx);
    if (!auth) throw new Error("Authentification requise.");
    const req = await ctx.db
      .query("liveOrderRequests")
      .withIndex("by_signal", (q) => q.eq("signalId", args.signalId))
      .first();
    if (!req) throw new Error("Demande de confirmation introuvable.");
    if (req.userId !== auth)
      throw new Error("Vous n'êtes pas le propriétaire de cette demande.");
    if (req.status !== "pending")
      throw new Error(
        `Impossible d'annuler une demande en statut ${req.status}.`,
      );
    if (req.expiresAt < Date.now())
      throw new Error("Demande déjà expirée (cron va la nettoyer).");
    await ctx.db.patch(req._id, {
      status: "rejected" as any,
      rejectedAt: Date.now(),
      rejectionReason: args.reason ?? "cancelled by user",
    });
    return { ok: true, signalId: args.signalId };
  },
});

/** Lecteur typé pour les imports côté actions — évite les `as any`
 *  dans `liveConfirmation.ts` en gardant une signature claire. */
export type LiveId = Id<"liveOrderRequests">;
