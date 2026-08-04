/* ============================================================
   STRATOS — Constants Engine
   Attribue automatiquement les constantes de trading à chaque
   couple stratégie + paire selon une hiérarchie d'override :

   global defaults > provider > paire > stratégie > couple > régime

   Les constantes sont bornées. La mise à jour est traçable.
   ============================================================ */

import type { Provider, TradeHorizon, MvpPair } from "../../lib/trading-data";
import { MVP_PAIRS } from "../../lib/trading-data";
import { type Kline, atr, ema, adx } from "./schema";

// ---- Types ----

export type StrategyFamily = "momentum-breakout" | "trend-following" | "ema-atr";

/** Toutes les constantes configurables par couple stratégie+paire. */
export interface PairConstants {
  // EMA
  emaFast: number;
  emaSlow: number;
  // ATR
  atrPeriod: number;
  atrStopMult: number;
  atrTrailMult: number;
  // Breakout
  breakoutLookback: number;
  // Momentum
  momentumThreshold: number;
  // Cooldown
  cooldownBars: number;
  // Volume
  minVolumeMult: number; // 0 = désactivé
  // Confidence
  minConfidence: number; // 0-1
  // Risk
  maxRiskPerTradePct: number;
  maxDailyLossPct: number;
  maxSimultaneousExposurePct: number;
}

/** Identifiant composite d'un couple. */
export interface PairStrategyKey {
  pair: string;
  strategy: StrategyFamily;
  horizon: TradeHorizon;
  provider: Provider;
}

/** Résultat de la résolution avec source de chaque constante. */
export interface ResolvedConstants extends PairConstants {
  key: PairStrategyKey;
  /** Pour chaque champ, d'où vient la valeur (default / provider / pair / strategy / regime / manual). */
  sources: Partial<Record<keyof PairConstants, string>>;
  /** Régime de marché au moment de la résolution. */
  regime: "bull" | "bear" | "neutral" | "unknown";
}

// ---- Values par défaut globales ----

const GLOBAL_DEFAULTS: PairConstants = {
  emaFast: 9,
  emaSlow: 21,
  atrPeriod: 14,
  atrStopMult: 2.0,
  atrTrailMult: 1.5,
  breakoutLookback: 20,
  momentumThreshold: 0.8,
  cooldownBars: 5,
  minVolumeMult: 1.0,
  minConfidence: 0.4,
  maxRiskPerTradePct: 1.0,
  maxDailyLossPct: 3.0,
  maxSimultaneousExposurePct: 25,
};

// ---- Overrides par stratégie ----

const STRATEGY_OVERRIDES: Partial<Record<StrategyFamily, Partial<PairConstants>>> = {
  "momentum-breakout": {
    emaFast: 7,
    emaSlow: 18,
    cooldownBars: 3,
    minConfidence: 0.45,
    maxRiskPerTradePct: 0.5,
    maxDailyLossPct: 2.5,
  },
  "trend-following": {
    emaFast: 50,
    emaSlow: 200,
    atrStopMult: 3.0,
    atrTrailMult: 2.5,
    cooldownBars: 8,
    minConfidence: 0.55,
    maxRiskPerTradePct: 1.0,
    maxDailyLossPct: 3.5,
  },    "ema-atr": {
      emaFast: 12,
      emaSlow: 26,
      atrStopMult: 1.8,
      atrTrailMult: 1.2,
      cooldownBars: 5,
      minConfidence: 0.5,
      maxRiskPerTradePct: 0.75,
      maxDailyLossPct: 3.0,
    },
  };

// ---- Overrides par horizon ----

const HORIZON_OVERRIDES: Partial<Record<TradeHorizon, Partial<PairConstants>>> = {
  court: {
    cooldownBars: 2,
    minConfidence: 0.35,
    momentumThreshold: 0.5,
    breakoutLookback: 12,
    maxRiskPerTradePct: 0.5,
    maxDailyLossPct: 2.0,
    maxSimultaneousExposurePct: 15,
  },
  moyen: {
    cooldownBars: 5,
    minConfidence: 0.45,
    momentumThreshold: 0.7,
    breakoutLookback: 20,
    maxRiskPerTradePct: 0.75,
    maxDailyLossPct: 3.0,
    maxSimultaneousExposurePct: 20,
  },
  long: {
    cooldownBars: 10,
    minConfidence: 0.6,
    momentumThreshold: 1.0,
    breakoutLookback: 30,
    maxRiskPerTradePct: 1.0,
    maxDailyLossPct: 4.0,
    maxSimultaneousExposurePct: 30,
  },
};

