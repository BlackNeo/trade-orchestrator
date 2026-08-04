import { mutation } from "../_generated/server";
import { v } from "convex/values";

// ---- Sync tickers (called by the sync action) ----

export const upsertTickers = mutation({
  args: {
    tickers: v.array(
      v.object({
        symbol: v.string(),
        provider: v.union(v.literal("binance"), v.literal("okx")),
        lastPrice: v.number(),
        price24hPct: v.number(),
        volume24h: v.number(),
        high24h: v.number(),
        low24h: v.number(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    for (const t of args.tickers) {
      const existing = await ctx.db
        .query("marketTickers")
        .withIndex("by_symbol", (q) => q.eq("symbol", t.symbol))
        .filter((q) => q.eq(q.field("provider"), t.provider))
        .first();

      if (existing) {
        await ctx.db.patch(existing._id, {
          lastPrice: t.lastPrice,
          price24hPct: t.price24hPct,
          volume24h: t.volume24h,
          high24h: t.high24h,
          low24h: t.low24h,
          timestamp: now,
        });
      } else {
        await ctx.db.insert("marketTickers", {
          ...t,
          timestamp: now,
        });
      }
    }
  },
});

// ---- Sync exchange limits (public, no keys) ----

export const upsertExchangeLimits = mutation({
  args: {
    provider: v.union(v.literal("binance"), v.literal("okx")),
    limits: v.array(
      v.object({
        symbol: v.string(),
        tickSize: v.number(),
        stepSize: v.number(),
        minNotional: v.number(),
        pricePrecision: v.number(),
        maxLeverage: v.optional(v.number()),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    let upserted = 0;
    for (const l of args.limits) {
      const existing = await ctx.db
        .query("exchangeLimits")
        .withIndex("by_provider_symbol", (q) =>
          q.eq("provider", args.provider).eq("symbol", l.symbol),
        )
        .first();
      const doc = {
        provider: args.provider,
        symbol: l.symbol,
        tickSize: l.tickSize,
        stepSize: l.stepSize,
        minNotional: l.minNotional,
        pricePrecision: l.pricePrecision,
        maxLeverage: l.maxLeverage,
        updatedAt: now,
      };
      if (existing) {
        await ctx.db.patch(existing._id, doc);
      } else {
        await ctx.db.insert("exchangeLimits", doc);
      }
      upserted++;
    }
    return { provider: args.provider, upserted };
  },
});
