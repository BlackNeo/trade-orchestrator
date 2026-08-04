/* ============================================================
   TAO — Strategy Copilot (Yogi mindset)

   « Le trade c'est psychologique. »
   « On faisait de l'argent avec des bouts de papiers, mais la
     finance en vrai c'est très simple : quand ça monte, tu montes,
     quand ça descend, tu descends, quand c'est neutre, tu joues
     pas. »
   « Les meilleures décisions sont celles prises dans le calme
     et la sagesse. »

   Le Copilot est un état d'esprit qui prend des décisions avec
   la sagesse, le calme et la constance d'un Yogi. Si le sentiment
   est corrélé par les metrics, les droites et les statistiques :
   on y va, on hésite pas.

   IA rules-based gratuite : diagnostique, valide, recommande.
   N'exécute jamais — l'utilisateur garde le contrôle.
   3 modes : strict · équilibré · agressif.
   3 niveaux : diagnostic → proposition → validation.
   ============================================================ */

import type { StrategyParamValue, ParamValidation } from "./params";
import { validateStrategyParams } from "./params";
import type { StrategyType } from "./schema";
import {
  type StrategyFamily,
  type PairConstants,
  type ResolvedConstants,
  toStrategyFamily,
  resolveConstants,
} from "./constants";
import type { MacroRegime, RegimeResult } from "./regime";
import {
  targetBand,
  calmMarketGate,
  expectancy,
  signalThrottle,
  describeStopManagement,
  managementConfigFromParams,
} from "./manage";
import type { Provider, TradeHorizon } from "../../lib/trading-data";
import { MVP_PAIRS, HORIZON_LABEL } from "../../lib/trading-data";
import {
  type InvestorTier,
  type TierLimits,
  TIER_LIMITS,
  investorTierFromCapital,
  capForTier,
  FINANCIER_QUOTE,
} from "./manage";

// ====================================================================
// TYPES
// ====================================================================

/** Mode de filtrage du copilote. */
export type CopilotMode = "strict" | "balanced" | "aggressive";

/** Niveau de sévérité d'une observation. */
export type Severity = "info" | "warning" | "critical";

/** Statut global d'une stratégie selon le copilote. */
export type StrategyHealth = "valid" | "watch" | "correct" | "disable";

/** Une observation / recommandation émise par le copilote. */
export interface CopilotFinding {
  id: string;
  severity: Severity;
  category: "params" | "risk" | "regime" | "performance" | "coherence";
  title: string;
  detail: string;
  /** Paramètre concerné, si applicable. */
  paramKey?: string;
  /** Valeur actuelle. */
  currentValue?: string;
  /** Valeur recommandée (si différente). */
  recommendedValue?: string;
  /** Raison de la recommandation. */
  rationale: string;
  /** Niveau de confiance (0-1). */
  confidence: number;
  /** Action suggérée. */
  action: "keep" | "adjust" | "test" | "disable" | "monitor";
}

/** Résultat complet de l'analyse copilote. */
export interface CopilotReport {
  /** Identifiant de la stratégie. */
  strategyId: string;
  strategyName: string;
  /** Timestamp de l'analyse. */
  timestamp: number;
  /** Mode utilisé. */
  mode: CopilotMode;
  /** Santé globale. */
  health: StrategyHealth;
  /** Score global (0 = critique, 100 = parfait). */
  score: number;
  /** Liste des observations. */
  findings: CopilotFinding[];
  /** Résumé en langage naturel. */
  summary: string;
  /** Résumé des actions recommandées. */
  actionItems: string[];
  /** Paramètres recommandés (reflète les ajustements proposés). */
  recommendedParams?: StrategyParamValue[];
  /** Régime détecté. */
  regime?: MacroRegime;
  /** Constantes de référence. */
  referenceConstants?: ResolvedConstants;
}

/** Contexte fourni au copilote. */
export interface CopilotContext {
  // Stratégie
  strategyId: string;
  strategyName: string;
  type: StrategyType;
  params: StrategyParamValue[];
  pair: string;
  horizon: TradeHorizon;
  provider: Provider;
  timeframe: string;
  mode: "paper" | "live";
  // Performance
  winRate?: number;       // % (0-100)
  sharpe?: number;
  maxDrawdown?: number;   // % (négatif)
  trades30d?: number;
  pnl30dPct?: number;
  /** Récompense moyenne par trade gagné (%) — permet l'analyse d'espérance. */
  avgWinPct?: number;
  /** Perte moyenne par trade perdant (%) — permet l'analyse d'espérance. */
  avgLossPct?: number;
  // Marché
  regime?: MacroRegime;
  regimeConfidence?: number;
  atrPct?: number;
  adx?: number;
  // Contraintes
  capital: number;
  leverage: number;
  /** Tier investisseur, déduit du capital si non précisé. */
  tier?: InvestorTier;
}

// ====================================================================
// CONFIG
// ====================================================================

