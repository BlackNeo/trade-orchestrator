"use node";

/* ============================================================
   STRATOS — Strategy Pipeline Orchestrator
   Architecture E2E : stratégie → signal → risk → ordre →
   position → logs → notifications → analytics.

   Chaque cycle produit une ExecutionTrace persistée
   (table executionTraces) — source de vérité de l'audit.
   ============================================================ */

import { action } from "../_generated/server";
import { v } from "convex/values";
import { fetchKlines } from "./binance";
import { fetchKlines as fetchOkxKlines } from "./okx";
import {
  toExchangeSymbol,
  toExchangeBar,
  type ExchangeProvider,
} from "./normalize";
import { resolveExchangeLimits } from "./sync";
import {
  generateSignal,
  paramsToRecord,
  type Kline,
  type StrategyType,
} from "../strategy/schema";
import { runBacktest } from "../strategy/backtest";
import {
  evaluateFullRiskGate,
  evaluateAutoPause,
  DEFAULT_EXTENDED_RISK_CONFIG,
  type ExtendedRiskConfig,
  type PortfolioState,
} from "../strategy/risk";
import {
  executePaper,
  validateOrderBasic,
  calculatePositionSize,
  formatOrderLog,
  type ExecOrder,
} from "../strategy/executor";
import {
  step,
  now,
  summarizeTrace,
  type ExecutionTrace,
  type LogCategory,
} from "../strategy/events";
import { computeMarketState, selectConfiguration } from "../strategy/selector";
import { assertCanAccessMethod } from "../auth/permissions";

// ---- Helper: durée d'une barre de timeframe (ms) ----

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

// ---- Helper: fetch klines for a strategy ----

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
    if (p === "binance") {
      return await fetchKlines(symbol, bar, limit);
    }
    return await fetchOkxKlines(symbol, bar, limit);
  } catch (e: any) {
    throw new Error(`Failed to fetch klines for ${symbol} (${provider}): ${e.message}`);
  }
}

// ---- Helper: build the real portfolio state from the DB ----

async function buildPortfolioState(
  ctx: any,
  userId: any,
): Promise<PortfolioState> {
  const positions = await ctx.runQuery("exchange/data:getUserPositions" as any, {
    userId,
  });
  const balances = await ctx.runQuery("exchange/data:getUserBalances" as any, {
    userId,
  });

  const totalStable = (balances ?? [])
    .filter((b: any) => /USDT|USD|USDC|BUSD/.test(b.asset))
    .reduce((a: number, b: any) => a + b.total, 0);
  const unrealized = (positions ?? [])
    .reduce((a: number, p: any) => a + p.unrealizedPnl, 0);

  const equity = totalStable + unrealized;
  const totalMargin = (positions ?? []).reduce((a: number, p: any) => a + p.margin, 0);
  const providerMargin: Record<string, number> = {};
  for (const p of positions ?? []) {
    providerMargin[p.provider] = (providerMargin[p.provider] ?? 0) + p.margin;
  }

  return {
    totalEquity: equity > 0 ? equity : 10000, // fallback si compte vide
    totalMarginUsed: totalMargin,
    dailyPnl: 0,
    peakEquity: equity,
    currentEquity: equity,
    positions: (positions ?? []).map((p: any) => ({
      symbol: p.symbol,
      side: p.side,
      margin: p.margin,
      leverage: p.leverage,
      notional: p.margin * p.leverage,
    })),
    providerMargin,
  };
}

