/* ============================================================
   STRATOS — Parameter Schema & Validation
   Validation des paramètres de stratégie (bornes numériques,
   contraintes croisées) + garde-fous anti sur-optimizing.
   Pure TS — partagé backend (mutations) et frontend (formulaire).
   ============================================================ */

import type { StrategyType } from "./schema";

export interface StrategyParamValue {
  key: string;
  value: string;
}

export interface ParamValidation {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/** Bornes numériques acceptées par clé de paramètre. */
const PARAM_RULES: Record<string, { min: number; max: number; integer?: boolean }> = {
  lookback: { min: 5, max: 200, integer: true },
  seuil_momentum: { min: 0.1, max: 5 },
  seuil_sortie: { min: 0.05, max: 2 },
  rsi_period: { min: 2, max: 50, integer: true },
  rsi_zone: { min: 1, max: 99 }, // "lo-hi"
  volume_mult: { min: 0.5, max: 5 },
  trend_filter: { min: 0, max: 0 }, // enum — non numérique
  atr_stop: { min: 0.1, max: 20 },
  take_profit: { min: 0.1, max: 30 },
  trailing_stop: { min: 0.1, max: 20 },
  ema_fast: { min: 2, max: 100, integer: true },
  ema_slow: { min: 10, max: 500, integer: true },
  adx_filter: { min: 10, max: 40 },
  regime_filter: { min: 0, max: 0 }, // enum
  stop: { min: 0.1, max: 20 },
  range_lookback: { min: 5, max: 200, integer: true },
  breakout_pct: { min: 0.05, max: 5 },
  filter_atr_min: { min: 0.05, max: 5 },
  atr_channel: { min: 0.1, max: 10 },
  vol_ceiling: { min: 0.5, max: 20 },
};

/** Clés enum (non numériques) autorisées. */
const ENUM_KEYS: Record<string, string[]> = {
  trend_filter: ["ema50", "adx", "aucun"],
  regime_filter: ["adx14>22", "adx14>25", "aucun"],
};

const REQUIRED_KEYS: Record<StrategyType, string[]> = {
  momentum: ["lookback", "seuil_momentum", "atr_stop", "take_profit"],
  "trend-following": ["ema_fast", "ema_slow", "stop"],
  breakout: ["range_lookback", "breakout_pct", "stop"],
  "ema-atr": ["ema_fast", "ema_slow", "atr_channel", "stop"],
};

const MAX_PARAMS = 12; // pénalité de complexité

export function validateStrategyParams(
  type: StrategyType,
  params: StrategyParamValue[],
): ParamValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  const record = new Map(params.map((p) => [p.key, p.value.trim()]));

  // 1. Clés requises
  for (const key of REQUIRED_KEYS[type] ?? []) {
    if (!record.has(key) || record.get(key) === "") {
      errors.push(`Paramètre requis manquant : ${key}`);
    }
  }

  // 2. Bornes numériques + enum
  for (const [key, raw] of record) {
    const rules = PARAM_RULES[key];
    if (rules && key !== "rsi_zone") {
      const num = Number(raw);
      if (raw === "" || Number.isNaN(num)) {
        errors.push(`« ${key} » doit être un nombre`);
        continue;
      }
      if (rules.integer && !Number.isInteger(num)) {
        errors.push(`« ${key} » doit être un entier`);
      }
      if (num < rules.min || num > rules.max) {
        errors.push(`« ${key} » hors bornes (${rules.min}–${rules.max})`);
      }
    } else if (ENUM_KEYS[key]) {
      if (!ENUM_KEYS[key].includes(raw)) {
        errors.push(`« ${key} » : valeur invalide (${ENUM_KEYS[key].join(" | ")})`);
      }
    } else if (key === "rsi_zone") {
      const [lo, hi] = raw.split("-").map(Number);
      if (![lo, hi].every((n) => Number.isFinite(n)) || lo >= hi || lo < 1 || hi > 99) {
        errors.push("rsi_zone doit être de la forme lo-hi (ex: 40-70)");
      }
    }
  }

  // 3. Contraintes croisées
  const emaFast = Number(record.get("ema_fast"));
  const emaSlow = Number(record.get("ema_slow"));
  if (Number.isFinite(emaFast) && Number.isFinite(emaSlow) && emaFast >= emaSlow) {
    errors.push("ema_fast doit être strictement inférieur à ema_slow");
  }

  const stop = Number(record.get("stop") ?? record.get("atr_stop"));
  const tp = Number(record.get("take_profit"));
  if (Number.isFinite(stop) && Number.isFinite(tp) && tp <= stop) {
    warnings.push("take_profit ≤ stop : ratio risque/rendement défavorable (< 1)");
  }

  const lookback = Number(record.get("lookback") ?? record.get("range_lookback"));
  const emaFastWarmup = Number.isFinite(emaFast) ? emaFast : 0;
  if (Number.isFinite(lookback) && emaFastWarmup > 0 && lookback < emaFastWarmup) {
    warnings.push(`lookback (${lookback}) < ema_fast (${emaFastWarmup}) : le filtre de tendance domine le signal`);
  }

  // 4. Garde-fous anti sur-optimizing
  if (params.length > MAX_PARAMS) {
    warnings.push(`Complexité élevée (${params.length} paramètres > ${MAX_PARAMS}) : risque de sur-optimisation`);
  }
  if (type === "momentum" && Number(record.get("seuil_momentum") ?? 0) < 0.3) {
    warnings.push("seuil_momentum très bas : signaux fréquents, sensibilité aux faux positifs");
  }
  if (type === "breakout" && Number(record.get("breakout_pct") ?? 0) < 0.15) {
    warnings.push("breakout_pct très bas : pseudo-breakouts fréquents");
  }

  return { valid: errors.length === 0, errors, warnings };
}

/** Extrait les multiplicateurs de stop / take-profit / trailing depuis les paramètres. */
export function extractRiskMultipliers(params: StrategyParamValue[]) {
  const record = new Map(params.map((p) => [p.key, p.value.trim()]));
  return {
    stopMult: clamp(Number(record.get("stop") ?? record.get("atr_stop") ?? 2), 0.1, 20),
    takeProfitMult: clamp(Number(record.get("take_profit") ?? 3), 0.1, 30),
    trailingMult: clamp(Number(record.get("trailing_stop") ?? 0), 0, 20),
  };
}

function clamp(n: number, min: number, max: number): number {
  if (Number.isNaN(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function paramsToRecord(params: StrategyParamValue[]): Record<string, string> {
  const record: Record<string, string> = {};
  for (const p of params) record[p.key] = p.value;
  return record;
}
