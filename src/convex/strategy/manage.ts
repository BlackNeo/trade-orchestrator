/* ============================================================
   STRATOS — Gestion de la méthode (garde-fous « zen »)
   L'état d'esprit du produit traduit en règles chiffrables :

     « On a construit une petite coupé sport, mais le but n'est
       pas d'aller vite : c'est d'aller loin. »

   • 10–15 % de gain est un très bon score. 20–30 % est un bonus
     réservé aux conditions favorables — jamais une exigence.
   • Le stop est recalculé pour couvrir au minimum les pertes
     (breakeven) dès que le trade a remboursé son risque.
   • On ne joue pas quand le marché est trop calme. On ne rate
     pas un bull run. On tempère l'euphorie. On reste sobre
     dans les moments pessimistes.
   • On peut être rentable dès 30–40 % de trades gagnés :
     le risk/reward fait le reste.
   • Si les conditions ne sont pas propices, on ralentit la
     recherche de signaux pour libérer le buffer.

   Pure TS — partagé backend (copilote, backtest, exécution)
   et frontend (diagnostic de configuration).
   ============================================================ */

import type { MacroRegime } from "./regime";

// ====================================================================
// TIER INVESTISSEUR — « permettre à des petits porteurs de bénéficier
//   de cette logique, à partir d'un investissement minimum. »
//
// Le financier : « le pire c'était les marché plat, parce que personne
//   ne joue sur un marché plat. » Le tier starter rend la méthode
//   accessible avec un capital de départ modeste, tout en conservant
//   les mêmes garde-fous zen que les autres tiers.
// ====================================================================

export type InvestorTier = "starter" | "small" | "standard" | "large";

export interface TierLimits {
  /** Investissement minimum recommandé (en USD). */
  minInvestment: number;
  /** Levier maximum conseillé. */
  maxLeverage: number;
  /** Risque maximum par trade (en % du capital). */
  maxRiskPerTradePct: number;
  /** Perte journalière maximum (en % du capital). */
  maxDailyLossPct: number;
  /** Perte weekly max en % du capital (garde-fou). */
  maxWeeklyLossPct: number;
  /** Décrit le tier en langage clair. */
  label: string;
  description: string;
}

export const TIER_LIMITS: Record<InvestorTier, TierLimits> = {
  starter: {
    minInvestment: 100,
    maxLeverage: 2,
    maxRiskPerTradePct: 0.5,
    maxDailyLossPct: 1.5,
    maxWeeklyLossPct: 4,
    label: "Démarrage",
    description:
      "Premier contact avec un capital modeste (100–250 USD). Levier plafonné à 2×, risque par trade 0,5 % — la méthode reste intacte, le sizing protège le buffer.",
  },
  small: {
    minInvestment: 250,
    maxLeverage: 3,
    maxRiskPerTradePct: 0.75,
    maxDailyLossPct: 2,
    maxWeeklyLossPct: 5,
    label: "Petit porteur",
    description:
      "Pour les investisseurs particuliers qui veulent mettre la méthode au travail avec un capital de 250–1 000 USD. Sizing calibré, levier modéré, journal d'exécution visible.",
  },
  standard: {
    minInvestment: 1000,
    maxLeverage: 5,
    maxRiskPerTradePct: 1.0,
    maxDailyLossPct: 3,
    maxWeeklyLossPct: 8,
    label: "Standard",
    description:
      "Pour un capital de 1 000 à 10 000 USD. Le sizing reflète la juste part de risque, le journal devient un outil d'apprentissage continu.",
  },
  large: {
    minInvestment: 3000,
    maxLeverage: 7,
    maxRiskPerTradePct: 1.5,
    maxDailyLossPct: 5,
    maxWeeklyLossPct: 12,
    label: "Confirmé",
    description:
      "Pour un capital supérieur à 10 000 USD. Accès aux leviers plus élevés, exposition croisée multi-paires, réglages fins débloqués.",
  },
};

/** Détermine le tier à partir du capital (logique de bord, pas une règle dure). */
export function investorTierFromCapital(
  capital: number,
): { tier: InvestorTier; limits: TierLimits } {
  if (capital >= TIER_LIMITS.standard.minInvestment * 10) {
    return { tier: "large", limits: TIER_LIMITS.large };
  }
  if (capital >= TIER_LIMITS.standard.minInvestment) {
    return { tier: "standard", limits: TIER_LIMITS.standard };
  }
  if (capital >= TIER_LIMITS.small.minInvestment) {
    return { tier: "small", limits: TIER_LIMITS.small };
  }
  return { tier: "starter", limits: TIER_LIMITS.starter };
}