// ---- Helper: log a structured event ----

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
    provider?: string;
    latencyMs?: number;
    retryCount?: number;
    errorCode?: string;
    origin?: string; // demo | paper | live
  },
) {
  await ctx.runMutation("exchange/data:insertLogEntry" as any, {
    userId: args.userId,
    level: args.level,
    source: args.source,
    message: args.message,
    linkedStrategyId: args.strategyId,
    linkedOrderId: args.orderId,
    provider: args.provider,
    latencyMs: args.latencyMs,
    retryCount: args.retryCount,
    errorCode: args.errorCode,
    eventCategory: args.category,
    origin: args.origin,
  });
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
    const klines = await fetchStrategyKlines(
      args.provider,
      args.pair,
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

// ---- Action: analyse du régime + cadence Swift Custom recommandée ----

export const selectStrategyConfig = action({
  args: {
    provider: v.string(),
    pair: v.string(),
    timeframe: v.string(),
    winRate20: v.optional(v.number()),
    drawdownPct: v.optional(v.number()),
  },
  handler: async (_, args) => {
    const klines = await fetchStrategyKlines(
      args.provider,
      args.pair,
      args.timeframe,
      200,
    );
    const state = computeMarketState(klines);
    const selection = selectConfiguration(state, {
      winRate20: args.winRate20,
      drawdownPct: args.drawdownPct,
    });
    return {
      state,
      selection,
      klineCount: klines.length,
    };
  },
});

// ---- Action: full E2E pipeline — signal → risk → order → position → audit ----

export const runStrategyPipeline = action({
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
    mode: v.union(v.literal("paper"), v.literal("live")),
    paperOnly: v.optional(v.boolean()), // force paper même si mode=live
    winRate: v.optional(v.number()), // perf récente (override du sélecteur)
    maxDrawdownPct: v.optional(v.number()), // drawdown actuel (override du sélecteur)
  },
  handler: async (ctx, args) => {
    // V3.4 — propriété du compte : on ne peut exécuter une stratégie que
    // sur SA PROPRE session. god/super_admin = droit de regard sur les
    // comptes tiers, jamais d'intervention (CES/MiCA).
    const actor: any = await ctx.runQuery("users:currentUser" as any);
    if (!actor || actor._id !== args.userId) {
      throw new Error("Accès refusé : vous ne pouvez exécuter une stratégie que sur votre propre compte.");
    }
    assertCanAccessMethod(actor, 40);

    const startTime = now();
    const traceSteps = [];
    const isPaper = args.mode === "paper" || args.paperOnly === true;
    const execProvider = isPaper ? "paper" : (args.provider as any);

    // 1. Fetch klines
    let klines: Kline[];
    try {
      klines = await fetchStrategyKlines(
        args.provider,
        args.pair,
        args.timeframe,
        200,
      );
      traceSteps.push(step("signal", "ok", `klines OK · ${klines.length} barres`));
    } catch (e: any) {
      traceSteps.push(step("signal", "error", `klines: ${e.message}`));
      await logEvent(ctx, {
        userId: args.userId,
        level: "ERROR",
        category: "api_error",
        source: `${args.provider}-gw`,
        message: `Erreur fetch klines ${args.pair}: ${e.message}`,
        strategyId: args.strategyId,
        provider: args.provider as any,
        origin: isPaper ? "paper" : "live",
      });
      await ctx.runMutation("exchange/data:insertExecutionTrace" as any, {
        userId: args.userId,
        strategyId: args.strategyId,
        strategyName: args.strategyName,
        provider: execProvider,
        pair: args.pair,
        mode: isPaper ? "paper" : "live",
        outcome: "error",
        direction: "NONE",
        totalLatencyMs: now() - startTime,
        steps: traceSteps,
      });
      return { success: false, error: e.message, steps: traceSteps };
    }

    // 2. (swift-custom) Résolution de la cadence — preset manuel ou sélecteur auto
    let effectiveParams = args.params;
    let selectorBlocked = false;
    let selectorNote: string | null = null;
    if (args.strategyType === "swift-custom") {
      const userRecord = paramsToRecord(args.params);
      if (userRecord.variant === "auto") {
        const state = computeMarketState(klines);
        const selection = selectConfiguration(state, {
          winRate20: args.winRate,
          drawdownPct: args.maxDrawdownPct,
        });
        if (selection.variant === "none") {
          selectorBlocked = true;
          selectorNote = `régime ${selection.regime} — ${selection.reasons.join(" · ")}`;
          traceSteps.push(
            step("selector", "skipped", selectorNote, undefined, { state, selection }),
          );
        } else {
          const presetEntries = Object.entries(selection.params ?? {}).map(([key, value]) => ({
            key,
            value,
          }));
          const userEntries = args.params.filter((p) => p.key !== "variant");
          effectiveParams = [
            ...presetEntries,
            ...userEntries,
            { key: "variant", value: selection.variant },
          ];
          selectorNote = `régime ${selection.regime} → cadence ${selection.variant} · ${selection.reasons.join(" · ")}`;
          traceSteps.push(
            step("selector", "ok", selectorNote, undefined, { state, selection }),
          );
        }
      }
    }

    // 3. Generate signal
    let signal = generateSignal(
      args.strategyType as StrategyType,
      klines,
      paramsToRecord(effectiveParams),
    );

    // 3b. Cadence interdite par le sélecteur → signal forcé NONE
    if (selectorBlocked) {
      signal = { ...signal, direction: "NONE", confidence: 0, reason: selectorNote ?? "Aucune cadence autorisée" };
    }

    // 3c. Throttle cooldown (barres sans ré-entrée après le dernier signal)
    const cooldownBars =
      parseInt(paramsToRecord(effectiveParams).cooldown_bars ?? "0", 10) || 0;
    if (cooldownBars > 0) {
      const lastSig: any = await ctx.runQuery(
        "exchange/data:getLastStrategySignal" as any,
        { userId: args.userId, strategyId: args.strategyId },
      );
      if (lastSig && now() - lastSig.timestamp < cooldownBars * timeframeMs(args.timeframe)) {
        signal = {
          ...signal,
          direction: "NONE",
          confidence: 0,
          reason: `Cooldown ${cooldownBars} barres — dernier signal ${new Date(lastSig.timestamp).toLocaleTimeString("fr-FR")}`,
        };
      }
    }
    traceSteps.push(
      step(
        "signal",
        signal.direction !== "NONE" ? "ok" : "skipped",
        `${signal.direction !== "NONE" ? `${signal.direction} @ ${signal.price}` : `aucun signal — ${signal.reason}`} · confiance ${(signal.confidence * 100).toFixed(0)}%`,
        undefined,
        { direction: signal.direction, confidence: signal.confidence, reason: signal.reason, metadata: signal.metadata },
      ),
    );

    // 3. Persist signal (brut) + log
    const signalId = await ctx.runMutation("exchange/data:insertSignal" as any, {
      userId: args.userId,
      strategyId: args.strategyId,
      direction: signal.direction,
      price: signal.price,
      confidence: signal.confidence,
      reason: signal.reason,
      metadata: signal.metadata,
      confirmed: false,
      validated: false,
      executionStatus: signal.direction === "NONE" ? "expired" : "pending",
    });
    await logEvent(ctx, {
      userId: args.userId,
      level: signal.direction !== "NONE" ? "SIGNAL" : "INFO",
      category: "signal_generated",
      source: args.strategyName ?? args.strategyId,
      message: signal.direction !== "NONE"
        ? `Signal ${signal.direction} ${args.pair} @ ${signal.price} — ${signal.reason}`
        : `Aucun signal — ${signal.reason}`,
      strategyId: args.strategyId,
      origin: isPaper ? "paper" : "live",
    });

    // 4. Si pas de signal → trace + stop
    if (signal.direction === "NONE") {
      await ctx.runMutation("exchange/data:insertExecutionTrace" as any, {
        userId: args.userId,
        strategyId: args.strategyId,
        strategyName: args.strategyName,
        provider: execProvider,
        pair: args.pair,
        mode: isPaper ? "paper" : "live",
        outcome: "no-signal",
        direction: "NONE",
        totalLatencyMs: now() - startTime,
        steps: traceSteps,
      });
      return { success: true, signal, executed: false, reason: "no-signal", steps: traceSteps, signalId };
    }

    // 5. Build REAL portfolio from DB
    const portfolio = await buildPortfolioState(ctx, args.userId);
    traceSteps.push(step("risk", "ok", `portfolio réel · équité ${Math.round(portfolio.totalEquity)} · ${portfolio.positions.length} positions`));

    // 6. Size + build order
    const side = signal.direction === "LONG" ? "BUY" : "SELL";
    const stopMult = parseFloat(
      args.params.find((p) => p.key === "atr_stop" || p.key === "stop" || p.key === "stop_atr")?.value ?? "2",
    );
    const tpMult = parseFloat(
      args.params.find((p) => p.key === "take_profit" || p.key === "take_profit_atr")?.value ?? "0",
    );
    const trailingMult = parseFloat(
      args.params.find((p) => p.key === "trailing_stop" || p.key === "trail_distance_atr")?.value ?? "0",
    );
    const atrPct = signal.metadata.atrPct ?? 2;
    const stopPrice =
      signal.direction === "LONG"
        ? signal.price * (1 - (stopMult * atrPct) / 100)
        : signal.price * (1 + (stopMult * atrPct) / 100);
    const tpPrice =
      tpMult > 0
        ? signal.direction === "LONG"
          ? signal.price * (1 + (tpMult * atrPct) / 100)
          : signal.price * (1 - (tpMult * atrPct) / 100)
        : undefined;
    const trailPrice =
      trailingMult > 0
        ? signal.direction === "LONG"
          ? signal.price * (1 - (trailingMult * atrPct) / 100)
          : signal.price * (1 + (trailingMult * atrPct) / 100)
        : undefined;

    const order: ExecOrder = {
      strategyId: args.strategyId,
      symbol: args.pair,
      side,
      type: "MARKET",
      size: calculatePositionSize(portfolio.totalEquity, 2.5, signal.price, stopPrice),
      price: signal.price,
      stopPrice,
      takeProfitPrice: tpPrice,
      leverage: args.leverage,
    };

    // Limites réelles de l'exchange (publiques, sans clé) → validation enrichie
    const limits = await resolveExchangeLimits(ctx, args.provider, args.pair);
    const basicValidation = validateOrderBasic(order, limits);
    if (!basicValidation.valid) {
      traceSteps.push(step("order", "error", `validation basique: ${basicValidation.error}`));
      await logEvent(ctx, {
        userId: args.userId,
        level: "ERROR",
        category: "order_rejected",
        source: `${args.provider}-gw`,
        message: `Ordre invalide: ${basicValidation.error}`,
        strategyId: args.strategyId,
        origin: isPaper ? "paper" : "live",
      });
      await ctx.runMutation("exchange/data:insertExecutionTrace" as any, {
        userId: args.userId,
        strategyId: args.strategyId,
        strategyName: args.strategyName,
        provider: execProvider,
        pair: args.pair,
        mode: isPaper ? "paper" : "live",
        outcome: "error",
        direction: signal.direction,
        totalLatencyMs: now() - startTime,
        steps: traceSteps,
      });
      return { success: false, error: basicValidation.error, steps: traceSteps };
    }

    // 7. Full risk gate (core + stratégie + actif + kill switch)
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
          : `BLOQUÉ · ${riskGate.allViolations.map((vi) => vi.ruleName).join(", ")}`,
        undefined,
        { allowed: riskGate.allowed, violations: riskGate.allViolations },
      ),
    );

    // 7b. Journaliser les violations
    if (riskGate.allViolations.length > 0) {
      for (const violation of riskGate.allViolations) {
        await ctx.runMutation("exchange/data:insertRiskViolation" as any, {
          userId: args.userId,
          ruleId: violation.ruleId,
          ruleName: violation.ruleName,
          severity: violation.severity,
          message: violation.message,
          blocked: violation.blocked && !riskGate.allowed,
          simulationMode: DEFAULT_EXTENDED_RISK_CONFIG.simulationMode,
          metadata: { strategyId: args.strategyId, pair: args.pair, signalId },
        });
      }
      await logEvent(ctx, {
        userId: args.userId,
        level: "RISK",
        category: "risk_violation",
        source: "risk-engine",
        message: riskGate.allowed
          ? `${riskGate.allViolations.length} violation(s) observée(s) (mode simulation)`
          : `Ordre bloqué — ${riskGate.allViolations.map((vi) => vi.ruleName).join(" · ")}`,
        strategyId: args.strategyId,
        origin: isPaper ? "paper" : "live",
      });
    }

    if (!riskGate.allowed) {
      // Signal rejeté + notification + trace
      await ctx.runMutation("exchange/data:confirmSignal" as any, {
        signalId,
        confirmed: false,
        rejectionReason: riskGate.allViolations.map((vi) => vi.ruleName).join(" · "),
      });
      await ctx.runMutation("exchange/data:insertNotification" as any, {
        userId: args.userId,
        severity: "critical",
        category: "risk",
        title: "Signal bloqué par le risk engine",
        message: `${args.pair} ${signal.direction} @ ${signal.price} — ${riskGate.allViolations.map((vi) => vi.ruleName).join(" · ")}`,
        source: "risk-engine",
      });
      await ctx.runMutation("exchange/data:insertExecutionTrace" as any, {
        userId: args.userId,
        strategyId: args.strategyId,
        strategyName: args.strategyName,
        provider: execProvider,
        pair: args.pair,
        mode: isPaper ? "paper" : "live",
        outcome: "blocked",
        direction: signal.direction,
        totalLatencyMs: now() - startTime,
        steps: traceSteps,
      });
      return { success: false, signal, executed: false, blocked: true, reason: riskGate.allViolations.map((vi) => vi.ruleName).join(" · "), steps: traceSteps, signalId };
    }

    // 8. Ajuster la taille si nécessaire
    if (riskGate.allowed && order.size === 0) {
      order.size = Math.max(0.001, 0);
    }

    // 9. Exécution
    //   • mode "paper" (ou paperOnly forcé) → executePaper (simulateur déterministe).
    //   • mode "live" → enqueueLiveOrderRequest : la signature HMAC n'arrive
    //     côté exchange qu'après confirmation humaine (master+).
    //     Plus aucun fallback paper en mode live — verrou P0 production.
    let result;
    let liveConfirmation: any = null;
    let awaitingManualConfirmation = false;
    if (isPaper) {
      result = executePaper(order);
    } else {
      liveConfirmation = await ctx.runAction(
        "strategy/liveConfirmation:enqueueLiveOrderRequest" as any,
        {
          userId: args.userId,
          signalId,
          provider: args.provider as any,
          symbol: args.pair,
          side,
          type: order.type,
          size: order.size,
          price: order.price,
          leverage: args.leverage,
          strategyId: args.strategyId,
          strategyName: args.strategyName,
        },
      );
      traceSteps.push(
        step(
          "order",
          "pending",
          `Confirmation manuelle requise — ${args.provider} ${side} ${args.pair} qty ${order.size} @ ${order.price.toFixed(4)} · TTL ${liveConfirmation?.ttlSeconds ?? 0}s`,
          undefined,
          {
            state: "pending",
            expiresAt: liveConfirmation?.expiresAt,
            idempotencyKey: liveConfirmation?.idempotencyKey,
          },
        ),
      );
      result = {
        orderId: liveConfirmation?.idempotencyKey ?? `pending-${Date.now().toString(36)}`,
        provider: args.provider as any,
        status: "open" as const,
        fillPrice: order.price,
        fillQty: 0,
        slippage: 0,
        latencyMs: 0,
        timestamp: Date.now(),
      };
      awaitingManualConfirmation = true;
    }
    if (!awaitingManualConfirmation) {
      traceSteps.push(
        step(
          "order",
          result.status === "filled" || result.status === "open" ? "ok" : "error",
          `${order.type} ${order.side} ${order.size} ${args.pair} → ${result.status} @ ${result.fillPrice.toFixed(4)} · ${result.latencyMs}ms`,
          result.latencyMs,
          { orderId: result.orderId, status: result.status, fillPrice: result.fillPrice, fillQty: result.fillQty },
        ),
      );
    }

    // 10. Log execution
    await logEvent(ctx, {
      userId: args.userId,
      level: result.status === "filled" || result.status === "open" ? "ORDER" : "ERROR",
      category: result.status === "filled" ? "order_filled" : result.status === "open" ? "order_sent" : "order_rejected",
      source: `${args.provider}-gw`,
      message: formatOrderLog(result, order),
      strategyId: args.strategyId,
      orderId: result.orderId,
      provider: args.provider as any,
      latencyMs: result.latencyMs,
      origin: isPaper ? "paper" : "live",
    });

    // 11. Persist order (lié à la stratégie)
    //     En mode live pending : on NE PERSISTE PAS dans accountOrders — c'est le résultat
    //     de confirmLiveOrder (sur confirmation humaine) qui créera la vraie ligne.
    let orderId: string | undefined;
    if (!awaitingManualConfirmation) {
      orderId = await ctx.runMutation("exchange/data:insertOrder" as any, {
        userId: args.userId,
        provider: args.provider,
        orderId: result.orderId,
        symbol: args.pair,
        side,
        type: order.type,
        price: result.fillPrice,
        qty: result.fillQty,
        status: result.status === "filled" ? "FILLED" : result.status === "open" ? "PENDING" : "REJECTED",
        linkedStrategyId: args.strategyId,
        filledQty: result.fillQty,
        avgFillPrice: result.fillPrice,
        error: result.error,
        errorClass: undefined,
        retries: 0,
        cancelable: result.status === "open",
      });
    }

    // 12. Si rempli → upsert position + lier le signal (skip en live pending)
    let positionId: string | undefined;
    if (!awaitingManualConfirmation && (result.status === "filled" || result.status === "open")) {
      const posResult = await ctx.runMutation("exchange/data:insertPosition" as any, {
        userId: args.userId,
        provider: args.provider,
        symbol: args.pair,
        side: side === "BUY" ? "LONG" : "SHORT",
        size: result.fillQty,
        entryPrice: result.fillPrice,
        markPrice: result.fillPrice,
        unrealizedPnl: 0,
        leverage: args.leverage,
        margin: (result.fillQty * result.fillPrice) / args.leverage,
        liquidationPrice: side === "BUY"
          ? result.fillPrice * (1 - 1 / args.leverage * 0.9)
          : result.fillPrice * (1 + 1 / args.leverage * 0.9),
        stopLoss: stopPrice,
        takeProfit: tpPrice,
        trailingStop: trailPrice,
        status: "open",
        openedAt: now(),
      });
      positionId = posResult.positionId;
      traceSteps.push(step("position", "ok", `${posResult.created ? "ouverte" : "mise à jour"} · ${side === "BUY" ? "LONG" : "SHORT"} ${result.fillQty} ${args.pair} @ ${result.fillPrice.toFixed(4)}`, result.latencyMs));
      await logEvent(ctx, {
        userId: args.userId,
        level: "ORDER",
        category: "order_filled",
        source: `${args.provider}-gw`,
        message: `Position ${side === "BUY" ? "LONG" : "SHORT"} ${args.pair} — ${result.fillQty} @ ${result.fillPrice.toFixed(4)} · levier ${args.leverage}x`,
        strategyId: args.strategyId,
        orderId: result.orderId,
        provider: args.provider as any,
        latencyMs: result.latencyMs,
        origin: isPaper ? "paper" : "live",
      });
    }

    // 13. Confirmer le signal — skip si live pending (géré par liveConfirmation).
    if (!awaitingManualConfirmation) {
      await ctx.runMutation("exchange/data:confirmSignal" as any, {
        signalId,
        confirmed: result.status === "filled" || result.status === "open",
        linkedOrderId: result.orderId,
        linkedPositionId: positionId,
        rejectionReason: result.error,
      });
    }

    // 14. Auto-pause évaluation (pertes consécutives / drawdown / trades)
    const autoPause = evaluateAutoPause({
      consecutiveLosses: 0, // à alimenter par l'analytics des trades
      dailyTrades: 1,
      strategyDrawdownPct: 0,
      config: DEFAULT_EXTENDED_RISK_CONFIG,
    });
    if (autoPause.shouldPause) {
      await ctx.runMutation("exchange/data:autoDisableStrategy" as any, {
        strategyId: args.strategyId,
        reason: autoPause.reason ?? "Auto-pause déclenchée",
      });
      traceSteps.push(step("auto-pause", "ok", `stratégie mise en pause — ${autoPause.reason}`));
    }

    // 15. Notification si rejeté
    if (result.status === "rejected") {
      await ctx.runMutation("exchange/data:insertNotification" as any, {
        userId: args.userId,
        severity: "critical",
        category: "execution",
        title: "Ordre rejeté",
        message: `${result.orderId} — ${result.error ?? "Erreur inconnue"}`,
        source: `${args.provider}-gw`,
      });
      traceSteps.push(step("notification", "error", `notification critique envoyée`));
    } else if (result.status === "filled") {
      await ctx.runMutation("exchange/data:insertNotification" as any, {
        userId: args.userId,
        severity: "info",
        category: "execution",
        title: "Position ouverte",
        message: `${side === "BUY" ? "LONG" : "SHORT"} ${args.pair} @ ${result.fillPrice.toFixed(4)} — ${args.strategyName ?? args.strategyId}`,
        source: `${args.provider}-gw`,
      });
      traceSteps.push(step("notification", "ok", `notification d'exécution envoyée`));
    }

    // 16. Persist execution trace (audit)
    const trace: ExecutionTrace = {
      userId: args.userId as unknown as string,
      strategyId: args.strategyId,
      strategyName: args.strategyName,
      provider: execProvider,
      pair: args.pair,
      mode: isPaper ? "paper" : "live",
      // En mode live avec pending : outcome = "blocked" (sémantiquement bloqué en
      // attendant la confirmation manuelle) — message détaillé dans les steps.
      outcome: awaitingManualConfirmation
        ? "blocked"
        : result.status === "filled" || result.status === "open"
          ? "executed"
          : "error",
      direction: signal.direction,
      totalLatencyMs: now() - startTime,
      steps: traceSteps,
      createdAt: now(),
    };
    await ctx.runMutation("exchange/data:insertExecutionTrace" as any, {
      userId: args.userId,
      strategyId: args.strategyId,
      strategyName: args.strategyName,
      provider: execProvider,
      pair: args.pair,
      mode: isPaper ? "paper" : "live",
      outcome: trace.outcome,
      direction: signal.direction,
      totalLatencyMs: trace.totalLatencyMs,
      steps: traceSteps,
    });

    return {
      success: true,
      executed: result.status === "filled" || result.status === "open",
      signal,
      signalId,
      orderId,
      positionId,
      result,
      riskGate: {
        allowed: riskGate.allowed,
        checks: riskGate.checks.map((c) => ({ id: c.id, name: c.name, passed: c.passed, value: c.value, threshold: c.threshold, severity: c.severity })),
        violations: riskGate.allViolations,
      },
      trace: summarizeTrace(trace),
      steps: traceSteps,
      latencyMs: now() - startTime,
    };
  },
});

