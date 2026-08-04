"use node";

import { action } from "../_generated/server";
import { v } from "convex/values";
import { fetchTicker, fetchKlines, fetchAccountBalance, fetchPositions, fetchOpenOrders, fetchServerTime, fetchExchangeInfo as fetchBinanceExchangeInfo } from "./binance";
import { fetchTicker as fetchOkxTicker, fetchKlines as fetchOkxKlines, fetchAccountBalance as fetchOkxBalance, fetchPositions as fetchOkxPositions, fetchOpenOrders as fetchOkxOrders, fetchServerTime as fetchOkxServerTime, fetchExchangeInfo as fetchOkxExchangeInfo } from "./okx";
import { classifyExchangeError, type ConnectionStatus } from "./provider";
import {
  toExchangeSymbol,
  toExchangeBar,
  type ExchangeProvider,
} from "./normalize";

// ---- Garde de séparation marché/privé ----
// La couche MARCHÉ (tickers, klines, limites) ne doit JAMAIS toucher
// aux clés API (exchangeKeys). Ces actions ne prennent aucun keyId en
// argument — si un futur appel passe un champ de type clé, on le
// refuse immédiatement. C'est le tripwire de non-régression.
const KEY_LIKE_FIELDS = ["apiKey", "apiSecret", "passphrase", "keyId", "secret"];

export function assertNoKeyUse(fnName: string, args: Record<string, unknown>): void {
  for (const field of KEY_LIKE_FIELDS) {
    if (args[field] !== undefined) {
      throw new Error(
        `${fnName}: champ réservé clé privée détecté (${field}) — la couche marché est publique.`,
      );
    }
  }
}

// ---- Sync tickers from both providers (action layer) ----

export const syncTickers = action({
  args: {
    symbols: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    assertNoKeyUse("syncTickers", args);
    const results: Array<{ symbol: string; provider: string; success: boolean; error?: string }> = [];
    const tickersToUpsert: Array<{
      symbol: string;
      provider: "binance" | "okx";
      lastPrice: number;
      price24hPct: number;
      volume24h: number;
      high24h: number;
      low24h: number;
    }> = [];

    // Fetch from Binance
    for (const symbol of args.symbols) {
      try {
        const ticker = await fetchTicker(symbol);
        tickersToUpsert.push({
          symbol,
          provider: "binance",
          lastPrice: ticker.lastPrice,
          price24hPct: ticker.price24hPct,
          volume24h: ticker.volume24h,
          high24h: ticker.high24h,
          low24h: ticker.low24h,
        });
        results.push({ symbol, provider: "binance", success: true });
      } catch (e: any) {
        results.push({ symbol, provider: "binance", success: false, error: e.message });
      }
    }

    // Fetch from OKX (format natif : BTC-USDT)
    for (const symbol of args.symbols) {
      try {
        const okxSymbol = toExchangeSymbol("okx", symbol);
        const ticker = await fetchOkxTicker(okxSymbol);
        tickersToUpsert.push({
          symbol,
          provider: "okx",
          lastPrice: ticker.lastPrice,
          price24hPct: ticker.price24hPct,
          volume24h: ticker.volume24h,
          high24h: ticker.high24h,
          low24h: ticker.low24h,
        });
        results.push({ symbol, provider: "okx", success: true });
      } catch (e: any) {
        results.push({ symbol, provider: "okx", success: false, error: e.message });
      }
    }

    // Batch upsert via mutation
    if (tickersToUpsert.length > 0) {
      await ctx.runMutation("exchange/syncMutations:upsertTickers" as any, {
        tickers: tickersToUpsert,
      });
    }

    return results;
  },
});

// ---- Sync klines for a symbol into marketKlines ----

export const syncKlines = action({
  args: {
    symbol: v.string(),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    interval: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    assertNoKeyUse("syncKlines", args);
    const limit = args.limit ?? 100;
    const p = args.provider as ExchangeProvider;
    const symbol = toExchangeSymbol(p, args.symbol);
    const bar = toExchangeBar(p, args.interval);
    const klines =
      args.provider === "binance"
        ? await fetchKlines(symbol, bar, limit)
        : await fetchOkxKlines(symbol, bar, limit);

    const now = Date.now();
    let inserted = 0;
    for (const k of klines) {
      const existing = await ctx.runQuery("exchange/data:getKlineByTime" as any, {
        symbol: args.symbol,
        interval: args.interval,
        openTime: k.openTime,
      });
      if (!existing) {
        await ctx.runMutation("exchange/data:insertKline" as any, {
          symbol: args.symbol,
          provider: args.provider,
          interval: args.interval,
          open: k.open,
          high: k.high,
          low: k.low,
          close: k.close,
          volume: k.volume,
          openTime: k.openTime,
        });
        inserted++;
      }
    }
    return { symbol: args.symbol, provider: args.provider, inserted, total: klines.length };
  },
});

