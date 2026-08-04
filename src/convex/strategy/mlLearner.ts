/* ============================================================
   STRATOS — ML Learner (Co-pilot full-control)
   « Le Co-pilot doit pouvoir utiliser toutes les sessions de
     démo et de testnet pour s'améliorer et proposer des
     évolutions ou des paramétrage des réglages ».

   Pure TS — agrège les sessions (sessions d'audit, demo
   trades, testnet orders), calcule les distributions
   d'espérance par famille de stratégie × régime × horizon,
   et propose un patch de paramètres optimisés. Le Master
   applique (mode full-control) ou rejette.

   Pas un modèle ML exotique : statistiquesbayésiennes simples,
   comparables au régime Nelson-Siegel du scoring dynamique.
   ============================================================ */

import type { MacroRegime } from "./regime";
import type { StrategyType } from "./schema";
import type { StrategyParamValue } from "./params";

// ──────────────────────────────────────────────────────────────
// TYPES
// ──────────────────────────────────────────────────────────────

export interface SessionSample {
  /** Identifiant de la session (pour rétro-traçabilité). */
  sessionId: string;
  /** Type de stratégie testé. */
  strategyType: StrategyType;
  /** Paire tradée (ex : BTC/USDT). */
  pair: string;
  /** Horizon temporel du trade. */
  horizon: "court" | "moyen" | "long";
  /** Régime de marché observé. */
  regime: MacroRegime;
  /** Paramètres testés pendant cette session. */
  params: StrategyParamValue[];
  /** Win rate observé (%). */
  winRatePct: number;
  /** Gain moyen par trade (%). */
  avgWinPct: number;
  /** Perte moyenne par trade (%). */
  avgLossPct: number;
  /** PnL total de la session (%). */
  pnlPct: number;
  /** Drawdown maximal observé (négatif). */
  maxDrawdownPct: number;
  /** Durée de la session (secondes). */
  durationSec: number;
  /** Source : demo, testnet (paper), live. */
  origin: "demo" | "testnet" | "live";
}

export interface LearnedDistribution {
  /** Clé de regroupement "strategy|horizon|regime". */
  key: string;
  /** Nombre d'observations agrégées. */
  n: number;
  /** Espérance moyenne par trade (%). */
  avgExpectancyPct: number;
  /** Profit factor moyen. */
  avgProfitFactor: number;
  /** Win rate moyen (%). */
  avgWinRatePct: number;
  /** Drawdown moyen observé (%). */
  avgDrawdownPct: number;
  /** Paramètres les plus performants (par expectancy pondérée). */
  bestParams: StrategyParamValue[];
  /** Indice 0–1 reflétant la confiance dans ce cluster. */
  confidence: number;
}

export interface LearnedPatch {
  /** Stratégie cible du patch. */
  strategyType: StrategyType;
  /** Cluster source de l'apprentissage. */
  distributionKey: string;
  /** Espérance projetée avec les nouveaux paramètres (%). */
  projectedExpectancyPct: number;
  /** Paramètres recommandés (avant garde-fous/cap du tier). */
  recommendedParams: StrategyParamValue[];
  /** Détail des ajustements (param clé → ancienne → nouvelle valeur). */
  adjustments: Array<{
    paramKey: string;
    oldValue: string;
    newValue: string;
    rationale: string;
  }>;
  /** Raison d'être du patch (sortie utilisateur lisible). */
  rationale: string;
  /** Niveau de confiance. */
  confidence: number;
  /** Observé : nombre de sessions qui ont contribué à cette recommandation. */
  observations: number;
}

/** Niveau de confiance attendu par défaut pour proposer un auto-tuner. */
export const FULL_CONTROL_MIN_CONFIDENCE = 0.55;

// ──────────────────────────────────────────────────────────────
// HELPERS DE CALCUL
// ──────────────────────────────────────────────────────────────

function profitFactorOf(s: SessionSample): number {
  if (s.avgLossPct <= 0) return Infinity;
  const w = s.winRatePct / 100;
  return (w * s.avgWinPct) / ((1 - w) * s.avgLossPct);
}

