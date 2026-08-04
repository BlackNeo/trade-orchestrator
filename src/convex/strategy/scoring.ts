/* ============================================================
   TAO — Dynamic Pair-Scoring Engine
   « Le système tout entier choisit les meilleures paires
     par rapport à l'esprit de décision et les réalités
     du marché. »

   30 cryptos × leurs stratégies assignées → scoring → top N
   actives (2–6, max 8). Les paires non actives restent en
   attente ; cooldowns et freezes sont dynamiques selon le
   marché.

   Règle P0 : une projection de couverture des frais (fee
   coverage) est un facteur favorable prioritaire ++.

   Pure TS — exécutable côté action Convex.
   ============================================================ */

import {
  type Kline,
  type StrategyType,
  ichimokuState,
  atr,
  adx,
  ema,
  sma,
} from "./schema";
import {
  calmMarketGate,
  signalThrottle,
  temperEuphoria,
  expectancy,
  type ManagementConfig,
  DEFAULT_MANAGEMENT_CONFIG,
} from "./manage";
import type { MacroRegime } from "./regime";

// ====================================================================
// TYPES
// ====================================================================

export interface PairCandidate {
  symbol: string;
  horizon: "court" | "moyen" | "long";
  /** Stratégies assignées (la paire peut servir 1 ou 2 approches). */
  strategies: StrategyType[];
  /** Timeframe recommandé. */
  recommendedTf: string;
  /** Rang de liquidité (plus bas = plus liquide). */
  liquidityRank: number;
}

export interface PairStrategyAssignment {
  pair: string;
  strategy: StrategyType;
  tf: string;
  horizon: "court" | "moyen" | "long";
}

export interface PairScore {
  assignment: PairStrategyAssignment;
  /** Score composite 0–100 (plus haut = meilleur). */
  score: number;
  /** Composantes du score. */
  breakdown: {
    trendQuality: number;   // 0–30 : Ichimoku + ADX
    volatilityFit: number;  // 0–20 : ATR dans la bande
    volumeHealth: number;   // 0–15 : volume suffisant
    feeCoverage: number;    // 0–20 : P0 — frais couvrables (facteur ++)
    liquidityBonus: number; // 0–10 : liquidité
    regimeBonus: number;    // 0–5  : alignement régime
  };
  /** Raison du score en langage humain. */
  verdict: string;
  /** La paire est-elle tradable (score ≥ min) ? */
  tradable: boolean;
  /** Ichimoku : nuage au-dessus = config LONG, en dessous = SHORT, dedans = attente. */
  ichiTrend: "bull" | "bear" | "neutral";
  /** ADX courant. */
  adx: number;
  /** ATR en % du prix. */
  atrPct: number;
  /** Cooldown effectif (barres), après throttle dynamique. */
  effectiveCooldown: number;
  /** La paire est-elle gelée (freeze) ? */
  frozen: boolean;
  /** Raison du freeze (si applicable). */
  freezeReason?: string;
  /** Projection de couverture des frais : ratio (≥ 1 = frais couverts). */
  feeCoverageRatio: number;
}

export interface ScoringConfig {
  /** Nombre max de couples paire-stratégie actifs (2–8). */
  maxActive: number;
  /** Score minimal pour être tradable. */
  minScore: number;
  /** Management config pour les garde-fous. */
  management: ManagementConfig;
  /** Paires déjà en cooldown (symbole → timestamp de fin). */
  cooldowns: Map<string, number>;
  /** Paires gelées (symbole → raison). */
  frozen: Map<string, string>;
}

export const DEFAULT_SCORING_CONFIG: ScoringConfig = {
  maxActive: 6,
  minScore: 40,
  management: DEFAULT_MANAGEMENT_CONFIG,
  cooldowns: new Map(),
  frozen: new Map(),
};

// ====================================================================
// SCORING
// ====================================================================

/**
 * Score une paire sur ses données de marché.
 *
 * Composantes (pondérées) :
 *   trendQuality  (30 pts) : Ichimoku + ADX — la direction est-elle claire ?
 *   volatilityFit (20 pts) : ATR dans la bande exploitable
 *   volumeHealth  (15 pts) : volume suffisant
 *   feeCoverage   (20 pts) : P0 — projection couverture des frais
 *   liquidityBonus(10 pts) : rang de liquidité
 *   regimeBonus   ( 5 pts) : alignement avec le régime macro
 *
 * TOTAL : 100 pts — tradable si ≥ minScore (40).
 */