/** Seuils par mode de filtrage. */
const MODE_THRESHOLDS: Record<CopilotMode, {
  minConfidence: number;
  maxRiskPerTrade: number;
  maxDailyLoss: number;
  stopMinMult: number;
  stopMaxMult: number;
  cooldownMin: number;
  preferAction: "keep" | "adjust";
}> = {
  strict: {
    minConfidence: 0.7,
    maxRiskPerTrade: 0.5,
    maxDailyLoss: 2.0,
    stopMinMult: 2.0,
    stopMaxMult: 4.0,
    cooldownMin: 8,
    preferAction: "keep",
  },
  balanced: {
    minConfidence: 0.5,
    maxRiskPerTrade: 1.0,
    maxDailyLoss: 3.0,
    stopMinMult: 1.5,
    stopMaxMult: 3.0,
    cooldownMin: 4,
    preferAction: "adjust",
  },
  aggressive: {
    minConfidence: 0.35,
    maxRiskPerTrade: 2.0,
    maxDailyLoss: 5.0,
    stopMinMult: 1.0,
    stopMaxMult: 2.5,
    cooldownMin: 2,
    preferAction: "adjust",
  },
};

// ====================================================================
// Noyau d'analyse
// ====================================================================

let findingCounter = 0;
function fid(): string { return `copilot-${++findingCounter}`; }

/** Point d'entrée principal. */
export function analyzeStrategy(
  ctx: CopilotContext,
  mode: CopilotMode = "balanced",
): CopilotReport {
  findingCounter = 0;
  const findings: CopilotFinding[] = [];
  const th = MODE_THRESHOLDS[mode];

  // ---- NIVEAU 1 : Diagnostic ----

  // 1a. Validation des paramètres (bornes, contraintes)
  const validation = validateStrategyParams(ctx.type, ctx.params);
  for (const err of validation.errors) {
    findings.push({
      id: fid(), severity: "critical", category: "params",
      title: "Paramètre invalide",
      detail: err,
      rationale: "Ce paramètre ne respecte pas les bornes ou contraintes de validation.",
      confidence: 1.0, action: "adjust",
    });
  }
  for (const warn of validation.warnings) {
    findings.push({
      id: fid(), severity: "warning", category: "params",
      title: "Avertissement paramètre",
      detail: warn,
      rationale: "Ce paramètre est techniquement valide mais peut poser problème.",
      confidence: 0.85, action: "monitor",
    });
  }

  // 1b. Résolution des constantes de référence
  const family = toStrategyFamily(ctx.type);
  const effectiveRegime = (ctx.regime && ctx.regime !== "transition") ? ctx.regime as "bull" | "bear" | "neutral" : "neutral";
  const ref = resolveConstants(ctx.pair, family, ctx.horizon, ctx.provider, effectiveRegime);

  // 1c. Comparaison des paramètres utilisateur vs constantes de référence
  const paramRec = new Map(ctx.params.map((p) => [p.key, p.value.trim()]));
  findings.push(...compareParamsToRef(paramRec, ref, ctx.type, th));

  // 1d. Cohérence paire × horizon × stratégie
  findings.push(...checkCoherence(ctx, ref));

  // 1e. Analyse du risque spécifique
  findings.push(...checkRiskParams(paramRec, th, ctx));

  // ---- NIVEAU 2 : Proposition d'ajustement ----

  const regimeFindings = checkRegimeAlignment(ctx, ref, th);
  findings.push(...regimeFindings);

  // Performance
  const perfFindings = checkPerformance(ctx, th);
  findings.push(...perfFindings);

  // ---- Gestion de la méthode (Phase 7 — philosophie zen) ----
  findings.push(...checkManagement(ctx, ref, th));

  // ---- Tier investisseur (petits / gros porteurs : petits montants OK) ----
  findings.push(...checkTierAlignment(ctx));

  // ---- NIVEAU 3 : Score & Santé ----

  const health = computeHealth(findings);
  const score = computeScore(findings, health);

  // Paramètres recommandés (fusion des ajustements proposés)
  const recommendedParams = buildRecommendedParams(ctx.params, findings, ref);

  // Résumé
  const summary = buildSummary(health, score, findings, ctx);

  return {
    strategyId: ctx.strategyId,
    strategyName: ctx.strategyName,
    timestamp: Date.now(),
    mode,
    health,
    score,
    findings,
    summary,
    actionItems: findings
      .filter((f) => f.action === "adjust" || f.action === "disable")
      .map((f) => f.title),
    recommendedParams,
    regime: ctx.regime,
    referenceConstants: ref,
  };
}

// ====================================================================
// NIVEAU 1 — DIAGNOSTIC
// ====================================================================