// ---- Full connector diagnosis: ping → auth → permission probes ----

interface KeyDoc {
  provider: "binance" | "okx";
  apiKey: string;
  apiSecret: string;
  passphrase?: string;
  env: "production" | "testnet";
}

/** Structural ctx — only runQuery/runMutation are needed for the diagnosis. */
type DiagnosisCtx = any;

async function diagnoseKey(ctx: DiagnosisCtx, key: KeyDoc) {
  // 1. Ping (public endpoint — server time)
  const pingStart = Date.now();
  let pingMs = 0;
  let pingOk = false;
  try {
    if (key.provider === "binance") await fetchServerTime(key.env);
    else await fetchOkxServerTime(key.env);
    pingOk = true;
  } catch {
    // network / provider outage — keep elapsed time
  }
  pingMs = Date.now() - pingStart;

  // 2. Auth (private endpoint — account balance)
  const authStart = Date.now();
  let authOk = false;
  let authErr: { className: string; code: string; message: string } | null = null;
  try {
    if (key.provider === "binance") {
      await fetchAccountBalance(key.apiKey, key.apiSecret, key.env);
    } else {
      await fetchOkxBalance(key.apiKey, key.apiSecret, key.passphrase ?? "", key.env);
    }
    authOk = true;
  } catch (e: any) {
    const c = classifyExchangeError(e, key.provider);
    authErr = { className: c.className, code: c.code, message: c.message };
  }
  const authMs = Date.now() - authStart;

  // 3. Permission probes — verify which read routes are reachable
  const verified: string[] = [];
  let partial = false;
  if (authOk) {
    verified.push("read");
    const probes: Array<[string, Promise<unknown>]> = [
      [
        "read:positions",
        key.provider === "binance"
          ? fetchPositions(key.apiKey, key.apiSecret, key.env)
          : fetchOkxPositions(key.apiKey, key.apiSecret, key.passphrase ?? "", key.env),
      ],
      [
        "read:orders",
        key.provider === "binance"
          ? fetchOpenOrders(key.apiKey, key.apiSecret, key.env)
          : fetchOkxOrders(key.apiKey, key.apiSecret, key.passphrase ?? "", key.env),
      ],
    ];
    for (const [perm, probe] of probes) {
      try {
        await probe;
        verified.push(perm);
      } catch {
        partial = true;
      }
    }
  }

  // 4. Derive operational status
  let status: ConnectionStatus;
  if (!pingOk) status = "disconnected";
  else if (!authOk) status = "error";
  else if (partial) status = "partial";
  else status = "connected";

  const latencyMs = pingMs + authMs;
  const message =
    status === "connected" || status === "partial"
      ? `Connexion validée — ping ${pingMs} ms, auth ${authMs} ms, permissions vérifiées: ${verified.join(", ")}`
      : authErr
        ? `Échec [${authErr.className}] — ${authErr.message}`
        : "Passerelle injoignable (réseau).";

  return {
    success: status === "connected" || status === "partial",
    provider: key.provider,
    status,
    pingMs,
    authMs,
    latencyMs,
    errorClass: authErr?.className ?? null,
    errorCode: authErr?.code ?? null,
    message,
    permissions: verified,
    checkedAt: Date.now(),
  };
}

const connectionStatusValidator = v.union(
  v.literal("connected"),
  v.literal("disconnected"),
  v.literal("partial"),
  v.literal("error"),
  v.literal("unknown"),
);