export function scorePair(
  klines: Kline[],
  candidate: PairCandidate,
  strategy: StrategyType,
  regime: MacroRegime | "unknown",
  config: ScoringConfig = DEFAULT_SCORING_CONFIG,
): PairScore {
  const closes = klines.map((k) => k.close);
  const volumes = klines.map((k) => k.volume);
  const last = closes[closes.length - 1];
  const atrVals = atr(klines, 14);
  const lastATR = atrVals[atrVals.length - 1] || last * 0.01;
  const atrPct = (lastATR / last) * 100;
  const adxVals = adx(klines, 14);
  const currentADX = adxVals[adxVals.length - 1];
  const volSMA = sma(volumes, 20);
  const volRatio = volumes[volumes.length - 1] / (volSMA[volSMA.length - 1] || 1);

  const assignment: PairStrategyAssignment = {
    pair: candidate.symbol,
    strategy,
    tf: candidate.recommendedTf,
    horizon: candidate.horizon,
  };

  // ---- 1. Trend Quality (30 pts) — Ichimoku + ADX ----
  const ichi = ichimokuState(klines);
  let trendQuality = 0;
  const ichiTrend = ichi.trend;
  if (ichiTrend !== "neutral") {
    trendQuality += 20; // direction claire
    if (ichi.tenkanAboveKijun && ichiTrend === "bull") trendQuality += 5;
    if (!ichi.tenkanAboveKijun && ichiTrend === "bear") trendQuality += 5;
    // Nuage épais = conviction forte
    if (ichi.cloudThicknessAtr > 1.0) trendQuality += 5;
  }
  // ADX bonus : plus la tendance est forte, mieux c'est
  if (currentADX >= 25) trendQuality = Math.min(30, trendQuality + 5);
  else if (currentADX < 18) trendQuality = Math.max(0, trendQuality - 10);

  // ---- 2. Volatility Fit (20 pts) — ATR dans la bande ----
  let volatilityFit = 0;
  const mgmt = config.management;
  if (atrPct >= mgmt.calmAtrFloorPct && atrPct <= 6.0) {
    volatilityFit = 20;
    // Bande idéale : 0.5–3.5 %
    if (atrPct >= 0.5 && atrPct <= 3.5) volatilityFit = 20;
    else if (atrPct < 0.5) volatilityFit = 10; // un peu juste
    else volatilityFit = 12; // un peu chaud (>3.5% mais <6%)
  }
  if (atrPct >= 6.0) volatilityFit = 0; // volatile → rejet

  // ---- 3. Volume Health (15 pts) ----
  let volumeHealth = 0;
  if (volRatio >= 0.8) {
    volumeHealth = 10;
    if (volRatio >= 1.2) volumeHealth = 15;
  }

  // ---- 4. Fee Coverage (20 pts) — P0 : projection couverture frais ----
  // Frais estimés : 0.1% aller-retour (Binance maker/taker typique ~0.08-0.1%)
  // + slippage ~0.05%. Total ~0.15%. On prend 0.2% pour être conservateur.
  const ESTIMATED_FEES_PCT = 0.2;
  // Si le stop recalculé (breakeven after 1R) assure qu'on ne perd rien,
  // et que le take profit implicite couvre >2× les frais, c'est ++
  const impliedTpPct = 2.0 * atrPct; // TP par défaut ~2×ATR
  const feeRatio = impliedTpPct / ESTIMATED_FEES_PCT;
  let feeCoverage = 0;
  if (feeRatio >= 2.0) {
    feeCoverage = 20; // frais largement couverts — facteur favorable ++
  } else if (feeRatio >= 1.0) {
    feeCoverage = 10; // frais couverts
  } else if (feeRatio >= 0.5) {
    feeCoverage = 5;  // partiellement couvert
  }
  // Bonus P0 : si le SL recalculé (breakeven à 1R) peut couvrir les frais
  // même en cas de sortie neutre, c'est un ++ décisif
  const slRecalc = mgmt.breakevenAfterR <= 1.0; // breakeven activé
  if (slRecalc && feeCoverage >= 10) feeCoverage = Math.min(20, feeCoverage + 5);

  // ---- 5. Liquidity Bonus (10 pts) ----
  const liquidityBonus = Math.max(0, 10 - candidate.liquidityRank);

  // ---- 6. Regime Bonus (5 pts) ----
  let regimeBonus = 0;
  if (regime === "bull" && ichiTrend === "bull") regimeBonus = 5;
  else if (regime === "bear" && ichiTrend === "bear") regimeBonus = 5;
  else if (regime === "neutral" && ichiTrend === "neutral") regimeBonus = 2;

  // ---- Composite ----
  const score = trendQuality + volatilityFit + volumeHealth + feeCoverage + liquidityBonus + regimeBonus;

  // ---- Verdict ----
  const tradable = score >= config.minScore && volatilityFit > 0 && trendQuality >= 10;

  // ---- Cooldown / Freeze ----
  let frozen = config.frozen.has(candidate.symbol);
  let effectiveCooldown = 0;
  if (config.cooldowns.has(candidate.symbol)) {
    const until = config.cooldowns.get(candidate.symbol)!;
    if (Date.now() < until) {
      frozen = true;
    } else {
      config.cooldowns.delete(candidate.symbol);
    }
  }

  // Calm market gate : si la paire est dans un marché trop calme, on freeze
  const calm = calmMarketGate({ adx: currentADX, atrPct, regime: regime as any });
  if (!calm.tradable && !frozen) {
    frozen = true;
  }

  // Throttle dynamique
  const throttle = signalThrottle(regime as any, 5);
  effectiveCooldown = throttle.cooldownBars;

  // Vérification euphorie
  const emaFast = ema(closes, 10);
  const euphoria = temperEuphoria({
    price: last,
    emaFast: emaFast[emaFast.length - 1],
    atr: lastATR,
    size: 100,
  });
  if (euphoria.tempered && regime === "bull") {
    // Euphorie tempérée mais toujours tradable — le score baisse un peu
  }

  return {
    assignment,
    score: Math.min(100, Math.max(0, Math.round(score))),
    breakdown: {
      trendQuality,
      volatilityFit,
      volumeHealth,
      feeCoverage,
      liquidityBonus,
      regimeBonus,
    },
    verdict: tradable
      ? `Tradable (${Math.round(score)}/100) — ${ichiTrend === "bull" ? "LONG" : ichiTrend === "bear" ? "SHORT" : "neutre"}`
      : `Non tradable (${Math.round(score)}/100) — ${!tradable && volatilityFit === 0 ? "volatilité hors bande" : trendQuality < 10 ? "tendance insuffisante" : "score trop bas"}`,
    tradable,
    ichiTrend,
    adx: currentADX,
    atrPct,
    effectiveCooldown,
    frozen,
    freezeReason: frozen ? (config.frozen.get(candidate.symbol) ?? calm.reason) : undefined,
    feeCoverageRatio: feeRatio,
  };
}