// ====================================================================
// CONFIGURATION — les garde-fous par défaut (modulables par le Master)
// ====================================================================

export interface ManagementConfig {
  // ---- Cible de rendement : 10–15 % est un très bon score ----
  goodTakeProfitMinPct: number; // 10 %
  goodTakeProfitMaxPct: number; // 15 %
  extendedTakeProfitMinPct: number; // 20 % — bonus, pas une exigence
  extendedTakeProfitMaxPct: number; // 30 %
  // ---- Stop recalculé : couvrir à minima les pertes ----
  breakevenAfterR: number;   // 1.0R → SL = point d'entrée (zéro perte)
  lockGainAfterR: number;    // 1.5R → SL = entrée + 0.5R (gain verrouillé)
  // ---- Filtres de marché : ne pas jouer si trop calme ----
  calmAdxFloor: number;      // ADX(14) sous ce seuil → marché sans direction
  calmAtrFloorPct: number;   // ATR % sous ce seuil → volatilité morte
  // ---- Euphorie : tempérer les signaux euphoriques ----
  euphoriaExtensionAtr: number; // extension prix vs EMA rapide (en ATR)
  euphoriaSizeCutPct: number;   // réduction de taille appliquée (% du sizing)
  // ---- Sobriété : moments pessimistes ----
  bearRiskCapPct: number;    // risque max par trade en marché baissier (%)
  // ---- Rentabilité : 30–40 % de trades gagnés suffisent ----
  breakevenWinRatePct: number; // en dessous, le reward doit compenser
  minProfitFactor: number;     // profit factor minimal acceptable
  // ---- Throttle : ralentir la recherche de signaux ----
  unfavorableCooldownMult: number; // multiplicateur de cooldown (hors bull)
}

export const DEFAULT_MANAGEMENT_CONFIG: ManagementConfig = {
  goodTakeProfitMinPct: 10,
  goodTakeProfitMaxPct: 15,
  extendedTakeProfitMinPct: 20,
  extendedTakeProfitMaxPct: 30,
  breakevenAfterR: 1.0,
  lockGainAfterR: 1.5,
  calmAdxFloor: 20,
  calmAtrFloorPct: 0.4,
  euphoriaExtensionAtr: 3.5,
  euphoriaSizeCutPct: 50,
  bearRiskCapPct: 0.5,
  breakevenWinRatePct: 30,
  minProfitFactor: 1.2,
  unfavorableCooldownMult: 2.0,
};

// ====================================================================
// TYPES
// ====================================================================

export interface TargetBandResult {
  good: { minPct: number; maxPct: number };
  extended: { minPct: number; maxPct: number };
  /** Réaliste : la bande 10–15 % est atteignable dans ce régime. */
  realistic: boolean;
  note: string;
}

export interface StopManagementInput {
  entryPrice: number;
  side: "LONG" | "SHORT";
  /** Multiple R déjà réalisé (gain / risque initial). */
  currentR: number;
  currentStop: number;
  /** Distance initiale de risque par unité (entry - stop initial). */
  initialRisk: number;
}

export interface CalmGateResult {
  tradable: boolean;
  reason?: string;
}

export interface EuphoriaInput {
  price: number;
  emaFast: number;
  atr: number;
  size: number;
}

export interface ExpectancyInput {
  winRatePct: number;
  avgWinPct: number;
  avgLossPct: number;
}

export interface ExpectancyResult {
  positive: boolean;
  profitFactor: number;
  expectancyPct: number;
  note: string;
}

// ====================================================================
// 1. CIBLE DE RENDEMENT — « un gain entre 10 et 15 % est un très bon
//    score ; 20–30 % est bienvenu si les conditions sont propices. »
// ====================================================================

