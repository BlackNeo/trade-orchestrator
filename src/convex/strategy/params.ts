/* ============================================================
   STRATOS — Parameter Schema & Validation
   Validation des paramètres de stratégie (bornes numériques,
   contraintes croisées) + garde-fous anti sur-optimizing.
   Pure TS — partagé backend (mutations) et frontend (formulaire).
   ============================================================ */

import { SWIFT_PRESETS, type StrategyType, type SwiftVariant } from "./schema";

export interface StrategyParamValue {
  key: string;
  value: string;
}

/**
 * Clés des indicateurs de confirmation récents (Swift Custom Améliorée) :
 * RSI zone pullback, MACD, Bollinger, Volume. Ce sont les éléments de
 * méthode masqués sous le seuil SENSITIVE_ACCESS (85).
 * Miroir serveur du flag `sensitive` de src/lib/trading-data.ts.
 */
export const SENSITIVE_PARAM_KEYS: ReadonlySet<string> = new Set([
  // RSI — filtre zone pullback
  "rsi_enabled",
  "rsi_period",
  "rsi_buy_min",
  "rsi_buy_max",
  "rsi_sell_min",
  "rsi_sell_max",
  // MACD — confirmation histogramme
  "macd_enabled",
  "macd_fast",
  "macd_slow",
  "macd_signal",
  // Bollinger — %B zone pullback
  "bollinger_enabled",
  "bb_period",
  "bb_mult",
  // Volume — confirmation
  "vol_confirm_enabled",
  "vol_confirm_mult",
  // Garde-fous profonds (Phase 7) — les réglages qui « lisent le marché » :
  // euphorie, marché calme. Réservés super_admin/god (85).
  "euphoria_cap_atr",
  "calm_adx_floor",
  "calm_atr_floor_pct",
]);

/**
 * Retire les paramètres sensibles d'une liste (redaction serveur, Phase 6).
 * Si `reveal` est vrai (methodAccess ≥ 85), la liste est rendue telle quelle.
 */
export function redactSensitiveParams(
  params: StrategyParamValue[],
  reveal: boolean,
): StrategyParamValue[] {
  if (reveal) return params;
  return params.filter((p) => !SENSITIVE_PARAM_KEYS.has(p.key));
}

