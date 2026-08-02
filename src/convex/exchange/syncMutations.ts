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
