/* ============================================================
   STRATOS — Swift Custom Configuration Selector
   Détermine la cadence (fast / mid / prudent) à activer selon
   le régime de marché, la force de la tendance, la qualité du
   momentum, la présence d'un breakout, la performance récente
   et le drawdown courant.

   Règles de non-trading (garde-fous durs) :
   - volatilité anormale (ATR % ≥ 6 %)  → entrée interdite
   - marché en range / trop calme        → entrée interdite
   - drawdown ≥ −15 %                    → aucun nouveau risque
   - win rate 20j < 40 %                 → rétrogradation d'un cran
   Pure TS — exécutable côté action Convex.
   ============================================================ */

import {
  adx,
  atr,
  ema,
  sma,
  SWIFT_PRESETS,
  type Kline,
  type SwiftVariant,
} from "./schema";

export type MarketRegime = "trending" | "ranging" | "volatile" | "quiet";

export interface MarketState {
  trend: "up" | "down" | "flat";
  adx: number; // ADX(14)
  atrPct: number; // ATR(14) en % du prix
  momentum: number; // prix vs EMA(10) en ×ATR
  gap: number; // écart EMA(10)/EMA(30) en ×ATR
  volumeRatio: number; // volume courant vs moy. volume(20)
  breakout: boolean; // prix au-delà des extrêmes récents
}

/** Performance observée de la stratégie (pour l'override). */
export interface StrategyPerf {
  winRate20?: number; // % — fenêtre 20 derniers trades
  drawdownPct?: number; // % — drawdown actuel (négatif)
  backtestSharpe?: number; // robustesse backtest (référence)
}

export interface ConfigSelection {
  variant: SwiftVariant | "none";
  params: Record<string, string> | null;
  regime: MarketRegime;
  reasons: string[];
}

const LOOKBACK = 30; // extrêmes récents pour la détection de breakout

/** État de marché calculé sur la dernière barre. */
export function computeMarketState(klines: Kline[]): MarketState {
  const closes = klines.map((k) => k.close);
  const volumes = klines.map((k) => k.volume);
  const fastEMA = ema(closes, 10);
  const slowEMA = ema(closes, 30);
  const atrValues = atr(klines, 14);
  const adxValues = adx(klines, 14);
  const volSMA = sma(volumes, 20);

  const last = closes[closes.length - 1];
  const lastATR = atrValues[atrValues.length - 1] || last * 0.01;
  const atrPct = (lastATR / last) * 100;
  const adxNow = adxValues[adxValues.length - 1];
  const gap = (fastEMA[fastEMA.length - 1] - slowEMA[slowEMA.length - 1]) / lastATR;
  const momentum = (last - fastEMA[fastEMA.length - 1]) / lastATR;
  const volumeRatio = volumes[volumes.length - 1] / (volSMA[volSMA.length - 1] || 1);

  const recent = klines.slice(-LOOKBACK - 1);
  const rangeHigh = Math.max(...recent.map((k) => k.high));
  const rangeLow = Math.min(...recent.map((k) => k.low));
  const breakout = last > rangeHigh * 1.003 || last < rangeLow * 0.997;

  const trend = gap >= 0.3 ? "up" : gap <= -0.3 ? "down" : "flat";

  return { trend, adx: adxNow, atrPct, momentum, gap, volumeRatio, breakout };
}

/** Classification du régime de marché. */
export function detectRegime(state: MarketState): MarketRegime {
  if (state.atrPct >= 6) return "volatile";
  if (state.atrPct < 0.4) return "quiet";
  if (state.adx >= 25) return "trending";
  return "ranging";
}

/**
 * Override de performance : rétrogradation ou arrêt complet.
 * Prioritaire sur le choix de cadence issu du régime.
 */
export function applyPerformanceOverride(
  variant: SwiftVariant,
  perf?: StrategyPerf,
): { variant: SwiftVariant | "none"; reasons: string[] } {
  const reasons: string[] = [];
  if (!perf) return { variant, reasons };

  if (perf.drawdownPct !== undefined && perf.drawdownPct <= -15) {
    reasons.push(
      `drawdown ${perf.drawdownPct.toFixed(1)} % ≤ −15 % → pas de nouveau capital risqué`,
    );
    return { variant: "none", reasons };
  }
  if (perf.winRate20 !== undefined && perf.winRate20 < 40) {
    // Chaîne de rétrogradation complète : micro-scalp → ultra-short → fast → mid → prudent → none
    const demotionChain: Record<SwiftVariant, SwiftVariant | "none"> = {
      "micro-scalp": "ultra-short",
      "ultra-short": "fast",
      fast: "mid",
      mid: "prudent",
      prudent: "none",
    };
    const demote = demotionChain[variant];
    reasons.push(
      `win rate 20 trades ${perf.winRate20.toFixed(1)} % < 40 % → rétrogradation ${variant} → ${demote}`,
    );
    return { variant: demote, reasons };
  }
  return { variant, reasons };
}

/**
 * Sélection de la configuration Swift Custom :
 * régime → cadence, puis override de performance.
 */
export function selectConfiguration(
  state: MarketState,
  perf?: StrategyPerf,
): ConfigSelection {
  const regime = detectRegime(state);
  const reasons: string[] = [];

  // ---- Garde-fous durs : ne rien trader ----
  if (regime === "volatile") {
    reasons.push(
      `volatilité ${state.atrPct.toFixed(2)} % ≥ 6 % (ATR) — pas de trade (stops fragiles, slippage élevé)`,
    );
    return { variant: "none", params: null, regime, reasons };
  }
  if (regime === "quiet") {
    reasons.push(`volatilité ${state.atrPct.toFixed(2)} % < 0.4 % — amplitude insuffisante`);
    return { variant: "none", params: null, regime, reasons };
  }
  if (regime === "ranging") {
    reasons.push(
      `ADX ${state.adx.toFixed(1)} < 25 + gap ${state.gap.toFixed(2)}×ATR — marché en range, entrées interdites`,
    );
    return { variant: "none", params: null, regime, reasons };
  }

  // ---- Régime de tendance → cadence selon force + breakout ----
  let variant: SwiftVariant = "mid";
  if (state.breakout && state.volumeRatio >= 1.2) {
    variant = "fast";
    reasons.push(
      `breakout ${state.trend} + volume x${state.volumeRatio.toFixed(1)} → cadence rapide (impulsion)`,
    );
  } else if (Math.abs(state.momentum) >= 1.0 && state.adx >= 30) {
    variant = "fast";
    reasons.push(
      `momentum ${state.momentum.toFixed(2)}×ATR + ADX ${state.adx.toFixed(1)} → tendance forte, cadence rapide`,
    );
  } else if (Math.abs(state.momentum) >= 0.5 || state.adx >= 22) {
    variant = "mid";
    reasons.push(
      `momentum ${state.momentum.toFixed(2)}×ATR / ADX ${state.adx.toFixed(1)} → tendance modérée, cadence intermédiaire`,
    );
  } else {
    variant = "prudent";
    reasons.push(
      `tendance naissante (ADX ${state.adx.toFixed(1)}) → cadence prudente (filtrage maximal)`,
    );
  }

  // ---- Override performance ----
  const override = applyPerformanceOverride(variant, perf);
  if (override.reasons.length) reasons.push(...override.reasons);
  if (override.variant === "none") {
    return { variant: "none", params: null, regime, reasons };
  }

  return {
    variant: override.variant,
    params: SWIFT_PRESETS[override.variant],
    regime,
    reasons,
  };
}