export interface ParamValidation {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/** Bornes numériques acceptées par clé de paramètre. */
const PARAM_RULES: Record<string, { min: number; max: number; integer?: boolean }> = {
  // --- Swift Custom Enhanced — filtres de confirmation ---
  rsi_buy_min: { min: 10, max: 60 },
  rsi_buy_max: { min: 40, max: 80 },
  rsi_sell_min: { min: 30, max: 70 },
  rsi_sell_max: { min: 50, max: 90 },
  macd_fast: { min: 5, max: 50, integer: true },
  macd_slow: { min: 15, max: 100, integer: true },
  macd_signal: { min: 3, max: 20, integer: true },
  bb_period: { min: 5, max: 50, integer: true },
  bb_mult: { min: 1, max: 4 },
  vol_confirm_mult: { min: 0.5, max: 5 },
  // --- Garde-fous de gestion (Phase 7 — philosophie zen) ---
  breakeven_after_r: { min: 0.3, max: 3 },
  euphoria_cap_atr: { min: 1, max: 10 },
  calm_adx_floor: { min: 10, max: 40 },
  calm_atr_floor_pct: { min: 0.1, max: 3 },
  ichimoku_tenkan: { min: 2, max: 30, integer: true },
  ichimoku_kijun: { min: 5, max: 60, integer: true },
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
  // --- Swift Custom ---
  min_gap_atr: { min: 0.1, max: 3 },
  min_momentum_atr: { min: 0.2, max: 4 },
  vol_floor_pct: { min: 0.1, max: 5 },
  stop_atr: { min: 0.1, max: 10 },
  take_profit_atr: { min: 0.1, max: 15 },
  trail_activation_atr: { min: 0, max: 15 },
  trail_distance_atr: { min: 0, max: 10 },
  cooldown_bars: { min: 0, max: 200, integer: true },
  adx_min: { min: 0, max: 45 },
  risk_per_trade_pct: { min: 0.05, max: 5 },
  max_trades_day: { min: 1, max: 100, integer: true },
  max_leverage: { min: 1, max: 10, integer: true },
};

/** Clés enum (non numériques) autorisées. */
const ENUM_KEYS: Record<string, string[]> = {
  trend_filter: ["ema50", "adx", "aucun"],
  regime_filter: ["adx14>22", "adx14>25", "aucun"],
  variant: ["auto", "fast", "mid", "prudent", "ultra-short", "micro-scalp"],
  rsi_enabled: ["on", "off"],
  macd_enabled: ["on", "off"],
  bollinger_enabled: ["on", "off"],
  vol_confirm_enabled: ["on", "off"],
  ichimoku_enabled: ["on", "off"],
};

const REQUIRED_KEYS: Record<StrategyType, string[]> = {
  momentum: ["lookback", "seuil_momentum", "atr_stop", "take_profit"],
  "trend-following": ["ema_fast", "ema_slow", "stop"],
  breakout: ["range_lookback", "breakout_pct", "stop"],
  "ema-atr": ["ema_fast", "ema_slow", "atr_channel", "stop"],
  "swift-custom": ["variant", "ema_fast", "ema_slow", "min_gap_atr", "min_momentum_atr", "stop_atr", "cooldown_bars"],
  "swift-custom-enhanced": ["variant", "ema_fast", "ema_slow", "min_gap_atr", "min_momentum_atr", "stop_atr", "cooldown_bars"],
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

  const stop = Number(record.get("stop") ?? record.get("atr_stop") ?? record.get("stop_atr"));
  const tp = Number(record.get("take_profit") ?? record.get("take_profit_atr"));
  if (Number.isFinite(stop) && Number.isFinite(tp) && tp <= stop) {
    warnings.push("take_profit ≤ stop : ratio risque/rendement défavorable (< 1)");
  }

  // Swift Custom : bande de volatilité cohérente + cooldown minimal
  const volFloor = Number(record.get("vol_floor_pct"));
  const volCeiling = Number(record.get("vol_ceiling_pct"));
  if (
    Number.isFinite(volFloor) &&
    Number.isFinite(volCeiling) &&
    volFloor >= volCeiling
  ) {
    errors.push("vol_floor_pct doit être strictement inférieur à vol_ceiling_pct");
  }
  const cooldown = Number(record.get("cooldown_bars"));
  if (Number.isFinite(cooldown) && cooldown > 0 && cooldown < 3) {
    warnings.push(`cooldown_bars = ${cooldown} < 3 : ré-entrées possibles dès la barre suivante`);
  }
  const variant = record.get("variant");
  if (variant && variant !== "auto" && (SWIFT_PRESETS as Record<string, Record<string, string>>)[variant]) {
    const preset = (SWIFT_PRESETS as Record<string, Record<string, string>>)[variant];
    const pf = Number(record.get("ema_fast"));
    const ps = Number(record.get("ema_slow"));
    if (Number.isFinite(pf) && Math.abs(pf - Number(preset.ema_fast)) > 2) {
      warnings.push(`ema_fast (${pf}) éloigné du preset ${variant} (${preset.ema_fast}) : la cadence définit la réactivité`);
    }
    if (Number.isFinite(ps) && Math.abs(ps - Number(preset.ema_slow)) > 2) {
      warnings.push(`ema_slow (${ps}) éloigné du preset ${variant} (${preset.ema_slow})`);
    }
  }

  const lookback = Number(record.get("lookback") ?? record.get("range_lookback"));
  const emaFastWarmup = Number.isFinite(emaFast) ? emaFast : 0;
  if (Number.isFinite(lookback) && emaFastWarmup > 0 && lookback < emaFastWarmup) {
    warnings.push(`lookback (${lookback}) < ema_fast (${emaFastWarmup}) : le filtre de tendance domine le signal`);
  }

  // 4. Garde-fous anti sur-optimizing
  // Swift Custom : famille de presets structurés — pas de pénalité de complexité brute,
  // mais un avertissement si l'utilisateur s'écarte des réglages de la cadence.
  if (params.length > MAX_PARAMS && type !== "swift-custom") {
    warnings.push(`Complexité élevée (${params.length} paramètres > ${MAX_PARAMS}) : risque de sur-optimisation`);
  }
  if (type === "swift-custom") {
    const rp = Number(record.get("risk_per_trade_pct"));
    const cap = Number(record.get("max_leverage"));
    if (Number.isFinite(rp) && rp > 1.5) {
      warnings.push(`risk_per_trade_pct > 1.5 % : sizing agressif — 0.5–1 % recommandé`);
    }
    if (Number.isFinite(cap) && cap > 5) {
      warnings.push(`max_leverage > 5× : liquations rapides possibles sur les stops ATR serrés`);
    }
  }
  if (type === "momentum" && Number(record.get("seuil_momentum") ?? 0) < 0.3) {
    warnings.push("seuil_momentum très bas : signaux fréquents, sensibilité aux faux positifs");
  }
  if (type === "breakout" && Number(record.get("breakout_pct") ?? 0) < 0.15) {
    warnings.push("breakout_pct très bas : pseudo-breakouts fréquents");
  }

  // 5. Garde-fous de gestion (Phase 7 — philosophie zen)
  const breakeven = Number(record.get("breakeven_after_r"));
  if (Number.isFinite(breakeven) && breakeven > 2) {
    warnings.push(`breakeven_after_r = ${breakeven}R : le stop recalculé arrive tard — la plupart des trades redeviendront perdants.`);
  }
  if (Number.isFinite(breakeven) && breakeven > 0 && breakeven < 0.5) {
    warnings.push(`breakeven_after_r = ${breakeven}R : stop au point mort quasi immédiat — sorties prématurées probables.`);
  }
  const ichi = record.get("ichimoku_enabled");
  if (ichi === "on") {
    const tp = Number(record.get("take_profit") ?? record.get("take_profit_atr"));
    if (Number.isFinite(tp) && tp < 1.2) {
      warnings.push("Avec le filtre Ichimoku actif, un take profit < 1.2×ATR ne laisse pas assez d'air au nuage — cible 2×ATR et plus.");
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

/** Extrait les multiplicateurs de stop / take-profit / trailing depuis les paramètres. */
export function extractRiskMultipliers(params: StrategyParamValue[]) {
  const record = new Map(params.map((p) => [p.key, p.value.trim()]));
  return {
    stopMult: clamp(Number(record.get("stop") ?? record.get("atr_stop") ?? record.get("stop_atr") ?? 2), 0.1, 20),
    takeProfitMult: clamp(Number(record.get("take_profit") ?? record.get("take_profit_atr") ?? 3), 0.1, 30),
    trailingMult: clamp(Number(record.get("trailing_stop") ?? record.get("trail_distance_atr") ?? 0), 0, 20),
    trailActivationMult: clamp(Number(record.get("trail_activation_atr") ?? 0), 0, 20),
    variant: (record.get("variant") ?? "mid") as SwiftVariant,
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
