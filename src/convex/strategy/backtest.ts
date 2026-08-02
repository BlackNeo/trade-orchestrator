/* ============================================================
   STRATOS — Backtest Engine
   Rejeu OHLCV isolé du live : signaux → entrées/sorties,
   frais, slippage, stops ATR, trailing, et calcul complet
   des métriques de validation.
   Pure TS — exécutable côté action Convex.
   ============================================================ */

import {
  generateSignal,
  atr,
  type Kline,
  type StrategyType,
} from "./schema";
import { paramsToRecord } from "./params";

export interface BacktestRequest {
  type: StrategyType;
  klines: Kline[];
  params: Array<{ key: string; value: string }>;
  timeframe?: string;
  initialCapital?: number;
  feesBps?: number; // taker fee en points de base
  slippageBps?: number; // slippage en points de base
  riskPct?: number; // risque par trade (% capital)
  maxPositionPct?: number; // cap exposition par position (% capital)
}

export interface BacktestTrade {
  entryTime: number;
  exitTime: number;
  side: "LONG" | "SHORT";
  entryPrice: number;
  exitPrice: number;
  size: number;
  pnl: number;
  pnlPct: number;
  fees: number;
  durationBars: number;
  exitReason: "signal" | "stop" | "take-profit" | "trailing" | "end";
}

export interface BacktestMetrics {
  netReturnPct: number;
  grossReturnPct: number;
  netProfit: number;
  feesPaid: number;
  feeImpactPct: number;
  winRate: number;
  profitFactor: number;
  avgWinLoss: number;
  maxDrawdown: number;
  sharpe: number;
  sortino: number;
  calmar: number;
  trades: number;
  maxConsecLosses: number;
  avgExposurePct: number;
  avgDurationBars: number;
  timeInMarket: number; // % de barres exposé
}

export interface BacktestResult {
  error?: string;
  trades: BacktestTrade[];
  equityCurve: number[];
  drawdownSeries: number[];
  metrics: BacktestMetrics | null;
  klinesUsed: number;
}

const MIN_BARS = 80;

function timeframeHours(tf?: string): number {
  const m = /^(\d+)(m|h|d|w)$/.exec(tf ?? "1h");
  if (!m) return 1;
  const n = parseInt(m[1], 10);
  switch (m[2]) {
    case "m":
      return n / 60;
    case "h":
      return n;
    case "d":
      return n * 24;
    case "w":
      return n * 24 * 7;
  }
  return 1;
}

function barsPerYear(tf?: string): number {
  return (365 * 24) / timeframeHours(tf);
}