// ---- Overrides par devise (USDC = plus conservateur) ----

const QUOTE_OVERRIDES: Partial<Record<string, Partial<PairConstants>>> = {
  USDC: {
    maxRiskPerTradePct: 0.75,
    maxDailyLossPct: 2.5,
    maxSimultaneousExposurePct: 20,
    minConfidence: 0.55,
  },
};

// ---- Bornes strictes (clamp de sécurité) ----

const BOUNDS: Record<keyof PairConstants, { min: number; max: number }> = {
  emaFast: { min: 2, max: 60 },
  emaSlow: { min: 10, max: 300 },
  atrPeriod: { min: 5, max: 50 },
  atrStopMult: { min: 0.5, max: 10 },
  atrTrailMult: { min: 0.3, max: 8 },
  breakoutLookback: { min: 5, max: 100 },
  momentumThreshold: { min: 0.2, max: 5 },
  cooldownBars: { min: 1, max: 50 },
  minVolumeMult: { min: 0, max: 5 },
  minConfidence: { min: 0.1, max: 0.9 },
  maxRiskPerTradePct: { min: 0.1, max: 5 },
  maxDailyLossPct: { min: 1, max: 10 },
  maxSimultaneousExposurePct: { min: 5, max: 50 },
};

// ---- Helpers ----

function clampC<K extends keyof PairConstants>(key: K, v: number): number {
  const b = BOUNDS[key];
  return Math.min(b.max, Math.max(b.min, v));
}

function merge(base: PairConstants, ...overrides: Partial<PairConstants>[]): PairConstants {
  const result: Record<string, number> = { ...base };
  for (const o of overrides) {
    for (const k of Object.keys(o) as (keyof PairConstants)[]) {
      const v = o[k];
      if (v !== undefined) result[k] = v;
    }
  }
  return result as unknown as PairConstants;
}

/** Déduit la famille de stratégie à partir d'un type canonique. */
export function toStrategyFamily(type: string): StrategyFamily {
  if (type === "momentum" || type === "breakout") return "momentum-breakout";
  if (type === "trend-following") return "trend-following";
  if (type === "ema-atr" || type === "swift-custom" || type === "swift-custom-enhanced") return "ema-atr";
  return "ema-atr";
}

/** Résout les constantes pour un couple stratégie+paire donné. */
export function resolveConstants(
  pair: string,
  strategy: StrategyFamily,
  horizon: TradeHorizon,
  provider: Provider,
  regime: "bull" | "bear" | "neutral" | "unknown" = "unknown",
  manualOverrides?: Partial<PairConstants>,
): ResolvedConstants {
  const sources: Record<string, string> = {};
  const mvp = MVP_PAIRS.find((p) => p.symbol === pair);
  const quote = mvp?.quote ?? "USDT";

  // Étape 1 : defaults globaux
  let values = { ...GLOBAL_DEFAULTS };
  for (const k of Object.keys(GLOBAL_DEFAULTS) as (keyof PairConstants)[]) {
    sources[k] = "global";
  }

  // Étape 2 : provider (identiques pour Binance/OKX pour l'instant)
  // Réservé pour futures différences (ex: Binance 0.1% fees vs OKX 0.08%)

  // Étape 3 : devise (USDC plus conservateur)
  if (QUOTE_OVERRIDES[quote]) {
    values = merge(values, QUOTE_OVERRIDES[quote]!);
    for (const k of Object.keys(QUOTE_OVERRIDES[quote]!) as (keyof PairConstants)[]) {
      sources[k] = `quote:${quote}`;
    }
  }

  // Étape 4 : horizon
  if (HORIZON_OVERRIDES[horizon]) {
    values = merge(values, HORIZON_OVERRIDES[horizon]!);
    for (const k of Object.keys(HORIZON_OVERRIDES[horizon]!) as (keyof PairConstants)[]) {
      sources[k] = `horizon:${horizon}`;
    }
  }

  // Étape 5 : stratégie
  if (STRATEGY_OVERRIDES[strategy]) {
    values = merge(values, STRATEGY_OVERRIDES[strategy]!);
    for (const k of Object.keys(STRATEGY_OVERRIDES[strategy]!) as (keyof PairConstants)[]) {
      sources[k] = `strategy:${strategy}`;
    }
  }

  // Étape 6 : régime de marché
  if (regime !== "unknown") {
    const regimeOverrides = getRegimeOverrides(regime);
    values = merge(values, regimeOverrides);
    for (const k of Object.keys(regimeOverrides) as (keyof PairConstants)[]) {
      sources[k] = `regime:${regime}`;
    }
  }

  // Étape 7 : overrides manuels (utilisateur / maintenance job)
  if (manualOverrides) {
    values = merge(values, manualOverrides);
    for (const k of Object.keys(manualOverrides) as (keyof PairConstants)[]) {
      if (manualOverrides[k] !== undefined) sources[k] = "manual";
    }
  }

  // Clamp final
  const clamped: Record<string, number> = { ...GLOBAL_DEFAULTS };
  const valRec = values as unknown as Record<string, number>;
  for (const k of Object.keys(values) as (keyof PairConstants)[]) {
    clamped[k] = clampC(k, valRec[k] ?? GLOBAL_DEFAULTS[k]);
  }

  const result: ResolvedConstants = {
    ...(clamped as unknown as PairConstants),
    key: { pair, strategy, horizon, provider },
    sources: sources as Partial<Record<keyof PairConstants, string>>,
    regime,
  };
  return result;
}

