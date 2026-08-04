/* ============================================================
   STRATOS — IRC (Independent Random Cycles) Scheduler
   « Programmation de sessions de tests de durée aléatoire
     (30 min à 4 h). Co-pilot full-control sur les params ».

   Le pipeline complet :
    1. À chaque tick (1 min), le cron décide s'il démarre une
       nouvelle session démo.
    2. La durée est tirée dans [30 min, 4 h] selon une
       distribution mixte (skewed vers 1–2 h, plus rare à 4 h).
    3. Le capital est dimensionné pour le tier : "small"
       (recommandé pour petits porteurs).
    4. À la fin, le Co-pilot fait son pass ML Learner et
       propose un patch (param auto-tune ou manuel).
    5. Le résultat est journalisé — chaque session est une
       ligne dans la frise d'apprentissage.

   Le module est pur TS : la décision de lancer un cycle est
   un appel de fonction, l'écriture en DB est faite par
   `scheduler.runIrcTick()` (internalMutation). Ici on ne
   fait aucune I/O : juste de la planification pure.
   ============================================================ */

import { TIER_LIMITS, type InvestorTier, type TierLimits, investorTierFromCapital, emergencyBrake } from "./manage";
import type { MacroRegime } from "./regime";
import type { StrategyType, TradeHorizon } from "../../lib/trading-data";
import type { StrategyParamValue } from "./params";

// ──────────────────────────────────────────────────────────────
// CONSTANTES DE PLANIFICATION
// ──────────────────────────────────────────────────────────────

/** Borne basse (durée minimale d'une session IRC). */
export const IRC_MIN_DURATION_SEC = 30 * 60;       // 30 minutes
/** Borne haute (durée maximale d'une session IRC). */
export const IRC_MAX_DURATION_SEC = 4 * 60 * 60;   // 4 heures
/** Durée de pause entre 2 sessions IRC au minimum (anti-tight). */
export const IRC_MIN_GAP_SEC = 5 * 60;            // 5 minutes
/** Cible : ~80 % des sessions entre 1 h et 2 h 30, plus rares aux extrêmes. */
export const IRC_MODE_DURATION_SEC = 90 * 60;      // 90 minutes (mode statistique)

/**
 * Une session ne peut être clôturée que si elle est encore ouverte et
 * que sa fenêtre est réellement échue. Ce garde-fou est partagé par le
 * scheduler et ses tests pour éviter toute annulation sur un tick actif.
 */
export function isIrcSessionExpired(
  session: { closedAt?: number; endsAt: number },
  nowMs: number,
): boolean {
  return session.closedAt === undefined && session.endsAt <= nowMs;
}

/** Paires prioritaires pour les sessions IRC — top 30 du scoring TAO. */
export const IRC_PRIORITY_PAIRS: readonly string[] = [
  "BTC/USDT", "ETH/USDT", "SOL/USDT", "BNB/USDT", "XRP/USDT",
  "ADA/USDT", "DOGE/USDT", "AVAX/USDT", "TRX/USDT", "DOT/USDT",
  "MATIC/USDT", "LINK/USDT", "LTC/USDT", "BCH/USDT", "ATOM/USDT",
  "UNI/USDT", "XLM/USDT", "FIL/USDT", "ETC/USDT", "APT/USDT",
  "NEAR/USDT", "ALGO/USDT", "SAND/USDT", "MANA/USDT", "AAVE/USDT",
  "AXS/USDT", "EGLD/USDT", "FTM/USDT", "HBAR/USDT", "INJ/USDT",
];

export type IrcOrigin = "demo" | "testnet";

export interface IrcCapitalPolicy {
  /** Tier visé pour les sessions IRC. */
  tier: InvestorTier;
  /** Capital engagé par session (100/250/1000/10000 USD). */
  capitalUsd: number;
  /** Justification (lisibilité côté UI). */
  rationale: string;
}

/** Politique de capital optimisée : "small" par défaut pour petits porteurs. */
export const IRC_DEFAULT_CAPITAL_POLICY: IrcCapitalPolicy = {
  tier: "small",
  capitalUsd: TIER_LIMITS.small.minInvestment,
  rationale:
    `Tier small (250 USD) : capital minimum d'entrée qui couvre les frais ` +
    `et la marge requise par les providers. Au-dessus, le sizing bénéficie ` +
    `davantage de la courbe d'espérance ; en dessous, il devient marginal.`,
};

