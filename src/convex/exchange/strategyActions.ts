"use node";

/* ============================================================
   STRATOS — Strategy Pipeline Actions
   Orchestration : tick marché → signaux → risque → exécution → journal
   ============================================================ */

import { action, mutation, query } from "../_generated/server";
import { v } from "convex/values";
import { fetchKlines } from "./binance";
import { fetchKlines as fetchOkxKlines } from "./okx";
import {
  generateSignal,
  paramsToRecord,
  type Kline,
  type StrategyType,
} from "../strategy/schema";
import { runBacktest } from "../strategy/backtest";
import {
  validateOrder,
  evaluateKillSwitch,
  DEFAULT_RISK_CONFIG,
  type PortfolioState,
} from "../strategy/risk";
import {
  executePaper,
  validateOrderBasic,
  calculatePositionSize,
  formatOrderLog,
  type ExecOrder,
} from "../strategy/executor";

// ---- Helper: fetch klines for a strategy ----

async function fetchStrategyKlines(
  provider: string,
  symbol: string,
  interval: string,
  limit: number,
): Promise<Kline[]> {
  try {
    if (provider === "binance") {
      return await fetchKlines(symbol, interval, limit);
    } else {
      return await fetchOkxKlines(symbol, interval, limit);
    }
  } catch (e: any) {
    throw new Error(`Failed to fetch klines for ${symbol}: ${e.message}`);
  }
}

// ---- Action: evaluate a single strategy and return signal ----

export const evaluateStrategy = action({
  args: {
    strategyId: v.string(),
    strategyType: v.string(),
    provider: v.string(),
    pair: v.string(),
    timeframe: v.string(),
    params: v.array(v.object({ key: v.string(), value: v.string() })),
  },
  handler: async (_, args) => {
    const symbol = args.pair.replace("/", "");
    const klines = await fetchStrategyKlines(
      args.provider,
      symbol,
      args.timeframe,
      200,
    );

    const signal = generateSignal(
      args.strategyType as StrategyType,
      klines,
      paramsToRecord(args.params),
    );

    return {
      strategyId: args.strategyId,
      signal,
      klineCount: klines.length,
    };
  },
});

// ---- Action: full pipeline — evaluate + risk check + execute ----

export const runStrategyPipeline = action({
  args: {
    userId: v.id("users"),
    strategyId: v.string(),
    strategyType: v.string(),
    provider: v.string(),
    pair: v.string(),
    timeframe: v.string(),
    params: v.array(v.object({ key: v.string(), value: v.string() })),
    capital: v.number(),
    leverage: v.number(),
    mode: v.union(v.literal("paper"), v.literal("live")),
  },
  handler: async (ctx, args) => {
    const startTime = Date.now();

    // 1. Fetch klines
    const symbol = args.pair.replace("/", "");
    const klines = await fetchStrategyKlines(
      args.provider,
      symbol,
      args.timeframe,
      200,
    );

    // 2. Generate signal
    const signal = generateSignal(
      args.strategyType as StrategyType,
      klines,
      paramsToRecord(args.params),
    );

    // 3. Log signal
    await ctx.runMutation("exchange/data:insertLogEntry" as any, {
      userId: args.userId,
      level: signal.direction !== "NONE" ? "SIGNAL" : "INFO",
      source: args.strategyId,
      message: signal.direction !== "NONE"
        ? `${signal.direction} ${args.pair} @ ${signal.price} — ${signal.reason}`
        : `Aucun signal — ${signal.reason}`,
    });

    // 4. If no signal, stop here
    if (signal.direction === "NONE") {
      return { signal, executed: false, reason: "No signal" };
    }

    // 5. Risk check
    const portfolio: PortfolioState = {
      totalEquity: args.capital,
      totalMarginUsed: 0,
      dailyPnl: 0,
      peakEquity: args.capital,
      currentEquity: args.capital,
      positions: [],
      providerMargin: {},
    };

    const side = signal.direction === "LONG" ? "BUY" : "SELL";
    const stopMult = parseFloat(
      args.params.find((p) => p.key === "atr_stop" || p.key === "stop")?.value ?? "2",
    );
    const atrPct = signal.metadata.atrPct ?? 0;

    const order: ExecOrder = {
      strategyId: args.strategyId,
      symbol: args.pair,
      side,
      type: "MARKET",
      size: calculatePositionSize(args.capital, 2.5, signal.price, signal.price * (1 - stopMult * atrPct / 100)),
      price: signal.price,
      leverage: args.leverage,
    };

    const riskCheck = validateOrder(
      { ...order, atrPct: atrPct / 100 },
      portfolio,
    );

    // 6. Log risk check
    await ctx.runMutation("exchange/data:insertLogEntry" as any, {
      userId: args.userId,
      level: riskCheck.allowed ? "INFO" : "RISK",
      source: "risk-engine",
      message: riskCheck.allowed
        ? `Exposition validée — taille ${order.size} ${args.pair}`
        : `Ordre rejeté — ${riskCheck.reason}`,
    });

    if (!riskCheck.allowed) {
      return { signal, executed: false, riskCheck, reason: riskCheck.reason };
    }

    // 7. Adjust size if needed
    if (riskCheck.adjustedSize) {
      order.size = riskCheck.adjustedSize;
    }

    // 8. Execute order
    let result;
    if (args.mode === "paper") {
      result = executePaper(order);
    } else {
      // Live execution would go through the exchange gateway
      result = executePaper(order); // Fallback to paper for now
    }

    // 9. Log execution
    await ctx.runMutation("exchange/data:insertLogEntry" as any, {
      userId: args.userId,
      level: result.status === "filled" || result.status === "open" ? "ORDER" : "ERROR",
      source: `${args.provider}-gw`,
      message: formatOrderLog(result, order),
    });

    // 10. Insert order record
    await ctx.runMutation("exchange/data:insertOrder" as any, {
      userId: args.userId,
      provider: args.provider,
      orderId: result.orderId,
      symbol: args.pair,
      side,
      type: order.type,
      price: result.fillPrice,
      qty: result.fillQty,
      status: result.status,
      strategyId: args.strategyId,
    });

    // 11. Insert notification if needed
    if (result.status === "rejected") {
      await ctx.runMutation("exchange/data:insertNotification" as any, {
        userId: args.userId,
        severity: "critical",
        category: "execution",
        title: "Ordre rejeté",
        message: `${result.orderId} — ${result.error ?? "Erreur inconnue"}`,
        source: `${args.provider}-gw`,
      });
    }

    return {
      signal,
      executed: true,
      result,
      riskCheck,
      latencyMs: Date.now() - startTime,
    };
  },
});