export function targetBand(regime: MacroRegime | "unknown" | null | undefined, cfg: ManagementConfig = DEFAULT_MANAGEMENT_CONFIG): TargetBandResult {
  const good = { minPct: cfg.goodTakeProfitMinPct, maxPct: cfg.goodTakeProfitMaxPct };
  const extended = { minPct: cfg.extendedTakeProfitMinPct, maxPct: cfg.extendedTakeProfitMaxPct };

  if (regime === "bull") {
    return {
      good,
      extended,
      realistic: true,
      note: `Marché haussier : la bande ${good.minPct}–${good.maxPct} % est un très bon score, ${extended.minPct}–${extended.maxPct} % est un bonus mérité.`,
    };
  }
  if (regime === "bear") {
    return {
      good,
      extended,
      realistic: false,
      note: `Marché baissier : viser ${good.minPct}–${good.maxPct} % déjà très bien — les ${extended.minPct}–${extended.maxPct} % sont rares, on ne les court pas.`,
    };
  }
  return {
    good,
    extended,
    realistic: false,
    note: `Marché neutre : ${good.minPct}–${good.maxPct} % est un très bon score. On ne vise pas plus, on garde le buffer.`,
  };
}

// ====================================================================
// 2. STOP RECALCULÉ — « un SL recalculé pour couvrir à minima les
//    pertes, c'est une victoire. »
// ====================================================================

/**
 * À 1.0R → stop remonté au point d'entrée (trade gratuit, zéro perte).
 * À 1.5R → stop verrouillé à entrée + 0.5R (on encaisse un demi-risk).
 * Le stop ne recule JAMAIS (respecte le trailing existant).
 */
export function manageStopLevel(input: StopManagementInput, cfg: ManagementConfig = DEFAULT_MANAGEMENT_CONFIG): number {
  const { entryPrice, side, currentR, currentStop, initialRisk } = input;
  if (initialRisk <= 0) return currentStop;

  let nextStop = currentStop;

  if (currentR >= cfg.lockGainAfterR) {
    const lockLevel = side === "LONG"
      ? entryPrice + 0.5 * initialRisk
      : entryPrice - 0.5 * initialRisk;
    nextStop = side === "LONG" ? Math.max(nextStop, lockLevel) : Math.min(nextStop, lockLevel);
  } else if (currentR >= cfg.breakevenAfterR) {
    nextStop = side === "LONG" ? Math.max(nextStop, entryPrice) : Math.min(nextStop, entryPrice);
  }

  return nextStop;
}

/** Décrit l'état de gestion du stop en langage humain. */
export function describeStopManagement(currentR: number, cfg: ManagementConfig = DEFAULT_MANAGEMENT_CONFIG): string {
  if (currentR >= cfg.lockGainAfterR) {
    return `+${cfg.lockGainAfterR.toFixed(1)}R atteints : stop verrouillé à entrée + 0.5R — le gain est sécurisé.`;
  }
  if (currentR >= cfg.breakevenAfterR) {
    return `+${cfg.breakevenAfterR.toFixed(1)}R atteint : stop recalculé au point d'entrée — cette position ne peut plus rien perdre.`;
  }
  return `En dessous de ${cfg.breakevenAfterR.toFixed(1)}R : le stop initial reste en place, le risque est intact.`;
}

// ====================================================================
// 3. MARCHÉ TROP CALME — « ne pas jouer si le marché est trop calme »
// ====================================================================

export function calmMarketGate(
  input: { adx?: number; atrPct?: number; regime?: MacroRegime },
  cfg: ManagementConfig = DEFAULT_MANAGEMENT_CONFIG,
): CalmGateResult {
  const { adx, atrPct, regime } = input;

  // Un bull run confirmé ne doit jamais être raté : on ne ferme pas la
  // porte sur un régime haussier fort.
  if (regime === "bull" && adx !== undefined && adx >= cfg.calmAdxFloor + 5) {
    return { tradable: true };
  }

  const adxCalm = adx !== undefined && adx < cfg.calmAdxFloor;
  const atrCalm = atrPct !== undefined && atrPct < cfg.calmAtrFloorPct;

  if (adxCalm && atrCalm) {
    return {
      tradable: false,
      reason: `Marché trop calme (ADX ${adx?.toFixed(1)} < ${cfg.calmAdxFloor} et ATR ${atrPct?.toFixed(2)} % < ${cfg.calmAtrFloorPct} %) — on n'invente pas du mouvement.`,
    };
  }
  if (adxCalm) {
    return {
      tradable: false,
      reason: `Aucune direction (ADX ${adx?.toFixed(1)} < ${cfg.calmAdxFloor}) — jouer ici, c'est parier.`,
    };
  }
  if (atrCalm) {
    return {
      tradable: false,
      reason: `Volatilité morte (ATR ${atrPct?.toFixed(2)} % < ${cfg.calmAtrFloorPct} %) — les frais mangent le peu de mouvement.`,
    };
  }
  return { tradable: true };
}