/**
 * Calcule un capital "optimisé" pour l'IRC selon le tier demandé.
 *   starter = 100 USD (mise en bouche)
 *   small = 250 USD (recommandation petits porteurs)
 *   standard = 1 000 USD (phase d'optimisation)
 *   large = 10 000 USD (test IR heavy)
 */
export function ircOptimizedCapital(policy: IrcCapitalPolicy = IRC_DEFAULT_CAPITAL_POLICY): {
  tierLimits: TierLimits;
  leverage: number;
  riskPerTradePct: number;
} {
  return {
    tierLimits: TIER_LIMITS[policy.tier],
    leverage: TIER_LIMITS[policy.tier].maxLeverage,
    riskPerTradePct: TIER_LIMITS[policy.tier].maxRiskPerTradePct,
  };
}

// ──────────────────────────────────────────────────────────────
// TIRAGE DE LA DURÉE
// ──────────────────────────────────────────────────────────────

/**
 * Distribution de durée IRC : mélange log-normale autour de 90 min
 * (mode), tronquée à [IRC_MIN_DURATION_SEC, IRC_MAX_DURATION_SEC].
 *   ~65 % entre 1 h – 2 h 30
 *   ~20 % entre 30 min – 1 h (warmup sessions)
 *   ~12 % entre 2 h 30 – 3 h 30 (deep sessions)
 *   ~3 % entre 3 h 30 – 4 h (edge cases)
 *
 * Le tirage est déterministe si `seed` est fourni (utile pour les
 * tests). Le `seed` par défaut utilise Math.random.
 */
export function ircRandomSessionDuration(
  seed: number = Math.random(),
): number {
  // Box-Muller : gauss centré
  const u1 = Math.max(Number.EPSILON, seed);
  const u2 = Math.max(Number.EPSILON, hashRand(seed));
  const z0 = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  // Centre sur 90 min, écart-type ~45 min (sigma 45 min) ; clamp [30min, 4h].
  const mu = IRC_MODE_DURATION_SEC;
  const sigma = 45 * 60;
  const sample = Math.round(mu + sigma * z0);
  return Math.min(
    IRC_MAX_DURATION_SEC,
    Math.max(IRC_MIN_DURATION_SEC, sample),
  );
}

