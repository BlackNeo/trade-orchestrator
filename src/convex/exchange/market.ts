"use node";

import { action } from "../_generated/server";
import { v } from "convex/values";
import { fetchTicker as binanceTicker, fetchKlines as binanceKlines } from "./binance";
import { fetchTicker as okxTicker, fetchKlines as okxKlines } from "./okx";
import { toExchangeSymbol, toExchangeBar, type ExchangeProvider } from "./normalize";

// Map common symbols to exchange-specific format
function toBinanceSymbol(symbol: string): string {
  return toExchangeSymbol("binance", symbol); // ETH/USDT -> ETHUSDT
}

function toOkxSymbol(symbol: string): string {
  return toExchangeSymbol("okx", symbol); // ETH/USDT -> ETH-USDT
}

export const fetchTicker = action({
  args: {
    symbol: v.string(),
    provider: v.union(v.literal("binance"), v.literal("okx")),
  },
  returns: v.object({
    symbol: v.string(),
    lastPrice: v.number(),
    price24hPct: v.number(),
    volume24h: v.number(),
    high24h: v.number(),
    low24h: v.number(),
  }),
  handler: async (_, args) => {
    if (args.provider === "binance") {
      return await binanceTicker(toBinanceSymbol(args.symbol));
    } else {
      return await okxTicker(toOkxSymbol(args.symbol));
    }
  },
});

export const fetchKlines = action({
  args: {
    symbol: v.string(),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    interval: v.string(),
    limit: v.optional(v.number()),
  },
  returns: v.any(),
  handler: async (_, args) => {
    const limit = args.limit ?? 100;
    const p = args.provider as ExchangeProvider;
    const bar = toExchangeBar(p, args.interval);
    if (args.provider === "binance") {
      return await binanceKlines(toBinanceSymbol(args.symbol), bar, limit);
    } else {
      return await okxKlines(toOkxSymbol(args.symbol), bar, limit);
    }
  },
});

export const fetchMultipleTickers = action({
  args: {
    symbols: v.array(v.string()),
    provider: v.union(v.literal("binance"), v.literal("okx")),
  },
  returns: v.any(),
  handler: async (_, args) => {
    const results = [];
    for (const symbol of args.symbols) {
      try {
        if (args.provider === "binance") {
          const t = await binanceTicker(toBinanceSymbol(symbol));
          results.push({ ...t, provider: "binance" });
        } else {
          const t = await okxTicker(toOkxSymbol(symbol));
          results.push({ ...t, provider: "okx" });
        }
      } catch (e) {
        // Skip failed tickers
        continue;
      }
    }
    return results;
  },
});
