import { mutation, query } from "../_generated/server";
import { v } from "convex/values";

// ---- Market data mutations ----

export const upsertTicker = mutation({
  args: {
    symbol: v.string(),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    lastPrice: v.number(),
    price24hPct: v.number(),
    volume24h: v.number(),
    high24h: v.number(),
    low24h: v.number(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("marketTickers")
      .withIndex("by_symbol", (q) => q.eq("symbol", args.symbol))
      .filter((q) => q.eq(q.field("provider"), args.provider))
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, {
        lastPrice: args.lastPrice,
        price24hPct: args.price24hPct,
        volume24h: args.volume24h,
        high24h: args.high24h,
        low24h: args.low24h,
        timestamp: Date.now(),
      });
    } else {
      await ctx.db.insert("marketTickers", {
        ...args,
        timestamp: Date.now(),
      });
    }
  },
});

export const upsertKlines = mutation({
  args: {
    symbol: v.string(),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    interval: v.string(),
    klines: v.array(
      v.object({
        openTime: v.number(),
        open: v.number(),
        high: v.number(),
        low: v.number(),
        close: v.number(),
        volume: v.number(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    for (const k of args.klines) {
      const existing = await ctx.db
        .query("marketKlines")
        .withIndex("by_symbol_interval", (q) =>
          q
            .eq("symbol", args.symbol)
            .eq("interval", args.interval)
            .eq("openTime", k.openTime),
        )
        .first();

      if (!existing) {
        await ctx.db.insert("marketKlines", {
          symbol: args.symbol,
          provider: args.provider,
          interval: args.interval,
          ...k,
        });
      }
    }
  },
});

// ---- Account data mutations ----

export const upsertBalances = mutation({
  args: {
    userId: v.id("users"),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    balances: v.array(
      v.object({
        asset: v.string(),
        free: v.number(),
        locked: v.number(),
        total: v.number(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    // Clear old balances for this provider
    const old = await ctx.db
      .query("accountBalances")
      .withIndex("by_user_provider", (q) =>
        q.eq("userId", args.userId).eq("provider", args.provider),
      )
      .collect();
    for (const doc of old) {
      await ctx.db.delete(doc._id);
    }

    // Insert new
    const now = Date.now();
    for (const b of args.balances) {
      await ctx.db.insert("accountBalances", {
        userId: args.userId,
        provider: args.provider,
        asset: b.asset,
        free: b.free,
        locked: b.locked,
        total: b.total,
        usdValue: b.total, // Will be calculated with prices
        timestamp: now,
      });
    }
  },
});

export const upsertPositions = mutation({
  args: {
    userId: v.id("users"),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    positions: v.array(
      v.object({
        symbol: v.string(),
        side: v.union(v.literal("LONG"), v.literal("SHORT")),
        size: v.number(),
        entryPrice: v.number(),
        markPrice: v.number(),
        unrealizedPnl: v.number(),
        leverage: v.number(),
        margin: v.number(),
        liquidationPrice: v.number(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const old = await ctx.db
      .query("accountPositions")
      .withIndex("by_user_provider", (q) =>
        q.eq("userId", args.userId).eq("provider", args.provider),
      )
      .collect();
    for (const doc of old) {
      await ctx.db.delete(doc._id);
    }

    const now = Date.now();
    for (const p of args.positions) {
      await ctx.db.insert("accountPositions", {
        userId: args.userId,
        provider: args.provider,
        ...p,
        timestamp: now,
      });
    }
  },
});

export const upsertOrders = mutation({
  args: {
    userId: v.id("users"),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    orders: v.array(
      v.object({
        orderId: v.string(),
        symbol: v.string(),
        side: v.union(v.literal("BUY"), v.literal("SELL")),
        type: v.string(),
        price: v.number(),
        qty: v.number(),
        status: v.string(),
        timestamp: v.number(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const old = await ctx.db
      .query("accountOrders")
      .withIndex("by_user_provider", (q) =>
        q.eq("userId", args.userId).eq("provider", args.provider),
      )
      .collect();
    for (const doc of old) {
      await ctx.db.delete(doc._id);
    }

    for (const o of args.orders) {
      await ctx.db.insert("accountOrders", {
        userId: args.userId,
        provider: args.provider,
        orderId: o.orderId,
        symbol: o.symbol,
        side: o.side,
        type: o.type,
        price: o.price,
        qty: o.qty,
        status: o.status,
        timestamp: o.timestamp,
      });
    }
  },
});

// ---- Queries ----

export const getTickers = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("marketTickers").collect();
  },
});

export const getTicker = query({
  args: { symbol: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("marketTickers")
      .withIndex("by_symbol", (q) => q.eq("symbol", args.symbol))
      .first();
  },
});

export const getKlines = query({
  args: {
    symbol: v.string(),
    interval: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const interval = args.interval ?? "1h";
    const limit = args.limit ?? 100;
    const results = await ctx.db
      .query("marketKlines")
      .withIndex("by_symbol_interval", (q) =>
        q.eq("symbol", args.symbol).eq("interval", interval),
      )
      .order("desc")
      .take(limit);
    return results.reverse();
  },
});

export const getUserBalances = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("accountBalances")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
  },
});

export const getUserPositions = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("accountPositions")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
  },
});

export const getUserOrders = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("accountOrders")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
  },
});

// ---- Exchange key management ----

export const getUserKeys = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("exchangeKeys")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
  },
});

export const getKeyById = query({
  args: { keyId: v.id("exchangeKeys") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.keyId);
  },
});

export const addExchangeKey = mutation({
  args: {
    userId: v.id("users"),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    label: v.string(),
    apiKey: v.string(),
    apiSecret: v.string(),
    passphrase: v.optional(v.string()),
    env: v.union(v.literal("production"), v.literal("testnet")),
    permissions: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("exchangeKeys", {
      ...args,
      isActive: true,
      createdAt: Date.now(),
    });
  },
});

export const removeExchangeKey = mutation({
  args: { keyId: v.id("exchangeKeys") },
  handler: async (ctx, args) => {
    await ctx.db.delete(args.keyId);
  },
});

export const getKlineByTime = query({
  args: {
    symbol: v.string(),
    interval: v.string(),
    openTime: v.number(),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("marketKlines")
      .withIndex("by_symbol_interval", (q) =>
        q
          .eq("symbol", args.symbol)
          .eq("interval", args.interval)
          .eq("openTime", args.openTime),
      )
      .first();
  },
});

export const insertKline = mutation({
  args: {
    symbol: v.string(),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    interval: v.string(),
    open: v.number(),
    high: v.number(),
    low: v.number(),
    close: v.number(),
    volume: v.number(),
    openTime: v.number(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("marketKlines", { ...args });
  },
});

export const markKeyActive = mutation({
  args: { keyId: v.id("exchangeKeys") },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.keyId, { isActive: true });
  },
});