function compareParamsToRef(
  user: Map<string, string>,
  ref: ResolvedConstants,
  type: StrategyType,
  th: typeof MODE_THRESHOLDS["balanced"],
): CopilotFinding[] {
  const f: CopilotFinding[] = [];

  // EMA fast
  const emaFast = Number(user.get("ema_fast"));
  if (Number.isFinite(emaFast)) {
    const delta = Math.abs(emaFast - ref.emaFast) / ref.emaFast;
    if (type === "trend-following" && emaFast < 20) {
      f.push(warn("ema_fast", `${emaFast}`, `${ref.emaFast}`,
        "EMA rapide très courte pour du trend following — faux signaux probables.",
        "En trend following, l'EMA rapide doit être suffisamment lente (≥ 20) pour filtrer le bruit.", "adjust"));
    } else if (type === "momentum" && emaFast > 20) {
      f.push(warn("ema_fast", `${emaFast}`, `${ref.emaFast}`,
        "EMA rapide trop lente pour du momentum — retard de signal.",
        "Le momentum nécessite une EMA rapide courte (5-12) pour capter les impulsions.", "adjust"));
    } else if (delta > 0.5) {
      f.push(info("ema_fast", `${emaFast}`, `${ref.emaFast}`,
        `EMA rapide éloignée de la référence (${(delta * 100).toFixed(0)}% d'écart).`,
        "Vérifier que l'écart est intentionnel et soutenu par le backtest.", "monitor"));
    }
  }

  // EMA slow
  const emaSlow = Number(user.get("ema_slow"));
  if (Number.isFinite(emaSlow)) {
    const delta = Math.abs(emaSlow - ref.emaSlow) / ref.emaSlow;
    if (type === "momentum" && emaSlow > 50) {
      f.push(warn("ema_slow", `${emaSlow}`, `21-30`,
        "EMA lente très élevée pour du momentum — le filtre de tendance est trop strict.",
        "En momentum court terme, une EMA lente ≤ 30 suffit comme filtre directionnel.", "adjust"));
    } else if (delta > 0.6 && type !== "trend-following") {
      f.push(info("ema_slow", `${emaSlow}`, `${ref.emaSlow}`,
        `EMA lente significativement différente de la référence.`,
        "Impact direct sur la sensibilité du filtre de tendance.", "monitor"));
    }
  }

  // Stop loss
  const stop = Number(user.get("stop") ?? user.get("atr_stop") ?? user.get("stop_atr"));
  if (Number.isFinite(stop)) {
    if (stop < th.stopMinMult) {
      f.push(crit("stop / atr_stop", `${stop}`, `${th.stopMinMult.toFixed(1)}`,
        `Stop trop serré (${stop}×ATR < ${th.stopMinMult}×ATR) — risque de sorties prématurées.`,
        `Le mode ${th === MODE_THRESHOLDS.strict ? "strict" : th === MODE_THRESHOLDS.aggressive ? "agressif" : "équilibré"} recommande un stop ≥ ${th.stopMinMult}×ATR.`, "adjust"));
    } else if (stop > th.stopMaxMult) {
      f.push(info("stop / atr_stop", `${stop}`, `${th.stopMaxMult.toFixed(1)}`,
        `Stop large (${stop}×ATR > ${th.stopMaxMult}×ATR) — le risque par trade est élevé.`,
        "Vérifier que le sizing compense ce stop large.", "monitor"));
    }
  }

  // Take profit vs stop ratio
  const tp = Number(user.get("take_profit") ?? user.get("take_profit_atr"));
  if (Number.isFinite(stop) && Number.isFinite(tp) && tp <= stop) {
    f.push(warn("take_profit", `${tp}`, `> ${stop}`,
      "Take profit ≤ stop loss : ratio risque/rendement défavorable (< 1:1).",
      "Un take profit doit être supérieur au stop pour un ratio R:R positif.", "adjust"));
  }

  // Cooldown
  const cd = Number(user.get("cooldown_bars"));
  if (Number.isFinite(cd) && cd < th.cooldownMin) {
    f.push(warn("cooldown_bars", `${cd}`, `${th.cooldownMin}`,
      `Cooldown trop court (${cd} barres) — risque de ré-entrées précipitées.`,
      "Un cooldown plus long laisse le temps au signal de se confirmer.", "adjust"));
  }

  // Min confidence
  const minConf = Number(user.get("min_confidence"));
  if (Number.isFinite(minConf) && minConf < th.minConfidence) {
    f.push(warn("min_confidence", `${minConf}`, `${th.minConfidence}`,
      `Seuil de confiance très bas (${minConf} < ${th.minConfidence}) — accepte des signaux faibles.`,
      "Relever le seuil réduit le nombre de faux signaux.", "adjust"));
  }

  return f;
}

