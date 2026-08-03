/* ============================================================
   STRATOS — Market Regime Detector (Bull / Bear / Neutral)
   Signaux robustes : EMA slope, EMA spread, ATR, momentum,
   volume, breakout success rate, drawdown récent.

   Sortie : régime principal + score de confiance + signaux
   de transition + indicateur de stabilité.
   ============================================================ */

import { type Kline, ema, atr, adx, sma } from "./schema";

// ---- Types ----

export type MacroRegime = "bull" | "bear" | "neutral" | "transition";

export interface RegimeSignal {
  name: string;
  value: number;
  direction: "bullish" | "bearish" | "neutral";
  weight: number; // 0-1, contribution au score final
}

export interface RegimeResult {
  regime: MacroRegime;
  confidence: number; // 0-1
  score: number; // -1 (bear) → +1 (bull)
  signals: RegimeSignal[];
  transitionWarning: boolean;
  stability: number; // 0-1, depuis combien de barres le régime est stable
  atrPct: number;
  adx: number;
  recommendation: string; // texte actionnable pour l'utilisateur
  timestamp: number;
}

// ---- Constantes ----

const MIN_KLINES = 50;

// ---- Signaux individuels ----

function emaSlopeSignal(klines: Kline[]): RegimeSignal {
  const closes = klines.map((k) => k.close);
  const vals = ema(closes, 20);
  const recent = vals.slice(-10);
  const slope = recent.length >= 2
    ? (recent[recent.length - 1] - recent[0]) / recent[0]
    : 0;

  return {
    name: "EMA(20) slope",
    value: slope * 100,
    direction: slope > 0.003 ? "bullish" : slope < -0.003 ? "bearish" : "neutral",
    weight: 0.25,
  };
}

function emaSpreadSignal(klines: Kline[]): RegimeSignal {
  const closes = klines.map((k) => k.close);
  const fast = ema(closes, 10);
  const slow = ema(closes, 30);
  const lastFast = fast[fast.length - 1];
  const lastSlow = slow[slow.length - 1];
  const atrVals = atr(klines, 14);
  const lastATR = atrVals[atrVals.length - 1] || closes[closes.length - 1] * 0.01;
  const spread = (lastFast - lastSlow) / lastATR;

  return {
    name: "EMA(10) vs EMA(30)",
    value: spread,
    direction: spread > 0.5 ? "bullish" : spread < -0.5 ? "bearish" : "neutral",
    weight: 0.25,
  };
}

function momentumSignal(klines: Kline[]): RegimeSignal {
  const closes = klines.map((k) => k.close);
  const ema10 = ema(closes, 10);
  const atrVals = atr(klines, 14);
  const last = closes[closes.length - 1];
  const lastATR = atrVals[atrVals.length - 1] || last * 0.01;
  const mom = (last - ema10[ema10.length - 1]) / lastATR;

  return {
    name: "Momentum (prix vs EMA10)",
    value: mom,
    direction: mom > 0.7 ? "bullish" : mom < -0.7 ? "bearish" : "neutral",
    weight: 0.15,
  };
}

function adxSignal(klines: Kline[]): RegimeSignal {
  const adxVals = adx(klines, 14);
  const adxNow = adxVals[adxVals.length - 1];

  return {
    name: "ADX(14)",
    value: adxNow,
    direction: adxNow > 25 ? "bullish" : adxNow < 20 ? "bearish" : "neutral",
    weight: 0.15,
  };
}

function volumeSignal(klines: Kline[]): RegimeSignal {
  const volumes = klines.map((k) => k.volume);
  const volSMA = sma(volumes, 20);
  const lastVol = volumes[volumes.length - 1];
  const avgVol = volSMA[volSMA.length - 1] || 1;
  const ratio = lastVol / avgVol;

  // Volume élevé dans un marché haussier = confirmation bull
  // Volume élevé seul = neutre mais actif
  return {
    name: "Volume ratio (vs SMA20)",
    value: ratio,
    direction: ratio > 1.3 ? "bullish" : ratio < 0.7 ? "bearish" : "neutral",
    weight: 0.10,
  };
}

function breakoutSignal(klines: Kline[]): RegimeSignal {
  const lookback = 30;
  const recent = klines.slice(-lookback - 1);
  const rangeHigh = Math.max(...recent.map((k) => k.high));
  const rangeLow = Math.min(...recent.map((k) => k.low));
  const last = klines[klines.length - 1].close;
  const pos = (last - rangeLow) / (rangeHigh - rangeLow || 1);

  // Position dans le range : proche du haut = bullish, proche du bas = bearish
  return {
    name: "Position dans range 30",
    value: pos,
    direction: pos > 0.8 ? "bullish" : pos < 0.2 ? "bearish" : "neutral",
    weight: 0.10,
  };
}

// ---- Calcul du score composite ----

function computeScore(signals: RegimeSignal[]): number {
  let score = 0;
  let totalWeight = 0;
  for (const s of signals) {
    const contrib =
      s.direction === "bullish" ? 1 :
      s.direction === "bearish" ? -1 : 0;
    score += contrib * s.weight;
    totalWeight += s.weight;
  }
  return totalWeight > 0 ? score / totalWeight : 0;
}