function expectancyOf(s: SessionSample): number {
  const w = s.winRatePct / 100;
  return w * s.avgWinPct - (1 - w) * s.avgLossPct;
}

function clusterKey(s: SessionSample): string {
  return `${s.strategyType}|${s.horizon}|${s.regime}`;
}

/** Décourage les clusters à faible N (rappel : 1 observation ne suffit pas). */
function confidenceOf(n: number, pf: number, exp: number): number {
  // n ∈ [1..∞), profit factor ∈ [0..∞), expectancy ∈ [-x..+x].
  // On combine : couverture, qualité PF, signe esperance.
  const cov = Math.min(1, n / 8); // besoin de ≈ 8 sessions pour confiance max
  const pfPart = Number.isFinite(pf) ? Math.min(1, pf / 2) : 1; // PF 2:1 → 1.0
  const expPart = Math.max(0, Math.min(1, (exp + 1) / 2)); // esp -1..+1 → 0..1
  const noiseCentered = Math.max(0, Math.min(1, 1 - Math.abs(exp) * 0.05));
  return Math.min(1, 0.5 * cov + 0.25 * pfPart + 0.15 * expPart + 0.1 * noiseCentered);
}

// ──────────────────────────────────────────────────────────────
// AGGREGATION
// ──────────────────────────────────────────────────────────────

/**
 * Agrège les sessions en distributions conditionnelles
 * (strategy × horizon × regime). On garde toutes les clés
 * rencontrées — le Co-pilot choisit ensuite celles qui
 * correspondent au contexte courant.
 */
export function learnFromSessions(samples: SessionSample[]): LearnedDistribution[] {
  const buckets = new Map<string, SessionSample[]>();
  for (const s of samples) {
    const k = clusterKey(s);
    const arr = buckets.get(k) ?? [];
    arr.push(s);
    buckets.set(k, arr);
  }

  const distributions: LearnedDistribution[] = [];
  for (const [key, group] of buckets) {
    const n = group.length;
    const expSum = group.reduce((a, s) => a + expectancyOf(s), 0);
    const pfSum = group.reduce((a, s) => {
      const p = profitFactorOf(s);
      return a + (Number.isFinite(p) ? p : 5); // cap infinity à 5 pour la moyenne
    }, 0);
    const winSum = group.reduce((a, s) => a + s.winRatePct, 0);
    const ddSum = group.reduce((a, s) => a + s.maxDrawdownPct, 0);
    const avgExp = expSum / n;
    const avgPf = pfSum / n;
    const avgWin = winSum / n;
    const avgDD = ddSum / n;
    const best = pickBestFromGroup(group, avgExp);

    distributions.push({
      key,
      n,
      avgExpectancyPct: round(avgExp, 4),
      avgProfitFactor: round(avgPf, 3),
      avgWinRatePct: round(avgWin, 2),
      avgDrawdownPct: round(avgDD, 2),
      bestParams: best,
      confidence: round(confidenceOf(n, avgPf, avgExp), 3),
    });
  }

  // Tri : confiance décroissante, puis expectancy décroissante.
  distributions.sort((a, b) => {
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    return b.avgExpectancyPct - a.avgExpectancyPct;
  });

  return distributions;
}