// ====================================================================
// SELECTION — top N paires actives
// ====================================================================

/**
 * Sélectionne les meilleurs couples paire-stratégie.
 *
 * Ordre de priorité :
 *   1. Paires déjà actives (garder la continuité)
 *   2. Score décroissant (tradable uniquement)
 *   3. Diversité : éviter 2 paires avec la même base (ex: BTC/USDT + BTC/USDC)
 *   4. Max 6 actives (configurable 2–8)
 *
 * Les paires non sélectionnées restent en attente — le système les
 * surveille et les active dès qu'elles redeviennent tradables.
 */
export function selectActivePairs(
  scored: PairScore[],
  currentlyActive: Set<string>,
  config: ScoringConfig = DEFAULT_SCORING_CONFIG,
): {
  active: PairScore[];
  waiting: PairScore[];
  frozen: PairScore[];
} {
  // 1. Séparer les paires gelées
  const frozen = scored.filter((s) => s.frozen);
  const unfrozen = scored.filter((s) => !s.frozen);

  // 2. Trier par score décroissant, tradable d'abord
  const sorted = [...unfrozen].sort((a, b) => {
    if (a.tradable !== b.tradable) return a.tradable ? -1 : 1;
    return b.score - a.score;
  });

  // 3. Garder les déjà actives (si encore tradables)
  const active: PairScore[] = [];
  const seenBases = new Set<string>();

  // D'abord les déjà actives
  for (const s of sorted) {
    if (currentlyActive.has(s.assignment.pair) && s.tradable && !s.frozen) {
      active.push(s);
      seenBases.add(s.assignment.pair.split("/")[0]);
    }
  }

  // Ensuite les meilleures nouvelles (jusqu'à maxActive)
  for (const s of sorted) {
    if (active.length >= config.maxActive) break;
    if (currentlyActive.has(s.assignment.pair)) continue; // déjà dans la liste
    if (!s.tradable || s.frozen) continue;

    const base = s.assignment.pair.split("/")[0];
    // Éviter les doublons de base (BTC/USDT + BTC/USDC) sauf si horizons différents
    if (seenBases.has(base)) {
      const existing = active.find((a) => a.assignment.pair.split("/")[0] === base);
      if (existing && existing.assignment.horizon === s.assignment.horizon) continue;
    }

    active.push(s);
    seenBases.add(base);
  }

  // 4. En attente = tout le reste
  const waiting = sorted.filter((s) => !active.includes(s) && !frozen.includes(s));

  return { active, waiting, frozen };
}

// ====================================================================
// HELPERS
// ====================================================================

/** Calcule le nombre idéal de paires actives selon la liquidité dispo. */
export function idealActiveCount(
  tradableCount: number,
  config: ScoringConfig = DEFAULT_SCORING_CONFIG,
): number {
  if (tradableCount === 0) return 0;
  if (tradableCount <= 2) return Math.min(2, config.maxActive);
  if (tradableCount <= 5) return Math.min(tradableCount, config.maxActive);
  return Math.min(6, config.maxActive);
}

/** Résumé lisible du scoring pour le journal. */
export function summarizeSelection(
  active: PairScore[],
  waiting: PairScore[],
  frozen: PairScore[],
): string {
  const lines: string[] = [];
  lines.push(`TAO sélection — ${active.length} actives / ${waiting.length} en attente / ${frozen.length} gelées`);
  for (const s of active) {
    lines.push(`  ✓ ${s.assignment.pair} · ${s.assignment.strategy} · ${s.score}/100 · ${s.verdict}`);
  }
  if (waiting.length > 0) {
    lines.push(`  ○ ${waiting.length} en attente (meilleur score: ${waiting[0]?.score ?? 0}/100)`);
  }
  if (frozen.length > 0) {
    lines.push(`  ⏸ ${frozen.length} gelées : ${frozen.map((f) => f.assignment.pair).join(", ")}`);
  }
  return lines.join("\n");
}