export const diagnoseExchangeConnection = action({
  args: {
    keyId: v.id("exchangeKeys"),
    userId: v.optional(v.id("users")),
  },
  returns: v.object({
    success: v.boolean(),
    provider: v.string(),
    status: connectionStatusValidator,
    pingMs: v.number(),
    authMs: v.number(),
    latencyMs: v.number(),
    errorClass: v.optional(v.string()),
    errorCode: v.optional(v.string()),
    message: v.string(),
    permissions: v.array(v.string()),
    checkedAt: v.number(),
  }),
  handler: async (ctx, args) => {
    const key = await ctx.runQuery("exchange/data:_getKeyByIdInternal" as any, { keyId: args.keyId });
    if (!key) throw new Error("Clé introuvable");

    const diag = await diagnoseKey(ctx, key);

    // Persist health on the key
    await ctx.runMutation("exchange/data:updateKeyHealth" as any, {
      keyId: args.keyId,
      status: diag.status,
      latencyMs: diag.latencyMs,
      lastError: diag.message,
      detectedPermissions: diag.permissions,
      lastCheckedAt: diag.checkedAt,
    });
    if (diag.success) {
      await ctx.runMutation("exchange/data:markKeyActive" as any, { keyId: args.keyId });
    }

    // Trace the event into the execution log
    if (args.userId) {
      await ctx.runMutation("exchange/data:insertLogEntry" as any, {
        userId: args.userId,
        level: diag.success ? "INFO" : "ERROR",
        source: `provider:${diag.provider}`,
        message: diag.message,
      });
    }

    return {
      ...diag,
      errorClass: diag.errorClass ?? undefined,
      errorCode: diag.errorCode ?? undefined,
    };
  },
});

// ---- Backward-compatible quick test (used by Settings) ----

export const testExchangeConnection = action({
  args: {
    keyId: v.id("exchangeKeys"),
  },
  returns: v.object({
    success: v.boolean(),
    provider: v.string(),
    status: connectionStatusValidator,
    latency: v.number(),
    errorClass: v.optional(v.string()),
    errorCode: v.optional(v.string()),
    message: v.string(),
  }),
  handler: async (ctx, args) => {
    const key = await ctx.runQuery("exchange/data:_getKeyByIdInternal" as any, { keyId: args.keyId });
    if (!key) throw new Error("Clé introuvable");

    const diag = await diagnoseKey(ctx, key);

    await ctx.runMutation("exchange/data:updateKeyHealth" as any, {
      keyId: args.keyId,
      status: diag.status,
      latencyMs: diag.latencyMs,
      lastError: diag.message,
      detectedPermissions: diag.permissions,
      lastCheckedAt: diag.checkedAt,
    });
    if (diag.success) {
      await ctx.runMutation("exchange/data:markKeyActive" as any, { keyId: args.keyId });
    }

    return {
      success: diag.success,
      provider: diag.provider,
      status: diag.status,
      latency: diag.latencyMs,
      errorClass: diag.errorClass ?? undefined,
      errorCode: diag.errorCode ?? undefined,
      message: diag.message,
    };
  },
});

// ---- Sync account data from a specific provider ----

