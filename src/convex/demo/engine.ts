"use node";

/* ============================================================
   STRATOS — Demo Engine
   Pipeline complet pour le mode démo :
   signal → risk gate (capital_virtuel) → sizing → exécution
   simulée → position démo → audit → guardrails.
   ============================================================ */

import { action } from "../_generated/server";
import { v } from "convex/values";
import { fetchKlines } from "../exchange/binance";
import { fetchKlines as fetchOkxKlines } from "../exchange/okx";
import {
  toExchangeSymbol,
  toExchangeBar,
  type ExchangeProvider,
} from "../exchange/normalize";
import { resolveExchangeLimits } from "../exchange/sync";
import {
  generateSignal,
  paramsToRecord,
  type Kline,
  type StrategyType,
} from "../strategy/schema";
import {
  evaluateFullRiskGate,
  DEFAULT_EXTENDED_RISK_CONFIG,
  type PortfolioState,
} from "../strategy/risk";
import {
  computeExitState,
  validateExitState,
  type ExitParams,
  type ExitState,
} from "../strategy/exit";
import {
  executePaper,
  validateOrderBasic,
  calculatePositionSize,
  type ExecOrder,
} from "../strategy/executor";
import { step, now, type LogCategory } from "../strategy/events";

// ---- Helpers ----

async function fetchStrategyKlines(
  provider: string,
  pair: string,
  interval: string,
  limit: number,
): Promise<Kline[]> {
  const p = provider as ExchangeProvider;
  const symbol = toExchangeSymbol(p, pair);
  const bar = toExchangeBar(p, interval);
  try {
    if (p === "binance") return await fetchKlines(symbol, bar, limit);
    return await fetchOkxKlines(symbol, bar, limit);
  } catch (e: any) {
    // Fallback résilient : si Binance est injoignable (géo-blocage, panne),
    // on bascule sur les données publiques OKX — le mode démo n'exécute
    // jamais d'ordre réel, seule la qualité du signal compte.
    if (p === "binance") {
      const okxSymbol = toExchangeSymbol("okx", pair);
      const okxBar = toExchangeBar("okx", interval);
      return await fetchOkxKlines(okxSymbol, okxBar, limit);
    }
    throw e;
  }
}

function timeframeMs(tf: string): number {
  const m = /^(\d+)(m|h|d|w)$/.exec(tf ?? "1h");
  if (!m) return 3600_000;
  const n = parseInt(m[1], 10);
  switch (m[2]) {
    case "m":
      return n * 60_000;
    case "h":
      return n * 3600_000;
    case "d":
      return n * 86_400_000;
    case "w":
      return n * 604_800_000;
    default:
      return 3600_000;
  }
}

async function logEvent(
  ctx: any,
  args: {
    userId: any;
    level: "INFO" | "SIGNAL" | "ORDER" | "RISK" | "ERROR";
    category: LogCategory;
    source: string;
    message: string;
    strategyId?: string;
    orderId?: string;
    latencyMs?: number;
    sessionId?: string;
  },
) {
  await ctx.runMutation("exchange/data:insertLogEntry" as any, {
    userId: args.userId,
    level: args.level,
    source: args.source,
    message: args.message,
    linkedStrategyId: args.strategyId,
    linkedOrderId: args.orderId,
    latencyMs: args.latencyMs,
    eventCategory: args.category,
    origin: "demo",
    sessionId: args.sessionId,
  });
}

// ---- Portfolio builder (from demo data) ----

async function buildDemoPortfolioState(
  ctx: any,
  userId: any,
  demoAccountId: any,
): Promise<PortfolioState> {
  const account = await ctx.runQuery("demo/accounts:getDemoAccount" as any, {
    userId,
  });
  const positions = await ctx.runQuery("demo/accounts:getDemoPositions" as any, {
    userId,
    status: "open",
  });

  const equity = account?.currentCapital ?? 10000;
  const totalMargin = (positions ?? []).reduce(
    (a: number, p: any) => a + p.margin,
    0,
  );

  return {
    totalEquity: equity,
    totalMarginUsed: totalMargin,
    dailyPnl: account?.dailyPnl ?? 0,
    peakEquity: account?.peakCapital ?? equity,
    currentEquity: equity,
    positions: (positions ?? []).map((p: any) => ({
      symbol: p.symbol,
      side: p.side,
      margin: p.margin,
      leverage: p.leverage,
      notional: p.margin * p.leverage,
    })),
    providerMargin: {},
  };
}