// ====================================================================
// 4. EUPHORIE — « tempérer les signaux euphoriques »
// ====================================================================

/**
 * Quand le prix s'emballe au-delà de `euphoriaExtensionAtr` × ATR par
 * rapport à la moyenne rapide, on réduit la taille au lieu de l'augmenter :
 * le dernier qui monte dans la fusée n'embarque pas tout le monde.
 */
export function temperEuphoria(
  input: EuphoriaInput,
  cfg: ManagementConfig = DEFAULT_MANAGEMENT_CONFIG,
): { size: number; extensionAtr: number; tempered: boolean } {
  const { price, emaFast, atr, size } = input;
  const extension = Math.abs(price - emaFast);
  const extensionAtr = atr > 0 ? extension / atr : 0;

  if (extensionAtr > cfg.euphoriaExtensionAtr) {
    return {
      size: size * (cfg.euphoriaSizeCutPct / 100),
      extensionAtr,
      tempered: true,
    };
  }
  return { size, extensionAtr, tempered: false };
}

// ====================================================================
// 5. SOBRIÉTÉ — « rester sobre dans les moments pessimistes »
// ====================================================================

/** Plafonne le risque par trade en marché baissier. */
export function soberRisk(
  regime: MacroRegime | "unknown" | null | undefined,
  requestedRiskPct: number,
  cfg: ManagementConfig = DEFAULT_MANAGEMENT_CONFIG,
): { riskPct: number; capped: boolean } {
  if (regime === "bear" && requestedRiskPct > cfg.bearRiskCapPct) {
    return { riskPct: cfg.bearRiskCapPct, capped: true };
  }
  return { riskPct: requestedRiskPct, capped: false };
}

// ====================================================================
// 6. RENTABILITÉ — « on peut être rentable dès 30–40 % de trades
//    gagnés, si le reward compense. »
// ====================================================================

export function expectancy(input: ExpectancyInput, cfg: ManagementConfig = DEFAULT_MANAGEMENT_CONFIG): ExpectancyResult {
  const w = input.winRatePct / 100;
  const expectancyPct = w * input.avgWinPct - (1 - w) * input.avgLossPct;
  const profitFactor = input.avgLossPct > 0
    ? (w * input.avgWinPct) / ((1 - w) * input.avgLossPct)
    : Infinity;

  const positive = expectancyPct > 0 && profitFactor >= cfg.minProfitFactor;

  let note: string;
  if (input.winRatePct < cfg.breakevenWinRatePct) {
    note = `Win rate ${input.winRatePct.toFixed(0)} % < ${cfg.breakevenWinRatePct} % : viable seulement si le reward compense (PF ${profitFactor === Infinity ? "∞" : profitFactor.toFixed(2)}).`;
  } else {
    note = `Win rate ${input.winRatePct.toFixed(0)} % dans la zone de confort (≥ ${cfg.breakevenWinRatePct} %) : rentabilité atteignable — PF ${profitFactor === Infinity ? "∞" : profitFactor.toFixed(2)}.`;
  }

  return { positive, profitFactor, expectancyPct, note };
}

/** Ratio reward/risk minimal pour être rentable à un win rate donné. */
export function requiredRewardRisk(winRatePct: number): number {
  if (winRatePct <= 0 || winRatePct >= 100) return 0;
  return (1 - winRatePct / 100) / (winRatePct / 100);
}

// ====================================================================
// 7. THROTTLE — « si les conditions ne sont pas propices, on ralentit
//    la recherche de signaux pour libérer le buffer. »
// ====================================================================