export const syncAccountData = action({
  args: {
    userId: v.id("users"),
    keyId: v.id("exchangeKeys"),
  },
  handler: async (ctx, args) => {
    // Get the exchange key
    const key = await ctx.runQuery("exchange/data:_getKeyByIdInternal" as any, { keyId: args.keyId });
    if (!key) throw new Error("Exchange key not found");

    const results = {
      balances: { success: false, count: 0, error: "" },
      positions: { success: false, count: 0, error: "" },
      orders: { success: false, count: 0, error: "" },
    };

    try {
      if (key.provider === "binance") {
        // Fetch balances
        const balances = await fetchAccountBalance(key.apiKey, key.apiSecret, key.env);
        await ctx.runMutation("exchange/data:upsertBalances" as any, {
          userId: args.userId,
          provider: "binance",
          balances,
        });
        results.balances = { success: true, count: balances.length, error: "" };

        // Fetch positions
        const positions = await fetchPositions(key.apiKey, key.apiSecret, key.env);
        await ctx.runMutation("exchange/data:upsertPositions" as any, {
          userId: args.userId,
          provider: "binance",
          positions,
        });
        results.positions = { success: true, count: positions.length, error: "" };

        // Fetch orders
        const orders = await fetchOpenOrders(key.apiKey, key.apiSecret, key.env);
        const ordersWithTimestamp = orders.map(o => ({
          orderId: o.orderId,
          symbol: o.symbol,
          side: o.side,
          type: o.type,
          price: o.price,
          qty: o.qty,
          status: o.status,
          timestamp: o.time,
        }));
        await ctx.runMutation("exchange/data:upsertOrders" as any, {
          userId: args.userId,
          provider: "binance",
          orders: ordersWithTimestamp,
        });
        results.orders = { success: true, count: orders.length, error: "" };
      } else if (key.provider === "okx") {
        // Fetch balances
        const balances = await fetchOkxBalance(key.apiKey, key.apiSecret, key.passphrase ?? "", key.env);
        await ctx.runMutation("exchange/data:upsertBalances" as any, {
          userId: args.userId,
          provider: "okx",
          balances,
        });
        results.balances = { success: true, count: balances.length, error: "" };

        // Fetch positions
        const positions = await fetchOkxPositions(key.apiKey, key.apiSecret, key.passphrase ?? "", key.env);
        await ctx.runMutation("exchange/data:upsertPositions" as any, {
          userId: args.userId,
          provider: "okx",
          positions,
        });
        results.positions = { success: true, count: positions.length, error: "" };

        // Fetch orders
        const orders = await fetchOkxOrders(key.apiKey, key.apiSecret, key.passphrase ?? "", key.env);
        const ordersWithTimestamp = orders.map(o => ({
          orderId: o.orderId,
          symbol: o.symbol,
          side: o.side,
          type: o.type,
          price: o.price,
          qty: o.qty,
          status: o.status,
          timestamp: o.time,
        }));
        await ctx.runMutation("exchange/data:upsertOrders" as any, {
          userId: args.userId,
          provider: "okx",
          orders: ordersWithTimestamp,
        });
        results.orders = { success: true, count: orders.length, error: "" };
      }
    } catch (e: any) {
      // Log error but don't throw — partial sync is better than none
      console.error("Sync error:", e);
    }

    return results;
  },
});

// ---- Sync exchange limits (public, no keys) ----
// TTL 1h : rafraîchi par cron `exchange-limits-refresh` (voir crons.ts).

/**
 * Résout les limites d'exécution réelles (table exchangeLimits) pour une
 * paire canonique et un provider. Les symboles natifs OKX portent un
 * suffixe -SWAP → double lookup avec repli. Retourne null si inconnu
 * (comportement historique : validation basique uniquement).
 */
export async function resolveExchangeLimits(
  ctx: { runQuery: (name: string, args: Record<string, unknown>) => Promise<any> } | any,
  provider: string,
  pair: string,
): Promise<import("../strategy/executor").ExchangeLimits | null> {
  if (provider !== "binance" && provider !== "okx") return null;
  const native = toExchangeSymbol(provider, pair);
  const fetch = async (symbol: string) =>
    ctx.runQuery("exchange/data:getExchangeLimits" as any, {
      provider,
      symbol,
    });
  let limits = await fetch(native);
  if (!limits && provider === "okx") {
    limits = await fetch(`${native}-SWAP`);
  }
  return limits ?? null;
}

export const syncExchangeLimits = action({
  args: {
    env: v.optional(v.union(v.literal("production"), v.literal("testnet"))),
  },
  handler: async (ctx, args) => {
    assertNoKeyUse("syncExchangeLimits", args);
    const env = args.env ?? "production";
    const results: Array<{ provider: string; success: boolean; count: number; error?: string }> = [];

    // Binance — exchangeInfo public, pas de clé
    try {
      const limits = await fetchBinanceExchangeInfo(env);
      await ctx.runMutation("exchange/syncMutations:upsertExchangeLimits" as any, {
        provider: "binance",
        limits,
      });
      results.push({ provider: "binance", success: true, count: limits.length });
    } catch (e: any) {
      results.push({ provider: "binance", success: false, count: 0, error: e.message });
    }

    // OKX — instruments public (SWAP), pas de clé
    try {
      const limits = await fetchOkxExchangeInfo(env);
      await ctx.runMutation("exchange/syncMutations:upsertExchangeLimits" as any, {
        provider: "okx",
        limits,
      });
      results.push({ provider: "okx", success: true, count: limits.length });
    } catch (e: any) {
      results.push({ provider: "okx", success: false, count: 0, error: e.message });
    }

    return { results, updatedAt: Date.now() };
  },
});