function checkCoherence(
  ctx: CopilotContext,
  ref: ResolvedConstants,
): CopilotFinding[] {
  const f: CopilotFinding[] = [];
  const mvp = MVP_PAIRS.find((p) => p.symbol === ctx.pair);

  // Paire hors périmètre MVP
  if (!mvp) {
    f.push(info("pair", ctx.pair, "périmètre MVP",
      "Cette paire ne fait pas partie du périmètre MVP. Liquidité et données non garanties.",
      "Les paires MVP sont validées pour la liquidité et la disponibilité des données.", "monitor"));
  }

  // Timeframe incohérent avec l'horizon
  if (ctx.horizon === "court" && ctx.timeframe.includes("d")) {
    f.push(warn("timeframe", ctx.timeframe, "15m–1h",
      "Timeframe journalier sur un horizon court : incohérent.",
      "L'horizon court nécessite des timeframes 15m–1h pour la réactivité.", "adjust"));
  }
  if (ctx.horizon === "long" && (ctx.timeframe.includes("m") && !ctx.timeframe.includes("h"))) {
    f.push(info("timeframe", ctx.timeframe, "4h–1d",
      "Timeframe très court pour du long terme — plus de bruit que de signal.",
      "L'horizon long gagne en robustesse sur des timeframes 4h ou daily.", "monitor"));
  }

  // Momentum sur USDC long terme
  if (ctx.type === "momentum" && ctx.pair.includes("USDC") && ctx.horizon === "long") {
    f.push(warn("type", ctx.type, "trend-following / ema-atr",
      "Momentum sur paire USDC long terme : la stabilité de l'USDC réduit les impulsions exploitables.",
      "Sur USDC long terme, privilégier le trend following ou l'EMA/ATR.", "adjust"));
  }

  // Trend following sur 15m
  if (ctx.type === "trend-following" && ctx.timeframe === "15m") {
    f.push(info("type", ctx.type, "momentum / breakout",
      "Trend following sur 15m génère beaucoup de bruit — les croisements d'EMA sont fréquents.",
      "Sur 15m, le momentum ou le breakout sont plus adaptés.", "monitor"));
  }

  return f;
}

function checkRiskParams(
  paramRec: Map<string, string>,
  th: typeof MODE_THRESHOLDS["balanced"],
  ctx: CopilotContext,
): CopilotFinding[] {
  const f: CopilotFinding[] = [];

  const riskPct = Number(paramRec.get("risk_per_trade_pct") ?? "1.0");
  if (Number.isFinite(riskPct) && riskPct > th.maxRiskPerTrade) {
    f.push(crit("risk_per_trade_pct", `${riskPct}`, `${th.maxRiskPerTrade}`,
      `Risque par trade (${riskPct}%) > seuil ${th.maxRiskPerTrade}% — trop agressif.`,
      `Réduire le risque par trade protège le capital sur une série de pertes.`, "adjust"));
  }

  const maxLev = Number(paramRec.get("max_leverage") ?? "3");
  if (Number.isFinite(maxLev) && maxLev > 5) {
    f.push(crit("max_leverage", `${maxLev}`, "≤ 5",
      "Levier > 5× : risque de liquidation rapide, notamment avec des stops ATR serrés.",
      "Réduire le levier améliore la robustesse sans sacrifier significativement le rendement.", "adjust"));
  }

  // Capital trop faible pour la paire
  if (ctx.capital < 500 && ctx.pair.startsWith("BTC")) {
    f.push(info("capital", `${ctx.capital} USD`, "≥ 3000 USD",
      "Capital très faible pour trader BTC — la taille de position sera microscopique.",
      "Sur BTC, un capital minimum de 3000 USD permet un sizing cohérent.", "monitor"));
  }

  return f;
}

// ====================================================================
// NIVEAU 2 — PROPOSITIONS
// ====================================================================

function checkRegimeAlignment(
  ctx: CopilotContext,
  ref: ResolvedConstants,
  th: typeof MODE_THRESHOLDS["balanced"],
): CopilotFinding[] {
  const f: CopilotFinding[] = [];
  if (!ctx.regime || ctx.regime === "neutral") return f;

  const paramRec = new Map(ctx.params.map((p) => [p.key, p.value.trim()]));
  const stop = Number(paramRec.get("stop") ?? paramRec.get("atr_stop") ?? paramRec.get("stop_atr") ?? 2);

  if (ctx.regime === "bull" && stop > 2.5) {
    f.push(info("stop", `${stop}`, "1.5–2.0",
      "Marché haussier : un stop trop large réduit le rendement. Resserrer à 1.5–2.0×ATR.",
      "En marché haussier, la volatilité est généralement plus faible et directionnelle.", "adjust"));
  }

  if (ctx.regime === "bear" && stop < 2.0) {
    f.push(crit("stop", `${stop}`, "2.5–3.0",
      "Marché baissier : stop trop serré. Élargir à 2.5–3.0×ATR pour éviter les stop-outs.",
      "En marché baissier, la volatilité augmente et les faux retournements sont fréquents.", "adjust"));
  }

  // Sizing selon régime
  const rp = Number(paramRec.get("risk_per_trade_pct") ?? "1.0");
  if (ctx.regime === "bull" && rp < 0.75) {
    f.push(info("risk_per_trade_pct", `${rp}`, "0.75–1.0",
      "Marché haussier : sizing conservateur. Possibilité d'augmenter légèrement le risque par trade.",
      "En tendance haussière confirmée, le risk/reward est favorable.", "monitor"));
  }
  if (ctx.regime === "bear" && rp > 0.75) {
    f.push(warn("risk_per_trade_pct", `${rp}`, "0.5",
      "Marché baissier : réduire le risque par trade à 0.5% pour protéger le capital.",
      "Les marchés baissiers sont plus erratiques et les faux signaux plus fréquents.", "adjust"));
  }

  return f;
}

