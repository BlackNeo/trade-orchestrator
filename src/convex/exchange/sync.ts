"use node";

import { action } from "../_generated/server";
import { v } from "convex/values";
import { fetchTicker, fetchKlines, fetchAccountBalance, fetchPositions, fetchOpenOrders } from "./binance";
import { fetchTicker as fetchOkxTicker, fetchKlines as fetchOkxKlines, fetchAccountBalance as fetchOkxBalance, fetchPositions as fetchOkxPositions, fetchOpenOrders as fetchOkxOrders } from "./okx";

// ---- Sync tickers from both providers (action layer) ----

export const syncTickers = action({
  args: {
    symbols: v.array(v.string()),
  },
  handler: async (ctx, args) => {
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

    // Fetch from OKX
    for (const symbol of args.symbols) {
      try {
        const ticker = await fetchOkxTicker(symbol);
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
    const limit = args.limit ?? 100;
    const klines =
      args.provider === "binance"
        ? await fetchKlines(args.symbol, args.interval, limit)
        : await fetchOkxKlines(args.symbol, args.interval, limit);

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

// ---- Test a stored exchange key against the real API ----

export const testExchangeConnection = action({
  args: {
    keyId: v.id("exchangeKeys"),
  },
  returns: v.object({
    success: v.boolean(),
    provider: v.string(),
    latency: v.number(),
    message: v.string(),
  }),
  handler: async (ctx, args) => {
    const key = await ctx.runQuery("exchange/data:getKeyById" as any, { keyId: args.keyId });
    if (!key) throw new Error("Clé introuvable");

    const started = Date.now();
    try {
      if (key.provider === "binance") {
        await fetchAccountBalance(key.apiKey, key.apiSecret, key.env);
      } else {
        await fetchOkxBalance(key.apiKey, key.apiSecret, key.passphrase ?? "", key.env);
      }
      const latency = Date.now() - started;
      await ctx.runMutation("exchange/data:markKeyActive" as any, { keyId: args.keyId });
      return {
        success: true,
        provider: key.provider,
        latency,
        message: "Connexion réussie — clé API valide.",
      };
    } catch (e: any) {
      return {
        success: false,
        provider: key.provider,
        latency: Date.now() - started,
        message: e.message || "Erreur de connexion",
      };
    }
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
    const key = await ctx.runQuery("exchange/data:getKeyById" as any, { keyId: args.keyId });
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