// ---- Main Demo Pipeline ----

export const runDemoPipeline = action({
  args: {
    userId: v.id("users"),
    strategyId: v.string(),
    strategyName: v.optional(v.string()),
    strategyType: v.string(),
    provider: v.string(),
    pair: v.string(),
    timeframe: v.string(),
    params: v.array(v.object({ key: v.string(), value: v.string() })),
    capital: v.number(),
    leverage: v.number(),
  },
  handler: async (ctx, args) => {
    const startTime = now();
    const traceSteps: any[] = [];

    // 1. Vérifier que le compte démo existe et est actif
    const demoAccount = await ctx.runQuery(
      "demo/accounts:getDemoAccount" as any,
      { userId: args.userId },
    );
    if (!demoAccount || !demoAccount.isActive) {
      return {
        success: false,
        error: "Aucun compte démo actif — activez le mode démo dans Settings.",
        steps: traceSteps,
      };
    }
    if (demoAccount.autoStopTriggered) {
      return {
        success: false,
        error: `Kill switch démo actif — ${demoAccount.autoStopReason}`,
        steps: traceSteps,
      };
    }

    traceSteps.push(
      step(
        "signal",
        "ok",
        `compte démo actif · capital ${demoAccount.currentCapital.toFixed(0)} USDT · drawdown ${demoAccount.drawdownPct.toFixed(1)} %`,
      ),
    );

    // 2. Vérifier le freeze — max positions simultanées
    const openDemoPositions = await ctx.runQuery("demo/accounts:getDemoPositions" as any, {
      userId: args.userId,
      status: "open",
    });
    const maxPositions = 5; // max simultanées
    if ((openDemoPositions ?? []).length >= maxPositions) {
      traceSteps.push(step("signal", "skipped", `freeze: ${openDemoPositions.length} positions ouvertes (max ${maxPositions}) — pas de nouveau signal`));
      return { success: true, executed: false, reason: "freeze-max-positions", steps: traceSteps };
    }

  // 3. Fetch klines
    let klines: Kline[];
    try {
      klines = await fetchStrategyKlines(
        args.provider,
        args.pair,
        args.timeframe,
        200,
      );
      traceSteps.push(
        step("signal", "ok", `klines OK · ${klines.length} barres`),
      );
    } catch (e: any) {
      traceSteps.push(step("signal", "error", `klines: ${e.message}`));
      return { success: false, error: e.message, steps: traceSteps };
    }

    // 4. Generate signal
    const signal = generateSignal(
      args.strategyType as StrategyType,
      klines,
      paramsToRecord(args.params),
    );
    traceSteps.push(
      step(
        "signal",
        signal.direction !== "NONE" ? "ok" : "skipped",
        signal.direction !== "NONE"
          ? `${signal.direction} @ ${signal.price} · confiance ${(signal.confidence * 100).toFixed(0)}%`
          : `aucun signal — ${signal.reason}`,
      ),
    );

    if (signal.direction === "NONE") {
      return {
        success: true,
        executed: false,
        reason: "no-signal",
        signal,
        steps: traceSteps,
      };
    }

    // 5. Build portfolio from demo account
    const portfolio = await buildDemoPortfolioState(
      ctx,
      args.userId,
      demoAccount._id,
    );

    // 6. Size + build order avec l'exit engine adaptatif
    const side = signal.direction === "LONG" ? "BUY" : "SELL";
    const atrPct = signal.metadata.atrPct ?? 2;
    const atrAbs = signal.price * atrPct / 100;

    // Calcul des seuils adaptatifs
    const exitParams: ExitParams = {
      entryPrice: signal.price,
      currentPrice: signal.price,
      side: signal.direction,
      atr: atrAbs,
      regime: (signal.metadata.regime as any) ?? "neutral",
      strategyFamily: args.strategyType as any,
      timeframeMinutes: /^(\d+)m$/.test(args.timeframe) ? parseInt(args.timeframe) : 60,
      profitPct: 0,
    };
    const exitState = computeExitState(exitParams);

    // Journaliser l'état de sortie
    traceSteps.push(
      step("order", "ok", `exit: SL=${exitState.stopLoss.toFixed(4)} TP=${exitState.takeProfit.toFixed(4)} trail=${exitState.trailingStop?.toFixed(4) ?? "none"} BE=${exitState.breakEvenActivated} partial=${exitState.partialTpHit}`),
    );

    const stopPrice = exitState.stopLoss;
    const takeProfitPrice = exitState.takeProfit;

    const availableStack = portfolio.totalEquity * 0.8; // 80% stack dispo
    const fractionalPct = Math.min(8, Math.max(3, 5)); // clamp 3-8%, default 5%
    const bet = availableStack * fractionalPct / 100; // mise en USDT
    const order: ExecOrder = {
      strategyId: args.strategyId,
      symbol: args.pair,
      side,
      type: "MARKET",
      size: bet / signal.price, // taille en unités
      price: signal.price,
      leverage: args.leverage,
    };

    // Limites réelles de l'exchange (publiques, sans clé) → validation enrichie
    const limits = await resolveExchangeLimits(ctx, args.provider, args.pair);
    const basicValidation = validateOrderBasic(order, limits);
    if (!basicValidation.valid) {
      traceSteps.push(
        step("order", "error", `validation: ${basicValidation.error}`),
      );
      return {
        success: false,
        error: basicValidation.error,
        steps: traceSteps,
      };
    }

    // 7. Risk gate (avec capital démo)
    const riskGate = evaluateFullRiskGate(
      { ...order, atrPct: atrPct / 100, strategyId: args.strategyId },
      portfolio,
      undefined,
      undefined,
      DEFAULT_EXTENDED_RISK_CONFIG,
    );
    traceSteps.push(
      step(
        "risk",
        riskGate.allowed ? "ok" : "blocked",
        riskGate.allowed
          ? `risk gate validé · ${riskGate.checks.length} checks`
          : `BLOQUÉ · ${riskGate.allViolations.map((v: any) => v.ruleName).join(", ")}`,
      ),
    );

    if (!riskGate.allowed) {
      return {
        success: false,
        executed: false,
        blocked: true,
        signal,
        reason: riskGate.allViolations
          .map((v: any) => v.ruleName)
          .join(" · "),
        steps: traceSteps,
      };
    }

    // 8. Execute (simulateur paper)
    const result = executePaper(order);
    traceSteps.push(
      step(
        "order",
        "ok",
        `${order.type} ${order.side} ${order.size} ${args.pair} → ${result.status} @ ${result.fillPrice.toFixed(4)} · ${result.latencyMs}ms`,
        result.latencyMs,
      ),
    );

    // 9. Insert demo order
    const demoOrderId = `demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    await ctx.runMutation("demo/accounts:insertDemoOrder" as any, {
      userId: args.userId,
      provider: args.provider,
      orderId: demoOrderId,
      symbol: args.pair,
      side,
      type: "MARKET",
      price: result.fillPrice,
      qty: result.fillQty,
      status: result.status === "filled" ? "FILLED" : "REJECTED",
      filledQty: result.fillQty,
      avgFillPrice: result.fillPrice,
      fees: result.fillPrice * result.fillQty * 0.0005, // 0.05% taker
      slippage: Math.abs(result.slippage),
      latencyMs: result.latencyMs,
      linkedStrategyId: args.strategyId,
    });

    // 10. Insert demo position
    let positionId: string | undefined;
    if (result.status === "filled") {
      // Utiliser le TP calculé par l'exit engine
      const tpPrice = takeProfitPrice;

      const posResult = await ctx.runMutation(
        "demo/accounts:insertDemoPosition" as any,
        {
          userId: args.userId,
          provider: args.provider,
          symbol: args.pair,
          side: side === "BUY" ? "LONG" : "SHORT",
          size: result.fillQty,
          entryPrice: result.fillPrice,
          markPrice: result.fillPrice,
          unrealizedPnl: 0,
          leverage: args.leverage,
          margin:
            (result.fillQty * result.fillPrice) / args.leverage,
          liquidationPrice:
            side === "BUY"
              ? result.fillPrice * (1 - 1 / args.leverage * 0.9)
              : result.fillPrice * (1 + 1 / args.leverage * 0.9),
          stopLoss: stopPrice,
          takeProfit: tpPrice,
          status: "open",
          openedAt: now(),
          fees: result.fillPrice * result.fillQty * 0.0005,
          strategyId: args.strategyId,
        },
      );
      positionId = posResult.positionId;
      traceSteps.push(
        step(
          "position",
          "ok",
          `${side === "BUY" ? "LONG" : "SHORT"} ${result.fillQty} ${args.pair} @ ${result.fillPrice.toFixed(4)}`,
        ),
      );
    }

    // 11. Update demo account
    const orderFee = result.fillPrice * result.fillQty * 0.0005;
    await ctx.runMutation("demo/accounts:updateDemoAccount" as any, {
      userId: args.userId,
      accountId: demoAccount._id,
      totalFees: orderFee,
    });

    // 12. Notification
    if (result.status === "filled") {
      await ctx.runMutation("exchange/data:insertNotification" as any, {
        userId: args.userId,
        severity: "info",
        category: "execution",
        title: "Position démo ouverte",
        message: `${side === "BUY" ? "LONG" : "SHORT"} ${args.pair} @ ${result.fillPrice.toFixed(4)} — ${args.strategyName ?? args.strategyId}`,
        source: "demo-engine",
      });
    }

    // 13. Log exit engine events
    for (const evt of exitState.events) {
      traceSteps.push(step("risk", "ok", `${evt.type}: ${evt.reason}`));
    }

    // 14. Execution trace
    await ctx.runMutation("exchange/data:insertExecutionTrace" as any, {
      userId: args.userId,
      strategyId: args.strategyId,
      strategyName: args.strategyName,
      provider: "paper",
      pair: args.pair,
      mode: "demo",
      outcome: result.status === "filled" ? "executed" : "error",
      direction: signal.direction,
      totalLatencyMs: now() - startTime,
      steps: traceSteps,
    });

    // 15. Check guardrails
    await ctx.runMutation("demo/accounts:checkDemoGuardrails" as any, {
      userId: args.userId,
      accountId: demoAccount._id,
    });

    return {
      success: true,
      executed: result.status === "filled",
      signal,
      demoOrderId,
      positionId,
      result,
      fillPrice: result.fillPrice,
      fillQty: result.fillQty,
      fees: orderFee,
      steps: traceSteps,
      latencyMs: now() - startTime,
    };
  },
});

// ---- Batch cycle for all running demo strategies ----

export const runDemoCycle = action({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const strategies = await ctx.runQuery(
      "exchange/data:getUserStrategies" as any,
      { userId: args.userId },
    );

    const active = (strategies ?? []).filter(
      (s: any) =>
        s.status === "running" || s.status === "paper",
    );

    const results = [];
    for (const strat of active) {
      try {
        const res = await ctx.runAction(
          "demo/engine:runDemoPipeline" as any,
          {
            userId: args.userId,
            strategyId: strat._id,
            strategyName: strat.name,
            strategyType: strat.type,
            provider: strat.provider,
            pair: strat.pair,
            timeframe: strat.timeframe,
            params: strat.params,
            capital: strat.capital,
            leverage: strat.leverage,
          },
        );
        results.push({ strategyId: strat._id, name: strat.name, ...res });
      } catch (e: any) {
        results.push({
          strategyId: strat._id,
          name: strat.name,
          error: e.message,
        });
      }
    }

    return { total: active.length, results };
  },
});

// ---- Close a demo position ----

export const closeDemoPosition = action({
  args: {
    userId: v.id("users"),
    positionId: v.string(),
  },
  handler: async (ctx, args) => {
    const positions = await ctx.runQuery(
      "demo/accounts:getDemoPositions" as any,
      { userId: args.userId, status: "open" },
    );
    const pos = (positions ?? []).find((p: any) => p._id === args.positionId);
    if (!pos) throw new Error("Position démo introuvable");

    const realizedPnl = pos.unrealizedPnl;
    const fees = pos.fees;

    await ctx.runMutation("demo/accounts:closeDemoPosition" as any, {
      userId: args.userId,
      positionId: args.positionId as any,
      realizedPnl,
    });

    // Update account
    const account = await ctx.runQuery(
      "demo/accounts:getDemoAccount" as any,
      { userId: args.userId },
    );
    if (account) {
      await ctx.runMutation("demo/accounts:updateDemoAccount" as any, {
        userId: args.userId,
        accountId: account._id,
        realizedPnl,
        isWin: realizedPnl > 0,
      });
    }

    // Notification
    await ctx.runMutation("exchange/data:insertNotification" as any, {
      userId: args.userId,
      severity: "info",
      category: "execution",
      title: "Position démo clôturée",
      message: `${pos.symbol} ${pos.side} — PnL ${realizedPnl >= 0 ? "+" : ""}${realizedPnl.toFixed(2)} USDT`,
      source: "demo-engine",
    });

    return { realizedPnl, fees };
  },
});
