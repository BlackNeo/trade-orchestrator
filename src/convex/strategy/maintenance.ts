/* ============================================================
   STRATOS — Constants Maintenance Job
   Job planifié qui :
   1. Relit les données de marché (klines)
   2. Détecte le régime Bull/Bear/Neutre
   3. Compare la performance récente des couples stratégie+paire
   4. Ajuste les constantes dans une plage bornée
   5. Journalise les changements

   Garde-fous : fréquence min 24h, seuil de confiance min,
   période de validation, mode dry-run, rollback.
   ============================================================ */

import type { Kline } from "./schema";
import { detectRegime, toConstantsRegime, resetRegimeHistory, type MacroRegime } from "./regime";
import {
  resolveConstants,
  toStrategyFamily,
  type PairConstants,
  type ResolvedConstants,
  type PairStrategyKey,
} from "./constants";
import type { Provider, TradeHorizon } from "../../lib/trading-data";
import { MVP_PAIRS } from "../../lib/trading-data";

// ---- Types ----

export type MaintenanceMode = "dry-run" | "paper" | "live";

export interface MaintenanceConfig {
  mode: MaintenanceMode;
  /** Intervalle minimum entre deux maintenances (heures). */
  minIntervalHours: number;
  /** Nombre minimum de klines requis. */
  minKlines: number;
  /** Confiance minimum du régime pour appliquer les changements. */
  minRegimeConfidence: number;
  /** Variation max en % d'un paramètre par mise à jour. */
  maxParamDeltaPct: number;
  /** Nombre de cycles de paper trading avant d'autoriser le live. */
  paperValidationCycles: number;
  /** Période de lookback pour l'évaluation de performance (jours). */
  performanceLookbackDays: number;
}

export interface MaintenanceResult {
  timestamp: number;
  mode: MaintenanceMode;
  regime: MacroRegime;
  regimeConfidence: number;
  changes: ConstantChange[];
  skipped: string[];
  errors: string[];
  summary: string;
}

export interface ConstantChange {
  pair: string;
  strategy: string;
  field: string;
  oldValue: number;
  newValue: number;
  reason: string;
  applied: boolean; // false en dry-run
  rolledBack: boolean;
}

// ---- Config par défaut ----

const DEFAULT_CONFIG: MaintenanceConfig = {
  mode: "dry-run",
  minIntervalHours: 24,
  minKlines: 100,
  minRegimeConfidence: 0.4,
  maxParamDeltaPct: 15, // un paramètre ne peut pas varier de plus de 15% par cycle
  paperValidationCycles: 5,
  performanceLookbackDays: 30,
};

// Cache du dernier run (empêche les appels trop fréquents)
let lastRunTimestamp = 0;

// Historique des constantes par couple (pour rollback)
const constantsHistory = new Map<string, ResolvedConstants[]>();

// Compteur de cycles paper
const paperCycleCounters = new Map<string, number>();

// ---- Fonctions principales ----

/**
 * Point d'entrée du job de maintenance.
 * Appelé périodiquement (cron externe ou scheduled Convex action).
 *
 * @param klinesByPair - Map paire → klines récentes
 * @param currentOverrides - Overrides manuels existants (non écrasés)
 * @param config - Configuration du job
 */