/** Ajustements des constantes selon le régime de marché. */
export function getRegimeOverrides(regime: "bull" | "bear" | "neutral"): Partial<PairConstants> {
  switch (regime) {
    case "bull":
      return {
        // Plus agressif : stops plus serrés, take-profit plus large
        atrStopMult: 1.5,
        atrTrailMult: 1.2,
        minConfidence: 0.3, // confiance plus basse acceptée
        maxRiskPerTradePct: 1.0,
        maxDailyLossPct: 3.5,
        maxSimultaneousExposurePct: 30,
        cooldownBars: 3,
      };
    case "bear":
      return {
        // Défensif : stops larges, confiance élevée requise
        atrStopMult: 2.5,
        atrTrailMult: 2.0,
        minConfidence: 0.6,
        maxRiskPerTradePct: 0.5,
        maxDailyLossPct: 2.0,
        maxSimultaneousExposurePct: 15,
        cooldownBars: 8,
      };
    case "neutral":
      return {
        // Équilibré
        atrStopMult: 2.0,
        atrTrailMult: 1.5,
        minConfidence: 0.45,
        maxRiskPerTradePct: 0.75,
        maxDailyLossPct: 3.0,
        maxSimultaneousExposurePct: 20,
        cooldownBars: 5,
      };
  }
}

/**
 * Calcule les constantes effectives pour un Kline donné.
 * Utile côté backtest ou paper trading pour simuler avec les
 * constantes qui auraient été actives à ce moment-là.
 */
export function computeEffectiveConstants(
  klines: Kline[],
  pair: string,
  strategy: StrategyFamily,
  horizon: TradeHorizon,
  provider: Provider,
  currentRegime?: "bull" | "bear" | "neutral" | "unknown",
): ResolvedConstants {
  let regime = currentRegime ?? "unknown";

  // Si pas de régime fourni, on le détecte rapidement
  if (!currentRegime && klines.length >= 50) {
    regime = detectQuickRegime(klines);
  }

  return resolveConstants(pair, strategy, horizon, provider, regime);
}

/** Détection rapide du régime (version allégée pour le moteur de constantes). */
function detectQuickRegime(klines: Kline[]): "bull" | "bear" | "neutral" {
  const closes = klines.map((k) => k.close);
  const ema10 = ema(closes, 10);
  const ema30 = ema(closes, 30);
  const atrVals = atr(klines, 14);
  const adxVals = adx(klines, 14);

  const last = closes[closes.length - 1];
  const lastATR = atrVals[atrVals.length - 1] || last * 0.01;
  const lastADX = adxVals[adxVals.length - 1];
  const currFast = ema10[ema10.length - 1];
  const currSlow = ema30[ema30.length - 1];
  const gap = (currFast - currSlow) / lastATR;

  // Tendance forte up = bull
  if (gap > 0.5 && lastADX > 22) return "bull";
  // Tendance forte down = bear
  if (gap < -0.5 && lastADX > 22) return "bear";
  // Sinon = neutre
  return "neutral";
}