function hashRand(seed: number): number {
  // Mix simple pour avoir u2 distinct de u1 (Box-Muller a besoin de 2 samples).
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/** Tire une paire prioritaire aléatoire parmi IRC_PRIORITY_PAIRS. */
export function ircRandomPair(rand: () => number = Math.random): string {
  if (IRC_PRIORITY_PAIRS.length === 0) return "BTC/USDT";
  const idx = Math.min(
    IRC_PRIORITY_PAIRS.length - 1,
    Math.max(0, Math.floor(rand() * IRC_PRIORITY_PAIRS.length)),
  );
  return IRC_PRIORITY_PAIRS[idx];
}

// ──────────────────────────────────────────────────────────────
// SESSION PLAN — l'unité de planification du Co-pilot full-control
// ──────────────────────────────────────────────────────────────

export interface IrcSessionPlan {
  /** ID de la session (généré côté mutation). */
  sessionId: string;
  /** Tier investisseur utilisé pour le sizing. */
  tier: InvestorTier;
  /** Capital engagé (en USD). */
  capitalUsd: number;
  /** Levier appliqué (≤ tier.maxLeverage). */
  leverage: number;
  /** Risque par trade (≤ tier.maxRiskPerTradePct). */
  riskPerTradePct: number;
  /** Paire tradée. */
  pair: string;
  /** Stratégie pilotée pendant la session. */
  strategyType: StrategyType;
  /** Horizon temporel. */
  horizon: TradeHorizon;
  /** Régime de marché observé au lancement. */
  regime: MacroRegime;
  /** Durée totale de la session (secondes). */
  durationSec: number;
  /** Plan : quand lancer (timestamp cible). */
  startAt: number;
  /** Plan : quand arrêter. */
  endAt: number;
  /** Paramètres initiaux (avant ML Learner pass). */
  initialParams: StrategyParamValue[];
  /** Origine de la session. */
  origin: IrcOrigin;
}

/**
 * Construit un plan de session IRC complet. Pas un ticket d'exécution :
 * juste la projection de ce que la session va faire. La validation
 * effective (ordre, ML tune, journal) est faite par
 * `scheduler.runIrcTick()` côté serveur.
 */
export function planIrcSession(opts: {
  rand?: () => number;
  durationSec?: number;
  pair?: string;
  strategyType: StrategyType;
  horizon: TradeHorizon;
  regime: MacroRegime;
  initialParams: StrategyParamValue[];
  capitalPolicy?: IrcCapitalPolicy;
  origin?: IrcOrigin;
  nowMs?: number;
}): IrcSessionPlan {
  const rand = opts.rand ?? Math.random;
  const policy = opts.capitalPolicy ?? IRC_DEFAULT_CAPITAL_POLICY;
  const tierLimits = TIER_LIMITS[policy.tier];
  // Le capital dérive du tier : on s'aligne sur minInvestment pour
  // la rigueur (le sizing reste protégé par capForTier).
  const capital = policy.capitalUsd;
  const leverage = Math.min(tierLimits.maxLeverage, 3);
  const riskPerTrade = tierLimits.maxRiskPerTradePct;
  const duration = opts.durationSec ?? ircRandomSessionDuration(rand());
  const pair = opts.pair ?? ircRandomPair(rand);
  const now = opts.nowMs ?? Date.now();

  return {
    sessionId: `irc-${now.toString(36)}-${Math.floor(rand() * 1e6).toString(36).padStart(6, "0")}`,
    tier: policy.tier,
    capitalUsd: capital,
    leverage,
    riskPerTradePct: riskPerTrade,
    pair,
    strategyType: opts.strategyType,
    horizon: opts.horizon,
    regime: opts.regime,
    durationSec: duration,
    startAt: now,
    endAt: now + duration * 1000,
    initialParams: opts.initialParams,
    origin: opts.origin ?? "demo",
  };
}

// ──────────────────────────────────────────────────────────────
// ARRÊT D'URGENCE LIÉ — applique un emergency brake pendant un
// cycle IRC. Renvoie true si la session doit être coupée.
// ──────────────────────────────────────────────────────────────

import type { EmergencyBrakeInput, EmergencyBrakeResult } from "./manage";

export function shouldHaltIrcSession(
  tick: Pick<EmergencyBrakeInput, "drawdownPct" | "atrPct" | "dailyLossPct" | "weeklyLossPct" | "consecutiveStopOuts">,
  capitalUsd: number,
): EmergencyBrakeResult {
  const { tier, limits } = investorTierFromCapital(capitalUsd);
  return emergencyBrake({
    tierLimits: limits,
    drawdownPeriod: "session",
    ...tick,
  }, structEmergencyCfgFor(tier));
}

function structEmergencyCfgFor(_tier: InvestorTier) {
  return {
    severeDrawdownPct: -25,
    weeklyDrawdownPct: -40,
    volatilitySpikeAtrPct: 5,
    consecutiveStopOutsLimit: 5,
  } as const;
}

// ──────────────────────────────────────────────────────────────
// FULL-CONTROL CO-PILOT — s'il existe un patch ML Learner et une
// confiance suffisante, le Co-pilot peut auto-appliquer le patch
// (mode "fullcontrol"). Sinon il propose sans toucher.
// ──────────────────────────────────────────────────────────────

import type { LearnedPatch } from "./mlLearner";

export function decideIrcAutotune(
  patch: LearnedPatch | null,
  mode: "observe" | "fullcontrol" = "fullcontrol",
): { apply: boolean; reason: string } {
  if (!patch) return { apply: false, reason: "Aucun patch appris — pas d'auto-tune." };
  if (mode === "observe") {
    return { apply: false, reason: "Mode observe : intervention humaine requise." };
  }
  if (patch.adjustments.length === 0) {
    return { apply: false, reason: "Aucun ajustement utile proposé par l'apprentissage." };
  }
  if (patch.confidence < 0.55) {
    return {
      apply: false,
      reason: `Confiance trop faible (${(patch.confidence * 100).toFixed(0)} %) — on n'auto-tune pas en dessous de 55 %.`,
    };
  }
  return {
    apply: true,
    reason:
      `Patch validé en fullcontrol : ${patch.adjustments.length} ajustement(s) sur ` +
      `${patch.distributionKey} (${patch.observations} sessions), espérance projetée ` +
      `${patch.projectedExpectancyPct.toFixed(2)} %.`,
  };
}