function checkPerformance(
  ctx: CopilotContext,
  th: typeof MODE_THRESHOLDS["balanced"],
): CopilotFinding[] {
  const f: CopilotFinding[] = [];

  // Win rate — philosophie : « on peut être rentable dès 30–40 % de trades
  // gagnés, si le reward compense. » On juge l'espérance, pas le taux seul.
  if (ctx.winRate !== undefined && ctx.trades30d !== undefined) {
    const hasReward = ctx.avgWinPct !== undefined && ctx.avgLossPct !== undefined;

    if (hasReward) {
      const ex = expectancy({ winRatePct: ctx.winRate!, avgWinPct: ctx.avgWinPct!, avgLossPct: ctx.avgLossPct! });
      if (ex.positive) {
        f.push(info("win_rate", `${ctx.winRate!.toFixed(0)}%`, "—",
          `Espérance positive (${ex.expectancyPct.toFixed(2)} %/trade, PF ${ex.profitFactor === Infinity ? "∞" : ex.profitFactor.toFixed(2)}) — ${ex.note}`,
          "Un win rate modeste avec un risk/reward maîtrisé est rentable : la méthode privilégie la qualité du gain, pas la fréquence.", "keep"));
      } else if (ctx.trades30d >= 10) {
        f.push(crit("win_rate", `${ctx.winRate!.toFixed(1)}%`, "expectancy > 0",
          `Espérance négative (${ex.expectancyPct.toFixed(2)} %/trade) sur ${ctx.trades30d} trades — ${ex.note}`,
          "Améliorer le ratio récompense/risque (stop plus serré ou cible plus haute) avant de continuer.", "test"));
      }
    } else if (ctx.trades30d >= 10 && ctx.winRate < 35) {
      f.push(crit("win_rate", `${ctx.winRate.toFixed(1)}%`, "≥ 40%",
        `Win rate très bas (${ctx.winRate.toFixed(1)}%) sur ${ctx.trades30d} trades — sans donnée de reward, on ne peut pas valider l'espérance.`,
        "Envisager un backtest complémentaire ou une révision des paramètres d'entrée.", "test"));
    } else if (ctx.trades30d >= 10 && ctx.winRate < 45) {
      f.push(warn("win_rate", `${ctx.winRate.toFixed(1)}%`, "≥ 45%",
        "Win rate sous la moyenne — à surveiller.",
        "Vérifier si le profit factor compense le faible win rate.", "monitor"));
    }
  }

  // Drawdown
  if (ctx.maxDrawdown !== undefined) {
    if (ctx.maxDrawdown <= -20) {
      f.push(crit("max_drawdown", `${ctx.maxDrawdown.toFixed(1)}%`, "> -15%",
        `Drawdown excessif (${ctx.maxDrawdown.toFixed(1)}%) — le capital est en danger.`,
        "Désactiver ou réduire drastiquement l'exposition.", "disable"));
    } else if (ctx.maxDrawdown <= -12) {
      f.push(warn("max_drawdown", `${ctx.maxDrawdown.toFixed(1)}%`, "> -10%",
        "Drawdown élevé — approche du seuil critique.",
        "Réduire le sizing ou augmenter les stops.", "adjust"));
    }
  }

  // Trades insuffisants
  if (ctx.trades30d !== undefined && ctx.trades30d < 5) {
    f.push(info("trades_30d", `${ctx.trades30d}`, "≥ 10",
      "Moins de 5 trades en 30 jours — échantillon insuffisant pour juger la performance.",
      "Laisser la stratégie tourner en paper jusqu'à avoir ≥ 20 trades.", "monitor"));
  }

  // PnL négatif soutenu
  if (ctx.pnl30dPct !== undefined && ctx.pnl30dPct < -5) {
    f.push(warn("pnl_30d", `${ctx.pnl30dPct.toFixed(1)}%`, "> -3%",
      "PnL 30j négatif significatif — la stratégie perd de l'argent.",
      "Vérifier l'alignement avec le régime de marché et les paramètres de stop.", "adjust"));
  }

  return f;
}

// ====================================================================
// NIVEAU 2bis — GESTION DE LA MÉTHODE (Phase 7 — philosophie zen)
// ====================================================================

/**
 * Traduit l'état d'esprit du produit en observations actionnables :
 *   • 10–15 % de gain est un très bon score, 20–30 % un bonus de régime ;
 *   • le SL est recalculé pour couvrir à minima les pertes (breakeven) ;
 *   • on ne joue pas quand le marché est trop calme ;
 *   • on tempère l'euphorie et on reste sobre dans le pessimisme ;
 *   • si les signaux sont justes, la prise de risque est prioritaire —
 *     sauf indicateur bloquant.
 */