export function signalThrottle(
  regime: MacroRegime | "unknown" | null | undefined,
  baseCooldownBars: number,
  cfg: ManagementConfig = DEFAULT_MANAGEMENT_CONFIG,
): { cooldownBars: number; throttled: boolean; reason?: string } {
  if (regime === "bull") {
    return { cooldownBars: Math.max(1, Math.round(baseCooldownBars)), throttled: false };
  }
  if (regime === "bear") {
    const cd = Math.round(baseCooldownBars * cfg.unfavorableCooldownMult);
    return {
      cooldownBars: Math.max(1, cd),
      throttled: true,
      reason: `Marché baissier : cooldown ×${cfg.unfavorableCooldownMult} — on laisse le buffer respirer.`,
    };
  }
  const cd = Math.round(baseCooldownBars * Math.max(1, cfg.unfavorableCooldownMult - 0.5));
  return {
    cooldownBars: Math.max(1, cd),
    throttled: cd > baseCooldownBars,
    reason: `Marché neutre : cadence réduite — pas de signal dans un marché qui n'a pas choisi.`,
  };
}

// ====================================================================
// 8. LECTURE DU MARCHÉ — « un produit capable de lire l'avenir :
//    ne pas rater un bull run ou un bear market important. »
// ====================================================================

/**
 * Niveau de préparation (0–1) du système selon le régime :
 *   bull fort → 1.0 (on est là, on n'a rien raté)
 *   bear      → 0.6 (shorts sobres, jamais de panique)
 *   neutre    → 0.0 (on attend, le buffer se repose)
 */
export function regimeReadiness(regime: MacroRegime | "unknown" | null | undefined): number {
  switch (regime) {
    case "bull": return 1.0;
    case "bear": return 0.6;
    default: return 0.0;
  }
}

// ====================================================================
// 9. TIERS + CITATION FINANCIER
//    « On faisait de l'argent avec des bouts de papiers, mais la finance
//      en vrai c'est très simple : quand ça monte, tu montes ; quand ça
//      descend, tu descends ; quand c'est neutre, tu joues pas. On est
//      des escrocs. » — attribué à un financier légendaire
//
// • Bull / Bear → on joue selon le sens du marché (toujours présent).
// • Neutre      → silence. Le buffer se repose, les frais s'épargnent.
// • Starter + Small → mêmes garde-fous, sizing calibré pour petits
//                    porteurs (capital minimum 100 USD / 250 USD).
// ====================================================================

/** Cite la doctrine du financier pour la rendre lisible côté UI. */
export const FINANCIER_QUOTE = {
  text:
    "On faisait de l'argent avec des bouts de papiers, mais la finance en vrai c'est très simple : quand ça monte, tu montes, quand ça descend, tu descends, quand c'est neutre, tu joues pas.",
  author: "un financier légendaire",
  clientRule:
    "Tenir compte du sens. Manquer un bull run coûte cher. Jouer un marché plat coûte plus cher encore.",
} as const;

// ====================================================================
// 9b. P0 — PROJECTION DE COUVERTURE DES FRAIS
//    Facteur favorable prioritaire ++ : si les frais sont potentiellement
//    remboursables par un recalcul du SL, on entre.
//    « Savoir clôturer avant le SL en cas de changement de sentiment. »
// ====================================================================

export interface FeeCoverageInput {
  entryPrice: number;
  stopPrice: number;
  takeProfitPrice: number;
  side: "LONG" | "SHORT";
  size: number;
  /** Frais estimés en % du notionnel (défaut 0.2 %). */
  estimatedFeesPct?: number;
}

export interface FeeCoverageResult {
  /** Les frais sont-ils couverts par le R:R projeté ? */
  covered: boolean;
  /** Ratio de couverture (≥ 1 = frais couverts). */
  coverageRatio: number;
  /** Perte max si stop touché (en % du capital). */
  maxLossPct: number;
  /** Gain projeté si TP touché (en % du capital). */
  projectedGainPct: number;
  /** Verdict lisible. */
  verdict: string;
  /** Facteur favorable (true = ++). */
  favorable: boolean;
}

/**
 * Vérifie si un trade potentiel couvre au minimum ses frais.
 * P0 : si le R:R projeté est ≥ 1.5 (TP = 1.5× le risque), les frais
 * sont couverts même avec un win rate modeste.
 *
 * « Si les projections montrent au moins une potentielle couverture
 *   des frais, c'est un facteur ++. »
 */