export function runBacktest(req: BacktestRequest): BacktestResult {
  const { klines, type, params } = req;
  if (!klines || klines.length < MIN_BARS) {
    return {
      error: `Données insuffisantes (${klines?.length ?? 0} barres < ${MIN_BARS} requises).`,
      trades: [],
      equityCurve: [],
      drawdownSeries: [],
      metrics: null,
      klinesUsed: klines?.length ?? 0,
    };
  }

  const initialCapital = req.initialCapital ?? 10000;
  const feesBps = req.feesBps ?? 5;
  const slippageBps = req.slippageBps ?? 5;
  const maxPositionPct = req.maxPositionPct ?? 25;

  const feeFactor = feesBps / 10000;
  const slipFactor = slippageBps / 10000;
  const record = paramsToRecord(params);

  const riskPct = req.riskPct ?? clamp(Number(record.risk_per_trade_pct ?? 2.5), 0.05, 5);
  const stopMult = clamp(Number(record.stop ?? record.atr_stop ?? record.stop_atr ?? 2), 0.1, 20);
  const tpMult = clamp(Number(record.take_profit ?? record.take_profit_atr ?? 3), 0.1, 30);
  const trailingMult = clamp(Number(record.trailing_stop ?? record.trail_distance_atr ?? 0), 0, 20);
  const trailActivationMult = clamp(Number(record.trail_activation_atr ?? 0), 0, 20);
  const cooldownBars = clamp(Math.round(Number(record.cooldown_bars ?? 0) || 0), 0, 200);

  const trades: BacktestTrade[] = [];
  const equityCurve: number[] = [];
  const drawdownSeries: number[] = [];

  let cash = initialCapital;
  let equity = initialCapital;
  let peak = initialCapital;
  let maxDD = 0;
  let grossWin = 0;
  let grossLoss = 0;
  let wins = 0;
  let losses = 0;
  let maxConsecLosses = 0;
  let consecLosses = 0;
  let feesPaid = 0;
  let grossPnl = 0; // hors frais
  let barsExposed = 0;
  let exposureSum = 0;
  let dailyReturns: number[] = [];
  let lastEquity = initialCapital;

  // Position courante
  let pos: {
    side: "LONG" | "SHORT";
    size: number;
    entryPrice: number;
    stop: number;
    takeProfit: number;
    trailing: number; // 0 = désactivé
    trailActive: boolean; // trailing activé après trail_activation_atr × ATR de gain
    entryBar: number;
    feesPaid: number;
  } | null = null;

  // Dernière barre de sortie (garde-fou cooldown_bars)
  let lastExitBar = -1;

  const warmup = Math.min(220, klines.length - 60);

  for (let i = warmup; i < klines.length; i++) {
    const bar = klines[i];
    const prevClose = klines[i - 1].close;

    if (pos) {
      // --- Gestion d'une position ouverte ---
      const { side, size, entryPrice, stop, takeProfit, trailing } = pos;
      let exitPrice: number | null = null;
      let exitReason: BacktestTrade["exitReason"] | null = null;

      // Stop hit intra-barre
      if (side === "LONG" && bar.low <= stop) {
        exitPrice = stop;
        exitReason = "stop";
      } else if (side === "SHORT" && bar.high >= stop) {
        exitPrice = stop;
        exitReason = "stop";
      }

      // Take-profit hit
      if (exitPrice === null) {
        if (side === "LONG" && bar.high >= takeProfit) {
          exitPrice = takeProfit;
          exitReason = "take-profit";
        } else if (side === "SHORT" && bar.low <= takeProfit) {
          exitPrice = takeProfit;
          exitReason = "take-profit";
        }
      }

      // Trailing stop ratcheté (activé après trail_activation_atr × ATR de gain)
      let nextTrailing = trailing;
      if (trailingMult > 0) {
        const atrValues = atr(klines.slice(0, i + 1), 14);
        const atrNow = atrValues[atrValues.length - 1];
        const profit = side === "LONG" ? bar.close - entryPrice : entryPrice - bar.close;
        const activationDist = trailActivationMult * atrNow;
        if (!pos.trailActive && profit >= activationDist) pos.trailActive = true;
        if (pos.trailActive) {
          const newStop =
            side === "LONG" ? bar.close - trailingMult * atrNow : bar.close + trailingMult * atrNow;
          nextTrailing =
            side === "LONG" ? Math.max(newStop, trailing) : Math.min(newStop, trailing);
          if (
            exitPrice === null &&
            (side === "LONG" ? bar.low <= nextTrailing : bar.high >= nextTrailing)
          ) {
            exitPrice = nextTrailing;
            exitReason = "trailing";
          }
        }
      }

      // Sortie par signal opposé (clôture barre)
      if (exitPrice === null) {
        const sig = generateSignal(type, klines.slice(0, i + 1), record);
        if (sig.direction !== "NONE" && sig.direction !== (side === "LONG" ? "LONG" : "SHORT")) {
          exitPrice = prevClose;
          exitReason = "signal";
        }
      }

      if (exitPrice !== null && exitReason) {
        lastExitBar = i;
        // Frais de sortie + slippage sur sortie par signal (les stops sont nets)
        const slip = exitReason === "signal" ? (side === "LONG" ? -slipFactor : slipFactor) : 0;
        const netExit = exitPrice * (1 + slip);
        const gross = side === "LONG" ? (netExit - entryPrice) * size : (entryPrice - netExit) * size;
        const fee = (entryPrice * size + netExit * size) * feeFactor;
        const pnl = gross - fee - pos.feesPaid;

        grossPnl += gross;
        feesPaid += fee;
        cash += pnl;

        if (pnl > 0) {
          wins++;
          grossWin += pnl;
          consecLosses = 0;
        } else {
          losses++;
          grossLoss += -pnl;
          consecLosses++;
          maxConsecLosses = Math.max(maxConsecLosses, consecLosses);
        }

        trades.push({
          entryTime: klines[pos.entryBar].openTime,
          exitTime: bar.openTime,
          side,
          entryPrice,
          exitPrice: netExit,
          size,
          pnl,
          pnlPct: entryPrice > 0 ? (pnl / (entryPrice * size)) * 100 : 0,
          fees: fee + pos.feesPaid,
          durationBars: i - pos.entryBar,
          exitReason,
        });
        pos = null;
      } else {
        pos.trailing = nextTrailing;
      }
    }

    // --- Mark-to-market + courbe equity ---
    if (pos) {
      const notional = pos.size * bar.close;
      const unrealized =
        pos.side === "LONG" ? (bar.close - pos.entryPrice) * pos.size : (pos.entryPrice - bar.close) * pos.size;
      equity = cash + unrealized;
      barsExposed++;
      exposureSum += (notional / equity) * 100;
    } else {
      equity = cash;
    }

    if (equity > peak) peak = equity;
    const dd = peak > 0 ? ((equity - peak) / peak) * 100 : 0;
    if (dd < maxDD) maxDD = dd;
    equityCurve.push(Math.round(equity * 100) / 100);
    drawdownSeries.push(Math.round(dd * 100) / 100);

    if (lastEquity > 0) dailyReturns.push(equity / lastEquity - 1);
    lastEquity = equity;

    // --- Entrée sur signal (respect du cooldown après sortie) ---
    if (!pos && (lastExitBar < 0 || i - lastExitBar >= cooldownBars)) {
      const sig = generateSignal(type, klines.slice(0, i + 1), record);
      if (sig.direction === "LONG" || sig.direction === "SHORT") {
        const side = sig.direction;
        const atrValues = atr(klines.slice(0, i + 1), 14);
        const atrNow = atrValues[atrValues.length - 1] || bar.close * 0.01;
        const entryPrice = bar.close * (side === "LONG" ? 1 + slipFactor : 1 - slipFactor);
        const stopDist = stopMult * atrNow;
        const riskAmount = equity * (riskPct / 100);

        let size = stopDist > 0 ? riskAmount / stopDist : 0;
        const maxNotional = equity * (maxPositionPct / 100);
        if (size * entryPrice > maxNotional) size = maxNotional / entryPrice;
        if (size <= 0) continue;

        const fee = entryPrice * size * feeFactor;
        cash -= fee;
        feesPaid += fee;

        pos = {
          side,
          size,
          entryPrice,
          stop: side === "LONG" ? entryPrice - stopDist : entryPrice + stopDist,
          takeProfit: side === "LONG" ? entryPrice + tpMult * atrNow : entryPrice - tpMult * atrNow,
          trailing: 0,
          trailActive: false,
          entryBar: i,
          feesPaid: fee,
        };
      }
    }
  }

  // --- Clôture finale (position encore ouverte en fin de série) ---
  if (pos) {
    const last = klines[klines.length - 1];
    const { side, size, entryPrice } = pos;
    const gross = side === "LONG" ? (last.close - entryPrice) * size : (entryPrice - last.close) * size;
    const fee = (entryPrice * size + last.close * size) * feeFactor;
    const pnl = gross - fee - pos.feesPaid;
    grossPnl += gross;
    feesPaid += fee;
    cash += pnl;
    if (pnl > 0) wins++;
    else {
      losses++;
      grossLoss += -pnl;
      maxConsecLosses = Math.max(maxConsecLosses, consecLosses + 1);
    }
    trades.push({
      entryTime: klines[pos.entryBar].openTime,
      exitTime: last.openTime,
      side,
      entryPrice,
      exitPrice: last.close,
      size,
      pnl,
      pnlPct: entryPrice > 0 ? (pnl / (entryPrice * size)) * 100 : 0,
      fees: fee + pos.feesPaid,
      durationBars: klines.length - 1 - pos.entryBar,
      exitReason: "end",
    });
  }

  const finalEquity = cash;
  const netProfit = finalEquity - initialCapital;
  const netReturnPct = (netProfit / initialCapital) * 100;
  const grossReturnPct = (grossPnl / initialCapital) * 100;
  const totalTrades = trades.length;

  const mean = dailyReturns.length
    ? dailyReturns.reduce((a, b) => a + b, 0) / dailyReturns.length
    : 0;
  const variance = dailyReturns.length > 1
    ? dailyReturns.reduce((a, r) => a + (r - mean) ** 2, 0) / (dailyReturns.length - 1)
    : 0;
  const std = Math.sqrt(variance);
  const barsYear = Math.sqrt(barsPerYear(req.timeframe));
  const sharpe = std > 0 ? (mean / std) * barsYear : 0;
  const downside = dailyReturns.filter((r) => r < 0);
  const downsideDev = downside.length > 1
    ? Math.sqrt(downside.reduce((a, r) => a + r * r, 0) / downside.length)
    : 0;
  const sortino = downsideDev > 0 ? (mean / downsideDev) * barsYear : 0;

  const winRate = totalTrades > 0 ? (wins / totalTrades) * 100 : 0;
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0;
  const avgWin = wins > 0 ? grossWin / wins : 0;
  const avgLoss = losses > 0 ? grossLoss / losses : 0;
  const avgWinLoss = avgLoss > 0 ? avgWin / avgLoss : avgWin > 0 ? Infinity : 0;
  const avgDurationBars = totalTrades > 0 ? trades.reduce((a, t) => a + t.durationBars, 0) / totalTrades : 0;
  const timeInMarket = (barsExposed / equityCurve.length) * 100;
  const avgExposurePct = barsExposed > 0 ? exposureSum / barsExposed : 0;

  return {
    trades,
    equityCurve,
    drawdownSeries,
    klinesUsed: klines.length,
    metrics: {
      netReturnPct: round2(netReturnPct),
      grossReturnPct: round2(grossReturnPct),
      netProfit: round2(netProfit),
      feesPaid: round2(feesPaid),
      feeImpactPct: round2((feesPaid / initialCapital) * 100),
      winRate: round2(winRate),
      profitFactor: Number.isFinite(profitFactor) ? round2(profitFactor) : 0,
      avgWinLoss: Number.isFinite(avgWinLoss) ? round2(avgWinLoss) : 0,
      maxDrawdown: round2(maxDD),
      sharpe: round2(sharpe),
      sortino: round2(sortino),
      calmar: round2(maxDD !== 0 ? netReturnPct / Math.abs(maxDD) : 0),
      trades: totalTrades,
      maxConsecLosses,
      avgExposurePct: round2(avgExposurePct),
      avgDurationBars: round2(avgDurationBars),
      timeInMarket: round2(timeInMarket),
    },
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
  if (Number.isNaN(n)) return min;
  return Math.min(max, Math.max(min, n));
}