// ---- Action: run a backtest on historical data (isolated from live) ----

export const runBacktestAction = action({
  args: {
    userId: v.id("users"),
    strategyType: v.string(),
    provider: v.string(),
    pair: v.string(),
    timeframe: v.string(),
    params: v.array(v.object({ key: v.string(), value: v.string() })),
    capital: v.number(),
    feesBps: v.optional(v.number()),
    slippageBps: v.optional(v.number()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const symbol = args.pair.replace("/", "");
    const limit = Math.min(500, Math.max(80, args.limit ?? 400));
    const start = Date.now();

    const klines = await fetchStrategyKlines(
      args.provider,
      symbol,
      args.timeframe,
      limit,
    );

    const feesBps = args.feesBps ?? 5;
    const slippageBps = args.slippageBps ?? 5;

    // Run principal (série complète)
    const result = runBacktest({
      type: args.strategyType as StrategyType,
      klines,
      params: args.params,
      timeframe: args.timeframe,
      initialCapital: args.capital,
      feesBps,
      slippageBps,
    });

    if (result.error || !result.metrics) {
      await ctx.runMutation("exchange/data:insertLogEntry" as any, {
        userId: args.userId,
        level: "ERROR",
        source: "backtest",
        message: `Backtest ${args.pair} échoué : ${result.error}`,
      });
      return { success: false, error: result.error };
    }

    // Run hors-échantillon (derniers 30 %)
    const oosStart = Math.floor(klines.length * 0.7);
    const oosResult = runBacktest({
      type: args.strategyType as StrategyType,
      klines: klines.slice(oosStart),
      params: args.params,
      timeframe: args.timeframe,
      initialCapital: args.capital,
      feesBps,
      slippageBps,
    });
    const oobReturnPct = oosResult.metrics?.netReturnPct ?? 0;

    const m = result.metrics;
    const firstTs = klines[0].openTime;
    const lastTs = klines[klines.length - 1].openTime;
    const period = `${new Date(firstTs).toISOString().slice(0, 7)} → ${new Date(lastTs).toISOString().slice(0, 7)}`;
    const name = `${args.strategyType}-${symbol.toLowerCase()}-${args.timeframe}`;

    const resultId = await ctx.runMutation("exchange/data:insertBacktestResult" as any, {
      userId: args.userId,
      strategyId: name,
      name,
      type: args.strategyType,
      pair: args.pair,
      period,
      returnPct: m.netReturnPct,
      sharpe: m.sharpe,
      sortino: m.sortino,
      calmar: m.calmar,
      maxDD: m.maxDrawdown,
      winRate: m.winRate,
      trades: m.trades,
      profitFactor: m.profitFactor,
      avgWinLoss: m.avgWinLoss,
      maxConsecLosses: m.maxConsecLosses,
      timeInMarket: m.timeInMarket,
      oobReturnPct,
      timeframe: args.timeframe,
      params: args.params,
      feesBps,
      slippageBps,
      initialCapital: args.capital,
      netProfit: m.netProfit,
      grossReturnPct: m.grossReturnPct,
      feeImpactPct: m.feeImpactPct,
      avgExposurePct: m.avgExposurePct,
      avgDurationBars: m.avgDurationBars,
      equityCurve: result.equityCurve,
      drawdownSeries: result.drawdownSeries,
    });

    await ctx.runMutation("exchange/data:insertLogEntry" as any, {
      userId: args.userId,
      level: "INFO",
      source: "backtest",
      message: `Backtest terminé — ${name} · ${m.trades} trades · net ${m.netReturnPct}% · ${Date.now() - start} ms`,
    });

    return {
      success: true,
      resultId,
      name,
      period,
      metrics: m,
      klinesUsed: result.klinesUsed,
      latencyMs: Date.now() - start,
    };
  },
});

// ---- Action: sync all strategies (batch evaluate) ----

export const syncAllStrategies = action({
  args: {
    userId: v.id("users"),
  },
  handler: async (ctx, args) => {
    // Get all active strategies for this user
    const strategies = await ctx.runQuery("exchange/data:getUserStrategies" as any, {
      userId: args.userId,
    });

    const results = [];
    for (const strat of strategies) {
      if (strat.status !== "running") continue;
      try {
        const symbol = strat.pair.replace("/", "");
        const klines = await fetchStrategyKlines(
          strat.provider,
          symbol,
          strat.timeframe,
          200,
        );
        const signal = generateSignal(
          strat.type,
          klines,
          paramsToRecord(strat.params),
        );
        results.push({ strategyId: strat._id, signal });
      } catch (e: any) {
        results.push({ strategyId: strat._id, error: e.message });
      }
    }

    return results;
  },
});