// ---- Action: batch cycle for all running strategies (scheduler) ----

export const runActiveStrategiesCycle = action({
  args: {
    userId: v.id("users"),
    paperOnly: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    // V3.4 — cycle stratégies : uniquement sur son propre compte.
    const actor: any = await ctx.runQuery("users:currentUser" as any);
    if (!actor || actor._id !== args.userId) {
      throw new Error("Accès refusé : vous ne pouvez lancer un cycle que sur votre propre compte.");
    }

    const strategies = await ctx.runQuery("exchange/data:getUserStrategies" as any, {
      userId: args.userId,
    });

    const active = (strategies ?? []).filter(
      (s: any) => s.status === "running" || s.status === "paper",
    );

    const results = [];
    for (const strat of active) {
      try {
        const res = await ctx.runAction("exchange/strategyActions:runStrategyPipeline" as any, {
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
          mode: strat.mode ?? "paper",
          paperOnly: args.paperOnly ?? true,
          winRate: strat.winRate,
          maxDrawdownPct: strat.maxDrawdown,
        });
        results.push({ strategyId: strat._id, name: strat.name, ...res });
      } catch (e: any) {
        results.push({ strategyId: strat._id, name: strat.name, error: e.message });
      }
    }

    return { total: active.length, results };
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
    // Phase 6 : backtest (analyse avancée) réservé aux accès ≥ 55%, propriétaire vérifié.
    // Les actions n'ont pas de ctx.db : on passe par currentUser (résout l'identité).
    const me: any = await ctx.runQuery("users:currentUser" as any);
    if (!me || me._id !== args.userId) {
      throw new Error("Accès refusé : cet identifiant ne correspond pas à votre compte.");
    }
    assertCanAccessMethod(me, 55);

    const symbol = toExchangeSymbol(args.provider as ExchangeProvider, args.pair);
    const limit = Math.min(500, Math.max(80, args.limit ?? 400));
    const start = Date.now();

    const klines = await fetchStrategyKlines(
      args.provider,
      args.pair,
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
        eventCategory: "system_event",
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
      eventCategory: "system_event",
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

// ---- Action: sync all strategies (batch evaluate, no execution) ----

export const syncAllStrategies = action({
  args: {
    userId: v.id("users"),
  },
  handler: async (ctx, args) => {
    // V3.4 — sync : uniquement sur son propre compte.
    const actor: any = await ctx.runQuery("users:currentUser" as any);
    if (!actor || actor._id !== args.userId) {
      throw new Error("Accès refusé : vous ne pouvez synchroniser que votre propre compte.");
    }

    const strategies = await ctx.runQuery("exchange/data:getUserStrategies" as any, {
      userId: args.userId,
    });

    const results = [];
    for (const strat of strategies) {
      if (strat.status !== "running" && strat.status !== "paper") continue;
      try {
        const klines = await fetchStrategyKlines(
          strat.provider,
          strat.pair,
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