export function projectFeeCoverage(input: FeeCoverageInput): FeeCoverageResult {
  const feesPct = input.estimatedFeesPct ?? 0.2;
  const riskPerUnit = Math.abs(input.entryPrice - input.stopPrice);
  const rewardPerUnit = Math.abs(input.takeProfitPrice - input.entryPrice);

  if (riskPerUnit <= 0 || input.entryPrice <= 0 || input.size <= 0) {
    return {
      covered: false, coverageRatio: 0, maxLossPct: 0, projectedGainPct: 0,
      verdict: "Paramètres invalides — impossible de projeter.",
      favorable: false,
    };
  }

  const riskRatio = riskPerUnit / input.entryPrice; // % du prix risqué
  const rewardRatio = rewardPerUnit / input.entryPrice;
  const rr = riskRatio > 0 ? rewardRatio / riskRatio : 0;

  // Le R:R doit être au moins 1.5:1 pour que les frais soient couverts
  // sur une série de trades avec un win rate modeste (35-40%).
  const coverageRatio = rr / 1.5;
  const covered = coverageRatio >= 1.0;

  const maxLossPct = riskRatio * 100 + feesPct;
  const projectedGainPct = rewardRatio * 100 - feesPct;

  let verdict: string;
  let favorable = false;

  if (covered && projectedGainPct >= feesPct * 3) {
    verdict = `Frais largement couverts (R:R ${rr.toFixed(1)}:1, gain net projeté ${projectedGainPct.toFixed(2)} %). Facteur favorable ++.`;
    favorable = true;
  } else if (covered) {
    verdict = `Frais couverts (R:R ${rr.toFixed(1)}:1).`;
    favorable = true;
  } else if (coverageRatio >= 0.67) {
    verdict = `Couverture partielle (R:R ${rr.toFixed(1)}:1) — les frais ne sont pas totalement couverts mais le risque est mesuré.`;
  } else {
    verdict = `Frais non couverts (R:R ${rr.toFixed(1)}:1 < 1.5:1) — le reward ne compense pas le risque + frais.`;
  }

  return { covered, coverageRatio, maxLossPct, projectedGainPct, verdict, favorable };
}

// ====================================================================
// 10. TIER GATING — applique les limites du tier au sizing demandé.
//     Le Master peut overrider, mais le copilote pointe la dérive.
// ====================================================================

export interface TieringResult {
  tier: InvestorTier;
  limits: TierLimits;
  /** Sizing corrigé (sera appliqué si le Master n'a pas overridé). */
  cappedLeverage: number;
  cappedRiskPct: number;
  /** Avertissement : capital sous le minimum du tier courant. */
  underMin: boolean;
}

/**
 * Cap le sizing selon le tier. Utilisé par l'exécuteur et le copilote :
 * tout trade dont le sizing dépassait les limites sera ramené à la borne.
 */
export function capForTier(
  capital: number,
  requestedLeverage: number,
  requestedRiskPct: number,
): TieringResult {
  const { tier, limits } = investorTierFromCapital(capital);
  return {
    tier,
    limits,
    cappedLeverage: Math.min(Math.max(1, requestedLeverage), limits.maxLeverage),
    cappedRiskPct: Math.min(requestedRiskPct, limits.maxRiskPerTradePct),
    underMin: capital < limits.minInvestment,
  };
}

// ====================================================================
// 11. ARRÊT D'URGENCE AUTOMATIQUE — circonstances exceptionnelles
//    ou trop grosse perte. Le Co-pilot doit pouvoir freiner sans
//    demander la permission pour sauver le capital.
//
//    Triggers :
//      • Drawdown > 25 % en moins de 24 h → stop total
//      • Volatilité spike : ATR% > 5 % → stop (circuit breaker)
//      • Perte journalière > tier.dailyLossMax → stop
//      • Stale position : trade dormant > N barres → sortie scratch
//      • Perte consécutive : 5 stop-outs de suite → pause 24 h
// ====================================================================

export interface EmergencyBrakeInput {
  drawdownPct: number;       // négatif (ex. -28 pour -28 %)
  drawdownPeriod: "session" | "24h" | "week";
  atrPct?: number;           // volatilité exprimée en % du prix
  dailyLossPct: number;      // perte du jour en % du capital (négatif ou 0)
  weeklyLossPct: number;     // perte hebdo (négatif ou 0)
  tierLimits: TierLimits;    // plafonds du tier
  consecutiveStopOuts: number;
}