function pickBestFromGroup(
  group: SessionSample[],
  avgExp: number,
): StrategyParamValue[] {
  // Pondère par l'écart à la moyenne esperance (les positifs tirent la moyenne).
  // Renvoie les paramètres de la session la plus "remarquable".
  let best: SessionSample | null = null;
  let bestScore = -Infinity;
  for (const s of group) {
    const score = expectancyOf(s) - 0.4 * Math.max(0, -s.maxDrawdownPct); // préfère drawdown faible
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best?.params ?? [];
}

// ──────────────────────────────────────────────────────────────
// AUTO-TUNER (full-control)
// ──────────────────────────────────────────────────────────────

/**
 * Compare les paramètres courants d'une stratégie à la meilleure
 * distribution apprise et génère un patch de paramètres. Renvoie
 * `null` si la confiance est trop faible pour suggérer un auto-tuner.
 */
export function suggestLearnedPatch(
  current: StrategyParamValue[],
  distributions: LearnedDistribution[],
  context: { strategyType: StrategyType; horizon: "court" | "moyen" | "long"; regime: MacroRegime },
): LearnedPatch | null {
  // On cherche la distribution la plus pertinente.
  const scored = distributions
    .map((d) => ({
      d,
      score: scoreMatch(d.key, context),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) return null;
  const { d } = scored[0];

  if (d.confidence < FULL_CONTROL_MIN_CONFIDENCE) {
    return null; // pas assez de données pour auto-tuner
  }

  // On évite les paramètres absents : on n'invente pas une clé non maîtrisée.
  const currentKeys = new Set(current.map((p) => p.key));
  const candidateKeys = d.bestParams
    .map((p) => p.key)
    .filter((k) => currentKeys.has(k));

  const adjustments: LearnedPatch["adjustments"] = [];
  const recommended: StrategyParamValue[] = current.map((p) => ({ ...p }));
  for (const cand of d.bestParams) {
    if (!currentKeys.has(cand.key)) continue;
    if (cand.value === "") continue;
    const idx = recommended.findIndex((p) => p.key === cand.key);
    if (idx === -1) continue;
    if (recommended[idx].value === cand.value) continue;
    recommendations(recommended, cand, idx);
    adjustments.push({
      paramKey: cand.key,
      oldValue: recommended[idx].value,
      newValue: cand.value,
      rationale: rationaleFor(cand.key, recommended[idx].value, cand.value, d),
    });
  }

  if (candidateKeys.length === 0) return null;
  const projectedExpectancy = Math.max(0, d.avgExpectancyPct);

  return {
    strategyType: context.strategyType,
    distributionKey: d.key,
    projectedExpectancyPct: round(projectedExpectancy, 4),
    recommendedParams: recommended,
    adjustments,
    rationale: buildRationale(d, candidateKeys.length),
    confidence: d.confidence,
    observations: d.n,
  };
}

function recommendations(target: StrategyParamValue[], cand: StrategyParamValue, idx: number) {
  target[idx] = { key: cand.key, value: cand.value };
}

function rationaleFor(key: string, _oldVal: string, _newVal: string, d: LearnedDistribution): string {
  const exp = d.avgExpectancyPct.toFixed(2);
  const pf = Number.isFinite(d.avgProfitFactor) ? d.avgProfitFactor.toFixed(2) : "∞";
  return `Cluster ${d.key} (${d.n} sessions, esperance ${exp} %, PF ${pf}) — ${key} recommandé par la majorité pondérée.`;
}

function buildRationale(d: LearnedDistribution, nKeys: number): string {
  return (
    `Sur ${d.n} sessions du cluster ${d.key}, le set de paramètres le plus ` +
    `performant converge sur ${nKeys} clé(s). Espérance projetée : ${d.avgExpectancyPct.toFixed(2)} %, ` +
    `PF ${d.avgProfitFactor.toFixed(2)}, drawdown ${d.avgDrawdownPct.toFixed(2)} %. ` +
    `Confiance de l'apprentissage : ${(d.confidence * 100).toFixed(0)} %.`
  );
}

function scoreMatch(key: string, ctx: { strategyType: StrategyType; horizon: "court" | "moyen" | "long"; regime: MacroRegime }): number {
  const [strategy, horizon, regime] = key.split("|");
  let s = 0;
  if (strategy === ctx.strategyType) s += 3;
  if (horizon === ctx.horizon) s += 2;
  if (regime === ctx.regime) s += 4; // régime = info précieuse
  // Au moins 1 doit matcher pour proposer.
  return s;
}

// ──────────────────────────────────────────────────────────────
// UTILITAIRES
// ──────────────────────────────────────────────────────────────

function round(n: number, places: number): number {
  const f = Math.pow(10, places);
  return Math.round(n * f) / f;
}