function computeConfidence(signals: RegimeSignal[], score: number): number {
  // La confiance est élevée quand les signaux sont alignés
  let agreement = 0;
  const expectedDir = score > 0.25 ? "bullish" : score < -0.25 ? "bearish" : "neutral";
  for (const s of signals) {
    if (s.direction === expectedDir) agreement += s.weight;
  }
  return Math.min(1, agreement * 1.2); // max 1
}

function computeStability(
  signals: RegimeSignal[],
  prevScore: number | null,
  consecutiveBars: number,
): number {
  // Stabilité = constance du score + nombre de barres consécutives
  if (prevScore === null) return 0.3;
  const scoreStability = 1 - Math.abs(computeScore(signals) - prevScore);
  const barStability = Math.min(1, consecutiveBars / 20);
  return 0.6 * scoreStability + 0.4 * barStability;
}

// ---- Détecteur principal ----

export interface RegimeHistory {
  lastScore: number | null;
  lastRegime: MacroRegime | null;
  consecutiveBars: number;
}

let globalHistory: RegimeHistory = {
  lastScore: null,
  lastRegime: null,
  consecutiveBars: 0,
};

/** Réinitialise l'historique (utile en test ou changement de paire). */
export function resetRegimeHistory(): void {
  globalHistory = { lastScore: null, lastRegime: null, consecutiveBars: 0 };
}

/**
 * Détecte le régime de marché Bull / Bear / Neutre.
 * Retourne un résultat complet avec score, confiance, signaux,
 * avertissement de transition et stabilité.
 */
export function detectRegime(klines: Kline[], prevHistory?: RegimeHistory): RegimeResult {
  const hist = prevHistory ?? globalHistory;

  if (klines.length < MIN_KLINES) {
    return {
      regime: "neutral",
      confidence: 0.1,
      score: 0,
      signals: [],
      transitionWarning: false,
      stability: 0,
      atrPct: 0,
      adx: 0,
      recommendation: "Données insuffisantes — minimum 50 bougies requises.",
      timestamp: Date.now(),
    };
  }

  // Calcul des signaux
  const signals: RegimeSignal[] = [
    emaSlopeSignal(klines),
    emaSpreadSignal(klines),
    momentumSignal(klines),
    adxSignal(klines),
    volumeSignal(klines),
    breakoutSignal(klines),
  ];

  const score = computeScore(signals);
  const confidence = computeConfidence(signals, score);

  // Classification
  let regime: MacroRegime;
  if (score > 0.3) regime = "bull";
  else if (score < -0.3) regime = "bear";
  else regime = "neutral";

  // Détection de transition
  let transitionWarning = false;
  if (hist.lastRegime && hist.lastRegime !== regime) {
    // Changement de régime → avertissement
    transitionWarning = true;
    hist.consecutiveBars = 1;
  } else if (hist.lastRegime === regime) {
    hist.consecutiveBars++;
  }

  const stability = computeStability(signals, hist.lastScore, hist.consecutiveBars);
  const atrVals = atr(klines, 14);
  const adxVals = adx(klines, 14);
  const last = klines[klines.length - 1].close;
  const lastATR = atrVals[atrVals.length - 1] || last * 0.01;
  const atrPct = (lastATR / last) * 100;
  const adxNow = adxVals[adxVals.length - 1];

  // Mise à jour de l'historique global
  globalHistory = {
    lastScore: score,
    lastRegime: regime,
    consecutiveBars: hist.consecutiveBars,
  };

  // Recommandation utilisateur
  const recommendation = buildRecommendation(regime, confidence, atrPct, adxNow, transitionWarning);

  return {
    regime,
    confidence,
    score,
    signals,
    transitionWarning,
    stability,
    atrPct,
    adx: adxNow,
    recommendation,
    timestamp: Date.now(),
  };
}

function buildRecommendation(
  regime: MacroRegime,
  confidence: number,
  atrPct: number,
  adx: number,
  transition: boolean,
): string {
  const confLabel = confidence > 0.7 ? "forte" : confidence > 0.4 ? "modérée" : "faible";

  if (transition) {
    return `⚠ Transition de régime détectée — confiance ${confLabel}. Éviter les nouvelles entrées jusqu'à stabilisation.`;
  }

  switch (regime) {
    case "bull":
      return `Marché haussier (confiance ${confLabel}) — ADX ${adx.toFixed(1)}, ATR ${atrPct.toFixed(2)}%. Privilégier les entrées LONG avec stops ATR serrés (1.5×). Exposition jusqu'à 30%.`;
    case "bear":
      return `Marché baissier (confiance ${confLabel}) — ADX ${adx.toFixed(1)}, ATR ${atrPct.toFixed(2)}%. Positions SHORT uniquement, stops larges (2.5× ATR). Exposition max 15%.`;
    case "neutral":
      return `Marché neutre / range (confiance ${confLabel}) — ADX ${adx.toFixed(1)}, ATR ${atrPct.toFixed(2)}%. Réduire l'exposition, n'entrer que sur signaux forte confiance (> 0.6).`;
    default:
      return "Régime indéterminé — rester en observation.";
  }
}

/**
 * Version simplifiée qui retourne juste le régime (pour le moteur de constantes).
 */
export function detectRegimeSimple(klines: Kline[]): MacroRegime {
  const result = detectRegime(klines);
  return result.regime;
}

/**
 * Convertit un MacroRegime au format utilisé par le moteur de constantes.
 */
export function toConstantsRegime(regime: MacroRegime): "bull" | "bear" | "neutral" {
  if (regime === "transition") return "neutral";
  return regime;
}