function checkManagement(
  ctx: CopilotContext,
  ref: ResolvedConstants,
  th: typeof MODE_THRESHOLDS["balanced"],
): CopilotFinding[] {
  const f: CopilotFinding[] = [];
  const mgmt = managementConfigFromParams(ctx.params);
  const regime = (ctx.regime && ctx.regime !== "transition") ? ctx.regime as "bull" | "bear" | "neutral" : "neutral";

  // 1. Cible de rendement réaliste (10–15 %, bonus 20–30 % en bull)
  const band = targetBand(ctx.regime);
  const paramRec = new Map(ctx.params.map((p) => [p.key, p.value.trim()]));
  const tpMult = Number(paramRec.get("take_profit") ?? paramRec.get("take_profit_atr") ?? 2);
  const atrPct = ctx.atrPct ?? 1.0;
  const impliedTpPct = Number.isFinite(tpMult) ? tpMult * atrPct : NaN;
  if (Number.isFinite(impliedTpPct) && impliedTpPct > band.good.maxPct && regime !== "bull") {
    f.push(info("take_profit", `${tpMult}×ATR (~${impliedTpPct.toFixed(1)} %)`, `${band.good.minPct}–${band.good.maxPct} %`,
      `Cible implicite ~${impliedTpPct.toFixed(1)} % au-delà de la bande ${band.good.minPct}–${band.good.maxPct} % : ${band.note}`,
      "Un gain de 10–15 % est un très bon score ; viser plus dans un marché non favorable use le buffer.", "monitor"));
  } else if (Number.isFinite(impliedTpPct) && impliedTpPct >= band.extended.minPct && regime === "bull") {
    f.push(info("take_profit", `${tpMult}×ATR (~${impliedTpPct.toFixed(1)} %)`, `${band.extended.minPct}–${band.extended.maxPct} %`,
      "Marché haussier : la cible étendue (20–30 %) est légitime — c'est un bonus de régime, pas une exigence.",
      "En bull confirmé, laisser courir le gain est raisonnable tant que le trailing protège.", "keep"));
  }

  // 2. Breakeven — « un SL recalculé pour couvrir à minima les pertes, c'est une victoire »
  const be = Number(paramRec.get("breakeven_after_r"));
  if (!Number.isFinite(be) || be <= 0) {
    f.push(info("breakeven_after_r", "non défini", `${mgmt.breakevenAfterR}R`,
      "Le stop n'est pas recalculé au point d'entrée après le premier R.",
      "Activer le breakeven (SL → entrée après 1R) transforme les trades gagnants en positions sans risque.", "adjust"));
  } else if (be <= mgmt.breakevenAfterR) {
    f.push(info("breakeven_after_r", `${be}R`, `≤ ${mgmt.breakevenAfterR}R`,
      describeStopManagement(be),
      "Couvrir à minima les pertes est la priorité : le gain n'existe que si le risque a d'abord été remboursé.", "keep"));
  }

  // 3. Marché calme — ne pas jouer, réduire la cadence (libérer le buffer)
  if (ctx.adx !== undefined && ctx.atrPct !== undefined) {
    const gate = calmMarketGate({ adx: ctx.adx, atrPct: ctx.atrPct, regime });
    if (!gate.tradable) {
      f.push(warn(
        "calm_market",
        `${gate.reason ?? "calme"}`,
        "attendre / ralentir",
        gate.reason ?? "Marché trop calme.",
        // Citation du financier : la doctrine absolue
        `« ${FINANCIER_QUOTE.text} » ` +
          `On ne joue pas un marché neutre : le buffer se repose, les frais s'épargnent, et la prochaine oscillation nous retrouve frais.`,
        "monitor",
      ));
    }
    const throttle = signalThrottle(regime, Number(paramRec.get("cooldown_bars") ?? 5));
    if (throttle.throttled) {
      f.push(info("cooldown_bars", `${paramRec.get("cooldown_bars") ?? 5}`, `${throttle.cooldownBars}`,
        throttle.reason ?? "",
        "Ralentir la recherche de signaux dans un marché non propice libère le buffer et réduit le bruit.", "adjust"));
    }
  }

  // 4. Euphorie — tempérer les signaux euphoriques
  const euCap = Number(paramRec.get("euphoria_cap_atr"));
  if (Number.isFinite(euCap) && ctx.regime === "bull" && (ctx.regimeConfidence ?? 0) >= 0.7) {
    f.push(info("euphoria_cap_atr", `${euCap}`, "actif",
      `Confiance élevée (${((ctx.regimeConfidence ?? 0) * 100).toFixed(0)} %) : penser au plafond d'extension (${euCap}×ATR) qui réduit la taille sur les signaux euphoriques.`,
      "Le dernier qui monte dans la fusée n'embarque pas tout le monde : la taille baisse, pas la conviction.", "keep"));
  }

  // 5. Prise de risque prioritaire si les signaux sont justes — sauf bloqueur
  if (regime === "bull" && (ctx.regimeConfidence ?? 0) >= 0.6) {
    const tpOk = Number.isFinite(impliedTpPct) && impliedTpPct >= band.good.minPct;
    f.push(info("risk_taking", "aligné", "maintenir",
      `Signaux alignés (confiance ${((ctx.regimeConfidence ?? 0) * 100).toFixed(0)} %) : la prise de risque est prioritaire tant qu'aucun indicateur bloquant ne contredit (Ichimoku, RSI, MACD, volume).`,
      "On ne réduit pas un trade juste par peur : on le laisse respirer jusqu'à son objectif, garde-fous actifs.", tpOk ? "keep" : "monitor"));
  }

  return f;
}