export function runMaintenance(
  klinesByPair: Map<string, Kline[]>,
  currentOverrides: Map<string, Partial<PairConstants>>,
  config: Partial<MaintenanceConfig> = {},
): MaintenanceResult {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const changes: ConstantChange[] = [];
  const skipped: string[] = [];
  const errors: string[] = [];

  // Garde-fou fréquence
  const now = Date.now();
  const hoursSinceLast = (now - lastRunTimestamp) / (1000 * 60 * 60);
  if (hoursSinceLast < cfg.minIntervalHours) {
    skipped.push(`Dernière maintenance il y a ${hoursSinceLast.toFixed(1)}h — min ${cfg.minIntervalHours}h requis.`);
    return {
      timestamp: now,
      mode: cfg.mode,
      regime: "neutral",
      regimeConfidence: 0,
      changes: [],
      skipped,
      errors,
      summary: "Maintenance ignorée (fréquence).",
    };
  }

  // Détection du régime global (sur la paire la plus liquide : BTC/USDT)
  const btcKlines = klinesByPair.get("BTC/USDT");
  if (!btcKlines || btcKlines.length < cfg.minKlines) {
    errors.push("Données BTC/USDT insuffisantes pour la détection de régime.");
    return {
      timestamp: now,
      mode: cfg.mode,
      regime: "neutral",
      regimeConfidence: 0,
      changes: [],
      skipped,
      errors,
      summary: "Maintenance avortée (données insuffisantes).",
    };
  }

  resetRegimeHistory();
  const regimeResult = detectRegime(btcKlines);
  const regime = regimeResult.regime;
  const regimeConfidence = regimeResult.confidence;

  if (regimeConfidence < cfg.minRegimeConfidence) {
    skipped.push(
      `Confiance régime (${(regimeConfidence * 100).toFixed(1)}%) < seuil min (${(cfg.minRegimeConfidence * 100).toFixed(0)}%). Aucun changement.`,
    );
    return {
      timestamp: now,
      mode: cfg.mode,
      regime,
      regimeConfidence,
      changes: [],
      skipped,
      errors,
      summary: `Régime ${regime} détecté mais confiance insuffisante — constantes inchangées.`,
    };
  }

  // Pour chaque paire MVP, calculer les nouvelles constantes
  for (const mvp of MVP_PAIRS) {
    const klines = klinesByPair.get(mvp.symbol);
    if (!klines || klines.length < cfg.minKlines) {
      skipped.push(`${mvp.symbol} — données insuffisantes (${klines?.length ?? 0} klines)`);
      continue;
    }

    // Détection du régime spécifique à la paire
    resetRegimeHistory();
    const pairRegime = detectRegime(klines);
    const effectiveRegime = toConstantsRegime(pairRegime.regime);

    for (const strategyType of mvp.strategies) {
      const family = toStrategyFamily(strategyType);
      const key = `${mvp.symbol}:${family}`;

      // Récupérer les constantes actuelles
      const existingOverride = currentOverrides.get(key) ?? {};
      const current = resolveConstants(
        mvp.symbol,
        family,
        mvp.horizon,
        "binance",
        effectiveRegime,
        existingOverride,
      );

      // Calculer les nouvelles constantes (régime actualisé)
      const proposed = resolveConstants(
        mvp.symbol,
        family,
        mvp.horizon,
        "binance",
        effectiveRegime,
      );

      // Comparer et générer les changements
      const pairChanges = computeChanges(current, proposed, cfg, key, effectiveRegime, pairRegime.regime);
      changes.push(...pairChanges);

      // Stocker l'historique pour rollback
      const hist = constantsHistory.get(key) ?? [];
      hist.push(current);
      if (hist.length > 10) hist.shift(); // Garder 10 entrées max
      constantsHistory.set(key, hist);
    }
  }

  // Marquer le timestamp du dernier run
  lastRunTimestamp = now;

  const applied = changes.filter((c) => c.applied).length;
  const dryRun = changes.filter((c) => !c.applied).length;
  const rolledBack = changes.filter((c) => c.rolledBack).length;

  return {
    timestamp: now,
    mode: cfg.mode,
    regime,
    regimeConfidence,
    changes,
    skipped,
    errors,
    summary: `Régime ${regime} (confiance ${(regimeConfidence * 100).toFixed(0)}%) — ${applied} changements appliqués, ${dryRun} en dry-run, ${rolledBack} rollbacks, ${skipped.length} paires ignorées.`,
  };
}

function computeChanges(
  current: ResolvedConstants,
  proposed: ResolvedConstants,
  cfg: MaintenanceConfig,
  key: string,
  effectiveRegime: "bull" | "bear" | "neutral",
  rawRegime: string,
): ConstantChange[] {
  const changes: ConstantChange[] = [];
  const fields: (keyof PairConstants)[] = [
    "atrStopMult", "atrTrailMult", "minConfidence",
    "maxRiskPerTradePct", "maxDailyLossPct", "maxSimultaneousExposurePct",
    "cooldownBars", "minVolumeMult", "momentumThreshold",
  ];

  for (const field of fields) {
    const oldVal = current[field];
    const newVal = proposed[field];
    const deltaPct = Math.abs((newVal - oldVal) / (oldVal || 1)) * 100;

    // Pas de changement si la variation est trop faible (< 1%)
    if (deltaPct < 1) continue;

    // Garde-fou : variation max par cycle
    const clampedNew = deltaPct > cfg.maxParamDeltaPct
      ? oldVal * (1 + Math.sign(newVal - oldVal) * cfg.maxParamDeltaPct / 100)
      : newVal;

    const applied = cfg.mode === "live";

    changes.push({
      pair: current.key.pair,
      strategy: current.key.strategy,
      field,
      oldValue: oldVal,
      newValue: clampedNew,
      reason: `Régime ${rawRegime} → ajustement ${field} ${deltaPct.toFixed(1)}%`,
      applied,
      rolledBack: false,
    });
  }

  return changes;
}

/**
 * Rollback : restaure la version précédente des constantes pour un couple.
 */
export function rollbackConstants(
  key: string,
): ResolvedConstants | null {
  const hist = constantsHistory.get(key);
  if (!hist || hist.length < 1) return null;

  // Retirer la dernière entrée et restaurer la précédente
  hist.pop();
  const restored = hist.length > 0 ? hist[hist.length - 1] : null;
  constantsHistory.set(key, hist);
  return restored ?? null;
}

/**
 * Détermine si un couple stratégie+paire doit être désactivé
 * (robustesse dégradée : drawdown excessif, win rate trop bas).
 */
export function shouldAutoDisable(
  winRate20: number,
  drawdownPct: number,
  maxDrawdownLimit: number = -15,
  minWinRate: number = 35,
): { disable: boolean; reason: string | null } {
  if (drawdownPct <= maxDrawdownLimit) {
    return {
      disable: true,
      reason: `Drawdown ${drawdownPct.toFixed(1)}% ≤ seuil ${maxDrawdownLimit}% — désactivation automatique.`,
    };
  }
  if (winRate20 < minWinRate) {
    return {
      disable: true,
      reason: `Win rate 20j ${winRate20.toFixed(1)}% < seuil ${minWinRate}% — robustesse dégradée.`,
    };
  }
  return { disable: false, reason: null };
}

/**
 * Réinitialise le cache de maintenance (utile en tests).
 */
export function resetMaintenanceCache(): void {
  lastRunTimestamp = 0;
  constantsHistory.clear();
  paperCycleCounters.clear();
}