export interface EmergencyBrakeResult {
  triggered: boolean;
  reason: string;
  action: "halt_all_strategies" | "halt_new_entries_only" | "caution" | "ok";
  /** événement suggéré pour le journal d’audit. */
  log: string;
}

export const DEFAULT_EMERGENCY_CONFIG = {
  severeDrawdownPct: -25,    // > -25 % en 24 h = halt total
  weeklyDrawdownPct: -40,    // > -40 % en semaine = halt total
  volatilitySpikeAtrPct: 5,  // ATR > 5 % = circuit breaker
  consecutiveStopOutsLimit: 5,
} as const;

/**
 * Évalue l'opportunité d'un arrêt d'urgence automatique. Renvoie
 * un verdict actionnable (halt / caution / rien) avec un message
 * lisible côté UI / journal d'audit.
 *
 * Logique :
 *  1. Si drawdown 24h ≤ severeDrawdownPct ou hebdo ≤ weeklyDrawdownPct
 *     → halt total.
 *  2. Si dailyLossPct ≤ -tierLimits.maxDailyLossPct → halt nouvelles
 *     entrées (les positions ouvertes restent gérées).
 *  3. Si ATR% > seuil de volatilité extrême → circuit breaker.
 *  4. Si 5 stop-outs consécutifs → pause 24 h (recommandation).
 */
export function emergencyBrake(
  input: EmergencyBrakeInput,
  cfg = DEFAULT_EMERGENCY_CONFIG,
): EmergencyBrakeResult {
  // 1. Drawdown sévère → halt total.
  if ((input.drawdownPeriod === "24h" || input.drawdownPeriod === "session")
      && input.drawdownPct <= cfg.severeDrawdownPct) {
    return {
      triggered: true,
      action: "halt_all_strategies",
      reason: `Drawdown sévère (${input.drawdownPct.toFixed(1)} % en ${input.drawdownPeriod})`,
      log: `Kill switch d'urgence — drawdown ${input.drawdownPct.toFixed(1)} % ≤ seuil ${cfg.severeDrawdownPct} %`,
    };
  }
  if (input.drawdownPeriod === "week" && input.drawdownPct <= cfg.weeklyDrawdownPct) {
    return {
      triggered: true,
      action: "halt_all_strategies",
      reason: `Drawdown hebdomadaire (${input.drawdownPct.toFixed(1)} %) dépasse le seuil (${cfg.weeklyDrawdownPct} %)`,
      log: `Kill switch hebdomadaire — drawdown ${input.drawdownPct.toFixed(1)} % ≤ seuil ${cfg.weeklyDrawdownPct} %`,
    };
  }

  // 2. Perte journalière au plafond du tier → geler les nouvelles entrées.
  if (input.dailyLossPct <= -input.tierLimits.maxDailyLossPct) {
    return {
      triggered: true,
      action: "halt_new_entries_only",
      reason: `Perte journalière (${input.dailyLossPct.toFixed(1)} %) au plafond du tier (${input.tierLimits.maxDailyLossPct} %)`,
      log: `Kill switch journalier — perte ${input.dailyLossPct.toFixed(1)} % ≤ -${input.tierLimits.maxDailyLossPct}%`,
    };
  }

  // 3. Volatilité extrême → circuit breaker.
  if (input.atrPct !== undefined && input.atrPct >= cfg.volatilitySpikeAtrPct) {
    return {
      triggered: true,
      action: "halt_new_entries_only",
      reason: `Volatilité extrême (ATR ${input.atrPct.toFixed(2)} % ≥ ${cfg.volatilitySpikeAtrPct} %)`,
      log: `Circuit breaker — ATR ${input.atrPct.toFixed(2)} %, marché illisible, on n'ouvre rien.`,
    };
  }

  // 4. Stop-outs consécutifs → pause 24 h.
  if (input.consecutiveStopOuts >= cfg.consecutiveStopOutsLimit) {
    return {
      triggered: true,
      action: "halt_new_entries_only",
      reason: `${input.consecutiveStopOuts} stop-outs consécutifs — pause 24 h recommandée`,
      log: `Panne pattern (${input.consecutiveStopOuts} stop-outs d'affilée) — pause 24 h appliquée`,
    };
  }

  // Pas d'urgence : on continue avec prudence.
  return {
    triggered: false,
    action: "ok",
    reason: "Conditions nominales",
    log: "Surveillance passive — conditions nominales, drawdown et perte sous contrôle.",
  };
}