// ====================================================================
// NIVEAU 2ter — TIER ALIGNMENT (Phase 8 — petits porteurs)
// ====================================================================

/**
 * Vérifie que le sizing demandé respecte les bornes du tier investisseur.
 * Le tier est dérivé du capital si non fourni (capital < 250 USD → starter).
 *
 * Citation du financier :
 *   « On faisait de l'argent avec des bouts de papiers, mais la finance
 *     en vrai c'est très simple : quand ça monte, tu montes, quand ça
 *     descend, tu descends, quand c'est neutre, tu joues pas. »
 *
 * Le tier starter protège les petits porteurs sans leur demander d'y
 * connaître davantage : le sizing est borné, le levier plafonné.
 */
function checkTierAlignment(ctx: CopilotContext): CopilotFinding[] {
  const f: CopilotFinding[] = [];
  const computed = investorTierFromCapital(ctx.capital);
  const tier: InvestorTier = ctx.tier ?? computed.tier;
  const limits: TierLimits = TIER_LIMITS[tier];
  const riskPct = Number(
    (ctx.params.find((p) => p.key === "risk_per_trade_pct")?.value ?? "1.0"),
  );
  const cap = capForTier(ctx.capital, ctx.leverage, riskPct);

  // Investissement sous le minimum du tier : note informative (pas bloquant)
  if (cap.underMin) {
    f.push(info(
      "capital",
      `${ctx.capital} USD`,
      `≥ ${limits.minInvestment} USD (${limits.label})`,
      `Capital inférieur au minimum recommandé du tier ${limits.label} (${limits.minInvestment} USD). ` +
        `Vous pouvez quand même essayer en démo, mais avec un capital de ${limits.minInvestment} USD le sizing devient plus cohérent.`,
      `Le tier starter (≥ 100 USD) reste jouable : il limite le levier et le risque par trade pour compenser la taille modeste.`,
      "monitor",
    ));
  }

  if (ctx.leverage > limits.maxLeverage) {
    f.push(crit(
      "leverage",
      `${ctx.leverage}×`,
      `≤ ${limits.maxLeverage}×`,
      `Levier ${ctx.leverage}× dépasse la limite du tier ${limits.label} (${limits.maxLeverage}×).`,
      `Le tier plafonne le levier pour protéger le buffer : un levier plus élevé amplifierait les stop-outs.`,
      "adjust",
    ));
  } else if (ctx.leverage === limits.maxLeverage && tier !== "large") {
    f.push(info(
      "leverage",
      `${ctx.leverage}×`,
      `≤ ${limits.maxLeverage}×`,
      `Tier ${limits.label} : vous êtes au plafond de levier (${limits.maxLeverage}×). Considérez un sizing en capital plutôt qu'en levier.`,
      `Le plancher du tier suivant vous donnerait plus de marge sans augmenter le risque.`,
      "monitor",
    ));
  }

  if (Number.isFinite(riskPct) && riskPct > limits.maxRiskPerTradePct) {
    f.push(crit(
      "risk_per_trade_pct",
      `${riskPct.toFixed(2)} %`,
      `≤ ${limits.maxRiskPerTradePct.toFixed(2)} %`,
      `Risque par trade (${riskPct.toFixed(2)} %) dépasse le plafond du tier ${limits.label} (${limits.maxRiskPerTradePct.toFixed(2)} %).`,
      `Le cap du tier garantit qu'une série de pertes ne vide pas le buffer — c'est un garde-fou, pas une contrainte arbitraire.`,
      "adjust",
    ));
  }

  // Citation du financier — affirmation du tier si le capital est suffisant
  if (tier === "starter") {
    f.push(info(
      "tier",
      "starter",
      "small (≥ 250 USD)",
      `Capital de ${ctx.capital} USD : tier starter (mise en bouche). Vous appliquez la méthode avec un sizing calibré ; passez à ≥ ${TIER_LIMITS.small.minInvestment} USD pour débloquer le tier « petit porteur ».`,
      `Tout le monde commence petit : ce que le financier appelait « bouts de papiers » peut devenir un capital entier en gardant la même discipline.`,
      "keep",
    ));
  } else if (tier === "small") {
    f.push(info(
      "tier",
      "small",
      "standard (≥ 1 000 USD)",
      `Tier « petit porteur » (${ctx.capital} USD) : sizing 0,75 % / trade, levier 3× max, c'est la porte d'entrée officielle pour les investisseurs particuliers.`,
      `${FINANCIER_QUOTE.clientRule}`,
      "keep",
    ));
  }

  return f;
}

// ====================================================================
// NIVEAU 3 — SCORE & SANTÉ
// ====================================================================