// ====================================================================
// 12. SORTIE D'UNE POSITION STAGNANTE — « favorisé la sortie à moindre
//     coût ». Détecte une position qui flotte entre SL et TP sans
//     progresser significativement, et propose une clôture à coût
//     minimal (breakeven ou scratch).
// ====================================================================

export interface StalePositionInput {
  barsHeld: number;             // nombre de bougies depuis l'entrée
  currentR: number;             // multiple R atteint (entrée → position - SL)
  minBarsForStale: number;      // seuil en dessous duquel on ne touche pas
  /** Configuration de gestion issue de managementConfigFromParams. */
  mgmt?: ManagementConfig;
}

export interface StalePositionDecision {
  shouldExit: boolean;
  /** Cible : 'breakeven' (SL = entry) ou 'scratch' (clôture au marché, PnL ~0). */
  exitType: "breakeven_exit" | "scratch_exit" | "hold";
  /** Raison lisible. */
  reason: string;
}

/**
 * Trade dormant entre SL et TP (rare ≥ 0,2 et < 0,7 R après un
 * nombre de barres important) → on tente une sortie à coût minimal.
 * La règle du zen : un trade qui n'avance pas coûte du temps et
 * des frais ; on libère le capital pour la prochaine occasion.
 */
export function staleExit(input: StalePositionInput): StalePositionDecision {
  const { barsHeld, currentR, minBarsForStale } = input;

  // Pas encore "stale" tant qu'on n'a pas dépassé le minimum.
  if (barsHeld < minBarsForStale) {
    return { shouldExit: false, exitType: "hold", reason: "Trop tôt — on observe." };
  }

  // Position gagnante mais qui se traîne : sortie breakeven (SL = entrée).
  // Évite de transformer un trade gagnant en trade gagnant perdu.
  if (currentR >= 0.2 && currentR < 0.7) {
    return {
      shouldExit: true,
      exitType: "breakeven_exit",
      reason:
        `Stagnation à ${currentR.toFixed(2)} R après ${barsHeld} barres : ` +
        `le trade ne progresse plus. Sortie breakeven (SL = entrée) recommandée.`,
    };
  }

  // Trade qui revient doucement vers le SL sans le toucher : scratch.
  if (currentR >= -0.15 && currentR < 0.2) {
    return {
      shouldExit: true,
      exitType: "scratch_exit",
      reason:
        `Position à ${currentR.toFixed(2)} R après ${barsHeld} barres : ` +
        `on évite une perte nette en clôturant maintenant.`,
    };
  }

  // Perte nette significative : on laisse le SL faire son travail,
  // sauf si on est très bloqué — on évite de multiplier les cas de
  // scratch en cas de baisse lente continue.
  return {
    shouldExit: false,
    exitType: "hold",
    reason:
      `Position à ${currentR.toFixed(2)} R — pas stagnant mais en cours ` +
      `de résolution par le stop. On laisse travailler.`,
  };
}

// ====================================================================
// HELPERS — lecture de configuration depuis les params de stratégie
// ====================================================================

export function managementConfigFromParams(params: Array<{ key: string; value: string }>): ManagementConfig {
  const rec = new Map(params.map((p) => [p.key, p.value]));
  const num = (key: string, fallback: number): number => {
    const v = Number(rec.get(key));
    return Number.isFinite(v) && v > 0 ? v : fallback;
  };
  return {
    ...DEFAULT_MANAGEMENT_CONFIG,
    breakevenAfterR: num("breakeven_after_r", DEFAULT_MANAGEMENT_CONFIG.breakevenAfterR),
    euphoriaExtensionAtr: num("euphoria_cap_atr", DEFAULT_MANAGEMENT_CONFIG.euphoriaExtensionAtr),
    calmAdxFloor: num("calm_adx_floor", DEFAULT_MANAGEMENT_CONFIG.calmAdxFloor),
    calmAtrFloorPct: num("calm_atr_floor_pct", DEFAULT_MANAGEMENT_CONFIG.calmAtrFloorPct),
  };
}