function computeHealth(findings: CopilotFinding[]): StrategyHealth {
  const criticals = findings.filter((f) => f.severity === "critical").length;
  const warnings = findings.filter((f) => f.severity === "warning").length;

  if (criticals >= 3 || findings.some((f) => f.action === "disable")) return "disable";
  if (criticals >= 1 || warnings >= 4) return "correct";
  if (warnings >= 2) return "watch";
  return "valid";
}

function computeScore(findings: CopilotFinding[], health: StrategyHealth): number {
  const baseScore = health === "valid" ? 90 : health === "watch" ? 70 : health === "correct" ? 45 : 20;
  const penalties = findings.reduce((sum, f) => {
    if (f.severity === "critical") return sum + 15;
    if (f.severity === "warning") return sum + 5;
    return sum + 2;
  }, 0);
  return Math.max(0, Math.min(100, baseScore - penalties));
}

function buildSummary(
  health: StrategyHealth,
  score: number,
  findings: CopilotFinding[],
  ctx: CopilotContext,
): string {
  const critCount = findings.filter((f) => f.severity === "critical").length;
  const warnCount = findings.filter((f) => f.severity === "warning").length;
  const infoCount = findings.filter((f) => f.severity === "info").length;

  const healthLabel: Record<StrategyHealth, string> = {
    valid: "✅ Stratégie alignée — le calme est de mise",
    watch: "⚠️ À surveiller — la patience est une position",
    correct: "🔧 Corrections nécessaires — la sagesse exige d'agir",
    disable: "🛑 Désactivation — la constance l'emporte sur l'espoir",
  };

  // Citation du financier si le régime est neutre (silence) ou bull (présence)
  const regimeLine = ctx.regime === "neutral"
    ? `« Quand c'est neutre, on joue pas. » Le copilote recommande une pause jusqu'au prochain signal de direction.`
    : ctx.regime === "bull"
      ? `« Quand ça monte, tu montes. » Confiance ≥ ${((ctx.regimeConfidence ?? 0) * 100).toFixed(0)} % : la présence est légitime.`
      : ctx.regime === "bear"
        ? `« Quand ça descend, tu descends. » Sobriété requise : risque plafonné, stops élargis.`
        : ``;

  // Voie du Yogi : si le sentiment (metrics) est corrélé, on y va sans hésiter
  const yogiLine = health === "valid"
    ? "\n\nLe sentiment est corrélé par les metrics : la voie est claire. On y va, on n'hésite pas."
    : health === "watch"
      ? "\n\nLe doute est le commencement de la sagesse. Observez, ne forcez rien."
      : "";

  return [
    `${healthLabel[health]} — Score Copilot : ${score}/100`,
    `${ctx.strategyName} · ${ctx.pair} · ${ctx.timeframe} · mode ${ctx.mode}`,
    ctx.regime ? `Régime : ${ctx.regime} (confiance ${((ctx.regimeConfidence ?? 0) * 100).toFixed(0)}%)` : "",
    regimeLine,
    `${critCount} critique(s) · ${warnCount} avertissement(s) · ${infoCount} information(s)`,
    findings.length === 0 ? "Aucun problème détecté. Le marché parle, la stratégie écoute." : "",
    yogiLine,
  ].filter(Boolean).join("\n");
}

function buildRecommendedParams(
  current: StrategyParamValue[],
  findings: CopilotFinding[],
  ref: ResolvedConstants,
): StrategyParamValue[] {
  const result = new Map(current.map((p) => [p.key, p.value]));
  const adjustments = findings.filter((f) => f.action === "adjust" && f.paramKey && f.recommendedValue);

  for (const adj of adjustments) {
    if (adj.paramKey && adj.recommendedValue) {
      // Ne remplace que si le paramètre existe déjà
      if (result.has(adj.paramKey)) {
        result.set(adj.paramKey, adj.recommendedValue);
      }
    }
  }

  return Array.from(result.entries()).map(([key, value]) => ({ key, value }));
}

// ====================================================================
// HELPERS
// ====================================================================

function crit(
  paramKey: string, currentValue: string, recommendedValue: string,
  detail: string, rationale: string, action: CopilotFinding["action"],
): CopilotFinding {
  return {
    id: fid(), severity: "critical", category: "params",
    title: `${paramKey} : ${currentValue} → ${recommendedValue}`,
    detail, rationale, paramKey, currentValue, recommendedValue,
    confidence: 0.9, action,
  };
}

function warn(
  paramKey: string, currentValue: string, recommendedValue: string,
  detail: string, rationale: string, action: CopilotFinding["action"],
): CopilotFinding {
  return {
    id: fid(), severity: "warning", category: "params",
    title: `${paramKey} : ${currentValue} → ${recommendedValue}`,
    detail, rationale, paramKey, currentValue, recommendedValue,
    confidence: 0.75, action,
  };
}

function info(
  paramKey: string, currentValue: string, recommendedValue: string,
  detail: string, rationale: string, action: CopilotFinding["action"],
): CopilotFinding {
  return {
    id: fid(), severity: "info", category: "coherence",
    title: `${paramKey} : ${currentValue} → ${recommendedValue}`,
    detail, rationale, paramKey, currentValue, recommendedValue,
    confidence: 0.6, action,
  };
}
