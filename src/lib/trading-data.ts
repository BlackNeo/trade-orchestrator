/* ============================================================
   STRATOS — trading data layer (simulation)
   Types + deterministic mock data for the console. Replace the
   arrays with Convex-backed queries when wiring real providers.
   ============================================================ */

export type Provider = "okx" | "binance";
export type StrategyType =
  | "momentum"
  | "trend-following"
  | "breakout"
  | "ema-atr"
  | "swift-custom"
  | "swift-custom-enhanced";
export type StrategyStatus = "running" | "paused" | "stopped" | "paper";
export type Side = "LONG" | "SHORT";
export type OrderStatus = "filled" | "open" | "canceled" | "rejected";
export type OrderType = "MARKET" | "LIMIT" | "STOP";
export type LogLevel = "INFO" | "SIGNAL" | "ORDER" | "RISK" | "ERROR";

/* ============================================================
   MVP — Pairs & Stratégies par horizon
   Règle : 2 stratégies max par paire.
   Fallback devise : USD direct > USDT > USDC
   ============================================================ */

/** Horizon de trading. */
export type TradeHorizon = "court" | "moyen" | "long";

/** Métadonnées d'une paire MVP. */
export interface MvpPair {
  symbol: string;       // "BTC/USDT"
  base: string;         // "BTC"
  quote: string;        // "USDT"
  horizon: TradeHorizon;
  /** Stratégies autorisées pour cette paire (max 2). */
  strategies: StrategyType[];
  /** Timeframe recommandé pour l'horizon. */
  recommendedTf: string;
  /** Rang de liquidité (1 = plus liquide). */
  liquidityRank: number;
  /** Paire de fallback si la devise primaire est indisponible. */
  fallback: string;
}

/** Shortlist officielle TAO — 3 horizons × 10 paires = 30 paires.
 *  Compatible Ichimoku : nuage au-dessus = config LONG, nuage en dessous = config SHORT. */
export const MVP_PAIRS: MvpPair[] = [
  // ========== COURT (15m / 1,3,10 / 1,4,12) — USDT, réactivité ==========
  { symbol: "BTC/USDT", base: "BTC", quote: "USDT", horizon: "court", strategies: ["swift-custom-enhanced", "momentum"], recommendedTf: "15m", liquidityRank: 1, fallback: "BTC/USDC" },
  { symbol: "ETH/USDT", base: "ETH", quote: "USDT", horizon: "court", strategies: ["swift-custom-enhanced", "breakout"], recommendedTf: "15m", liquidityRank: 2, fallback: "ETH/USDC" },
  { symbol: "SOL/USDT", base: "SOL", quote: "USDT", horizon: "court", strategies: ["swift-custom-enhanced", "ema-atr"], recommendedTf: "15m", liquidityRank: 3, fallback: "SOL/USDC" },
  { symbol: "DOGE/USDT", base: "DOGE", quote: "USDT", horizon: "court", strategies: ["momentum", "ema-atr"], recommendedTf: "15m", liquidityRank: 4, fallback: "DOGE/USDC" },
  { symbol: "LINK/USDT", base: "LINK", quote: "USDT", horizon: "court", strategies: ["breakout", "momentum"], recommendedTf: "15m", liquidityRank: 5, fallback: "LINK/USDC" },
  { symbol: "MATIC/USDT", base: "MATIC", quote: "USDT", horizon: "court", strategies: ["breakout", "ema-atr"], recommendedTf: "15m", liquidityRank: 6, fallback: "MATIC/USDC" },
  { symbol: "ARB/USDT", base: "ARB", quote: "USDT", horizon: "court", strategies: ["momentum", "ema-atr"], recommendedTf: "15m", liquidityRank: 7, fallback: "ARB/USDC" },
  { symbol: "OP/USDT", base: "OP", quote: "USDT", horizon: "court", strategies: ["breakout", "momentum"], recommendedTf: "15m", liquidityRank: 8, fallback: "OP/USDC" },
  { symbol: "SUI/USDT", base: "SUI", quote: "USDT", horizon: "court", strategies: ["swift-custom-enhanced", "breakout"], recommendedTf: "15m", liquidityRank: 9, fallback: "SUI/USDC" },
  { symbol: "APT/USDT", base: "APT", quote: "USDT", horizon: "court", strategies: ["momentum", "ema-atr"], recommendedTf: "15m", liquidityRank: 10, fallback: "APT/USDC" },
  // ========== MOYEN (1h / 4h) — USDT, confirmation ==========
  { symbol: "XRP/USDT", base: "XRP", quote: "USDT", horizon: "moyen", strategies: ["trend-following", "breakout"], recommendedTf: "1h", liquidityRank: 4, fallback: "XRP/USDC" },
  { symbol: "ADA/USDT", base: "ADA", quote: "USDT", horizon: "moyen", strategies: ["trend-following", "breakout"], recommendedTf: "1h", liquidityRank: 5, fallback: "ADA/USDC" },
  { symbol: "AVAX/USDT", base: "AVAX", quote: "USDT", horizon: "moyen", strategies: ["trend-following", "breakout"], recommendedTf: "1h", liquidityRank: 6, fallback: "AVAX/USDC" },
  { symbol: "DOT/USDT", base: "DOT", quote: "USDT", horizon: "moyen", strategies: ["trend-following", "ema-atr"], recommendedTf: "1h", liquidityRank: 7, fallback: "DOT/USDC" },
  { symbol: "LTC/USDT", base: "LTC", quote: "USDT", horizon: "moyen", strategies: ["trend-following", "breakout"], recommendedTf: "1h", liquidityRank: 8, fallback: "LTC/USDC" },
  { symbol: "ATOM/USDT", base: "ATOM", quote: "USDT", horizon: "moyen", strategies: ["breakout", "ema-atr"], recommendedTf: "1h", liquidityRank: 9, fallback: "ATOM/USDC" },
  { symbol: "NEAR/USDT", base: "NEAR", quote: "USDT", horizon: "moyen", strategies: ["trend-following", "ema-atr"], recommendedTf: "1h", liquidityRank: 10, fallback: "NEAR/USDC" },
  { symbol: "FIL/USDT", base: "FIL", quote: "USDT", horizon: "moyen", strategies: ["breakout", "trend-following"], recommendedTf: "1h", liquidityRank: 11, fallback: "FIL/USDC" },
  { symbol: "INJ/USDT", base: "INJ", quote: "USDT", horizon: "moyen", strategies: ["momentum", "ema-atr"], recommendedTf: "1h", liquidityRank: 12, fallback: "INJ/USDC" },
  { symbol: "TIA/USDT", base: "TIA", quote: "USDT", horizon: "moyen", strategies: ["breakout", "ema-atr"], recommendedTf: "1h", liquidityRank: 13, fallback: "TIA/USDC" },
  // ========== LONG (4h / 1d) — USDC, robustesse ==========
  { symbol: "BTC/USDC", base: "BTC", quote: "USDC", horizon: "long", strategies: ["trend-following", "swift-custom-enhanced"], recommendedTf: "4h", liquidityRank: 1, fallback: "BTC/USDT" },
  { symbol: "ETH/USDC", base: "ETH", quote: "USDC", horizon: "long", strategies: ["trend-following", "ema-atr"], recommendedTf: "4h", liquidityRank: 2, fallback: "ETH/USDT" },
  { symbol: "SOL/USDC", base: "SOL", quote: "USDC", horizon: "long", strategies: ["trend-following", "swift-custom-enhanced"], recommendedTf: "4h", liquidityRank: 3, fallback: "SOL/USDT" },
  { symbol: "BNB/USDC", base: "BNB", quote: "USDC", horizon: "long", strategies: ["trend-following", "ema-atr"], recommendedTf: "4h", liquidityRank: 4, fallback: "BNB/USDT" },
  { symbol: "XRP/USDC", base: "XRP", quote: "USDC", horizon: "long", strategies: ["trend-following", "breakout"], recommendedTf: "4h", liquidityRank: 5, fallback: "XRP/USDT" },
  { symbol: "ADA/USDC", base: "ADA", quote: "USDC", horizon: "long", strategies: ["trend-following", "ema-atr"], recommendedTf: "4h", liquidityRank: 6, fallback: "ADA/USDT" },
  { symbol: "AVAX/USDC", base: "AVAX", quote: "USDC", horizon: "long", strategies: ["trend-following", "ema-atr"], recommendedTf: "4h", liquidityRank: 7, fallback: "AVAX/USDT" },
  { symbol: "DOT/USDC", base: "DOT", quote: "USDC", horizon: "long", strategies: ["trend-following", "breakout"], recommendedTf: "4h", liquidityRank: 8, fallback: "DOT/USDT" },
  { symbol: "LINK/USDC", base: "LINK", quote: "USDC", horizon: "long", strategies: ["trend-following", "ema-atr"], recommendedTf: "4h", liquidityRank: 9, fallback: "LINK/USDT" },
  { symbol: "MATIC/USDC", base: "MATIC", quote: "USDC", horizon: "long", strategies: ["trend-following", "breakout"], recommendedTf: "4h", liquidityRank: 10, fallback: "MATIC/USDT" },
];

/** Labels des horizons. */
export const HORIZON_LABEL: Record<TradeHorizon, string> = {
  court: "Court terme",
  moyen: "Moyen terme",
  long: "Long terme",
};

/**
 * Résolution du fallback devise.
 * Priorité : USD direct > USDT > USDC sur Binance.
 * En pratique USD direct n'est pas disponible sur Binance spot,
 * donc USDT est le premier choix pour court/moyen, USDC pour long.
 */
export function resolveQuoteForProvider(
  base: string,
  horizon: TradeHorizon,
  _provider: Provider,
): string {
  // Pour le long terme on préfère USDC (stablecoin plus régulée, moins de dépeg risk)
  if (horizon === "long") return "USDC";
  // Court et moyen → USDT (liquidité maximale)
  return "USDT";
}

/** Filtre les paires MVP par horizon. */
export function getMvpPairsByHorizon(horizon: TradeHorizon): MvpPair[] {
  return MVP_PAIRS.filter((p) => p.horizon === horizon).sort((a, b) => a.liquidityRank - b.liquidityRank);
}

/** Vérifie si une paire appartient au périmètre MVP. */
export function isMvpPair(symbol: string): boolean {
  return MVP_PAIRS.some((p) => p.symbol === symbol);
}

/** Retourne les métadonnées MVP pour une paire, ou null. */
export function getMvpPairMeta(symbol: string): MvpPair | null {
  return MVP_PAIRS.find((p) => p.symbol === symbol) ?? null;
}

/** Génère les stratégies pré-semées pour le MVP. */
export function generateMvpSeedStrategies(): Array<{
  name: string;
  type: StrategyType;
  provider: Provider;
  pair: string;
  timeframe: string;
  status: StrategyStatus;
  mode: "paper" | "live";
  capital: number;
  leverage: number;
  params: Array<{ key: string; value: string }>;
}> {
  const result: Array<{
    name: string;
    type: StrategyType;
    provider: Provider;
    pair: string;
    timeframe: string;
    status: StrategyStatus;
    mode: "paper" | "live";
    capital: number;
    leverage: number;
    params: Array<{ key: string; value: string }>;
  }> = [];

  for (const pair of MVP_PAIRS) {
    for (const st of pair.strategies) {
      const params = defaultParamsFor(st);
      result.push({
        name: `${st}-${pair.base.toLowerCase()}${pair.quote.toLowerCase()}-${pair.recommendedTf}`,
        type: st,
        provider: "binance",
        pair: pair.symbol,
        timeframe: pair.recommendedTf,
        status: "paper",
        mode: "paper",
        capital: pair.horizon === "long" ? 30000 : pair.horizon === "moyen" ? 15000 : 10000,
        leverage: pair.horizon === "long" ? 2 : 3,
        params,
      });
    }
  }

  return result;
}

export const STRATEGY_TYPE_LABEL: Record<StrategyType, string> = {
  momentum: "Momentum",
  "trend-following": "Trend following",
  breakout: "Breakout",
  "ema-atr": "EMA / ATR",
  "swift-custom": "Swift Custom",
  "swift-custom-enhanced": "Swift Custom Améliorée",
};

export const PROVIDER_LABEL: Record<Provider, string> = {
  okx: "OKX",
  binance: "Binance",
};

/* ---------- Strategies ---------- */

export interface StrategyParam {
  key: string;
  value: string;
}

/* ---------- Strategy param schema (per type) ---------- */

/**
 * Définition d'un champ de paramètre exposé dans le formulaire de création.
 * `type` détermine le rendu : champ libre (text/number) ou sélecteur.
 */
export interface StrategyParamField {
  key: string;
  label: string;
  default: string;
  hint?: string;
  type?: "text" | "number" | "select";
  options?: string[];
  /**
   * Champ interne non exposé dans le formulaire public (propriété
   * intellectuelle de la méthode — les valeurs restent appliquées via
   * les defaults backend, mais ne sont pas modifiables dans l'UI).
   */
  hidden?: boolean;
  /**
   * Phase 4 — champ sensible : masqué sous le seuil SENSITIVE_ACCESS (85),
   * visible uniquement pour super_admin et god (indicateurs de confirmation
   * récents : RSI/MACD/Bollinger/Volume de la Swift Custom Améliorée).
   */
  sensitive?: boolean;
  /**
   * Phase 7 — garde-fou de gestion : visible dès GUARDRAIL_ACCESS (55,
   * master). Le Master garde la main sur la philosophie (Ichimoku,
   * breakeven) ; les profondeurs qui « lisent le marché » restent 85+.
   */
  guardrail?: boolean;
}

/**
 * Champs de paramètres exposés à l'utilisateur pour chaque approche.
 * Aligne le formulaire de création sur la logique métier documentée :
 * momentum → seuils momentum/RSI/volume ; trend → EMA rapide/lente + ADX ;
 * breakout → lookback de range + volume ; ema-atr → canal ATR + plafond volatilité.
 */
export const STRATEGY_PARAM_FIELDS: Record<StrategyType, StrategyParamField[]> = {
  momentum: [
    { key: "lookback", label: "lookback", default: "14", hint: "barres", type: "number" },
    { key: "seuil_momentum", label: "seuil_momentum", default: "0.8", hint: "% min", type: "number" },
    { key: "seuil_sortie", label: "seuil_sortie", default: "0.2", hint: "% sortie", type: "number" },
    { key: "rsi_period", label: "rsi_period", default: "14", type: "number" },
    { key: "rsi_zone", label: "rsi_zone", default: "40-70", hint: "bande autorisée" },
    { key: "volume_mult", label: "volume_mult", default: "1.2", hint: "× moy. volume(20)", type: "number" },
    { key: "trend_filter", label: "trend_filter", default: "ema50", type: "select", options: ["ema50", "adx", "aucun"] },
    { key: "atr_stop", label: "atr_stop", default: "2.0", hint: "× ATR(14)", type: "number" },
    { key: "take_profit", label: "take_profit", default: "3.5", hint: "× ATR(14)", type: "number" },
  ],
  "trend-following": [
    { key: "ema_fast", label: "ema_fast", default: "50", type: "number" },
    { key: "ema_slow", label: "ema_slow", default: "200", type: "number" },
    { key: "adx_filter", label: "adx_filter", default: "25", hint: "ADX(14) min", type: "number" },
    { key: "regime_filter", label: "regime_filter", default: "adx14>22", type: "select", options: ["adx14>22", "adx14>25", "aucun"] },
    { key: "stop", label: "stop", default: "3.0", hint: "× ATR(14)", type: "number" },
    { key: "trailing_stop", label: "trailing_stop", default: "2.5", hint: "× ATR(14)", type: "number" },
  ],
  breakout: [
    { key: "range_lookback", label: "range_lookback", default: "20", hint: "barres", type: "number" },
    { key: "breakout_pct", label: "breakout_pct", default: "0.35", hint: "% au-delà extrême", type: "number" },
    { key: "volume_mult", label: "volume_mult", default: "1.5", hint: "× moy. volume(20)", type: "number" },
    { key: "stop", label: "stop", default: "0.9", hint: "× ATR(14)", type: "number" },
    { key: "filter_atr_min", label: "filter_atr_min", default: "0.3", hint: "% du prix", type: "number" },
  ],
  "ema-atr": [
    { key: "ema_fast", label: "ema_fast", default: "9", type: "number" },
    { key: "ema_slow", label: "ema_slow", default: "21", type: "number" },
    { key: "atr_channel", label: "atr_channel", default: "1.5", hint: "× ATR(14)", type: "number" },
    { key: "take_profit", label: "take_profit", default: "2.2", hint: "× ATR(14)", type: "number" },
    { key: "stop", label: "stop", default: "1.8", hint: "× ATR(14)", type: "number" },
    { key: "vol_ceiling", label: "vol_ceiling", default: "6.0", hint: "ATR % max", type: "number" },
  ],
  "swift-custom": [
    { key: "variant", label: "variant", default: "mid", type: "select", options: ["auto", "micro-scalp", "ultra-short", "fast", "mid", "prudent"], hint: "auto = sélecteur de régime" },
    { key: "ema_fast", label: "ema_fast", default: "7", hint: "rapide", type: "number" },
    { key: "ema_slow", label: "ema_slow", default: "20", hint: "lente", type: "number" },
    { key: "min_gap_atr", label: "min_gap_atr", default: "0.4", hint: "écart EMA min (×ATR)", type: "number" },
    { key: "min_momentum_atr", label: "min_momentum_atr", default: "0.7", hint: "prix vs EMA rapide (×ATR)", type: "number" },
    { key: "vol_floor_pct", label: "vol_floor_pct", default: "0.5", hint: "ATR % min", type: "number" },
    { key: "vol_ceiling_pct", label: "vol_ceiling_pct", default: "4.5", hint: "ATR % max", type: "number" },
    { key: "stop_atr", label: "stop_atr", default: "1.0", hint: "× ATR(14)", type: "number" },
    { key: "take_profit_atr", label: "take_profit_atr", default: "2.0", hint: "× ATR(14)", type: "number" },
    { key: "trail_activation_atr", label: "trail_activation_atr", default: "2.0", hint: "× ATR(14)", type: "number" },
    { key: "trail_distance_atr", label: "trail_distance_atr", default: "1.2", hint: "× ATR(14)", type: "number" },
    { key: "cooldown_bars", label: "cooldown_bars", default: "5", hint: "barres sans ré-entrée", type: "number" },
    { key: "adx_min", label: "adx_min", default: "18", hint: "0 = désactivé", type: "number" },
    { key: "volume_mult", label: "volume_mult", default: "1.2", hint: "0 = désactivé", type: "number" },
    { key: "risk_per_trade_pct", label: "risk_per_trade_pct", default: "0.75", hint: "% capital par trade", type: "number" },
    { key: "max_trades_day", label: "max_trades_day", default: "12", type: "number" },
    { key: "max_leverage", label: "max_leverage", default: "3", type: "number" },
  ],
  "swift-custom-enhanced": [
    { key: "variant", label: "variant", default: "mid", type: "select", options: ["auto", "micro-scalp", "ultra-short", "fast", "mid", "prudent"], hint: "auto = sélecteur de régime" },
    { key: "ema_fast", label: "ema_fast", default: "7", hint: "rapide", type: "number" },
    { key: "ema_slow", label: "ema_slow", default: "20", hint: "lente", type: "number" },
    { key: "min_gap_atr", label: "min_gap_atr", default: "0.4", hint: "écart EMA min (×ATR)", type: "number" },
    { key: "min_momentum_atr", label: "min_momentum_atr", default: "0.7", hint: "prix vs EMA rapide (×ATR)", type: "number" },
    { key: "vol_floor_pct", label: "vol_floor_pct", default: "0.5", hint: "ATR % min", type: "number" },
    { key: "vol_ceiling_pct", label: "vol_ceiling_pct", default: "4.5", hint: "ATR % max", type: "number" },
    { key: "stop_atr", label: "stop_atr", default: "1.0", hint: "× ATR(14)", type: "number" },
    { key: "take_profit_atr", label: "take_profit_atr", default: "2.0", hint: "× ATR(14)", type: "number" },
    { key: "trail_activation_atr", label: "trail_activation_atr", default: "2.0", hint: "× ATR(14)", type: "number" },
    { key: "trail_distance_atr", label: "trail_distance_atr", default: "1.2", hint: "× ATR(14)", type: "number" },
    { key: "cooldown_bars", label: "cooldown_bars", default: "5", hint: "barres sans ré-entrée", type: "number" },
    { key: "adx_min", label: "adx_min", default: "18", hint: "0 = désactivé", type: "number" },
    { key: "volume_mult", label: "volume_mult", default: "1.2", hint: "0 = désactivé", type: "number" },
    { key: "risk_per_trade_pct", label: "risk_per_trade_pct", default: "0.75", hint: "% capital par trade", type: "number" },
    { key: "max_trades_day", label: "max_trades_day", default: "12", type: "number" },
    { key: "max_leverage", label: "max_leverage", default: "3", type: "number" },
    // Filtres de confirmation (spécifiques à l'enhanced) — Phase 4 :
    // sensibles, réservés à super_admin/god (seuil SENSITIVE_ACCESS = 85).
    // Les valeurs par défaut restent appliquées par le moteur backend.
    { key: "rsi_enabled", label: "RSI filtre", default: "on", type: "select", options: ["on", "off"], hint: "filtre zone pullback", sensitive: true },
    { key: "rsi_period", label: "rsi_period", default: "14", type: "number", sensitive: true },
    { key: "rsi_buy_min", label: "RSI buy min", default: "30", hint: "zone pullback LONG", type: "number", sensitive: true },
    { key: "rsi_buy_max", label: "RSI buy max", default: "55", hint: "zone pullback LONG", type: "number", sensitive: true },
    { key: "rsi_sell_min", label: "RSI sell min", default: "45", hint: "zone SHORT", type: "number", sensitive: true },
    { key: "rsi_sell_max", label: "RSI sell max", default: "70", hint: "zone SHORT", type: "number", sensitive: true },
    { key: "macd_enabled", label: "MACD filtre", default: "on", type: "select", options: ["on", "off"], hint: "confirmation histogramme", sensitive: true },
    { key: "macd_fast", label: "MACD fast", default: "12", type: "number", sensitive: true },
    { key: "macd_slow", label: "MACD slow", default: "26", type: "number", sensitive: true },
    { key: "macd_signal", label: "MACD signal", default: "9", type: "number", sensitive: true },
    { key: "bollinger_enabled", label: "Bollinger filtre", default: "on", type: "select", options: ["on", "off"], hint: "%B zone pullback", sensitive: true },
    { key: "bb_period", label: "BB period", default: "20", type: "number", sensitive: true },
    { key: "bb_mult", label: "BB multiplier", default: "2.0", type: "number", sensitive: true },
    { key: "vol_confirm_enabled", label: "Volume filtre", default: "on", type: "select", options: ["on", "off"], hint: "confirmation volume", sensitive: true },
    { key: "vol_confirm_mult", label: "Vol confirm mult", default: "1.2", hint: "× moy. volume(20)", type: "number", sensitive: true },
    // ---- Garde-fous de gestion (Phase 7 — philosophie zen) ----
    // « Le but n'est pas d'aller vite : c'est d'aller loin. »
    //   guardrail → visible dès 55 (master customise la philosophie)
    //   sensitive → réservé 85+ (les garde-fous qui lisent le marché)
    { key: "ichimoku_enabled", label: "Ichimoku (nuage)", default: "on", type: "select", options: ["on", "off"], hint: "LONG au-dessus / SHORT sous le nuage", guardrail: true },
    { key: "breakeven_after_r", label: "breakeven_after_r", default: "1.0", hint: "SL → entrée après 1R (couvrir les pertes)", type: "number", guardrail: true },
    { key: "euphoria_cap_atr", label: "euphoria_cap_atr", default: "3.5", hint: "×ATR vs EMA rapide — taille réduite au-delà", type: "number", sensitive: true },
    { key: "calm_adx_floor", label: "calm_adx_floor", default: "20", hint: "ADX min — pas de trade sans direction", type: "number", sensitive: true },
    { key: "calm_atr_floor_pct", label: "calm_atr_floor_pct", default: "0.4", hint: "ATR % min — pas de trade en volatilité morte", type: "number", sensitive: true },
  ],
};

/** Valeurs par défaut d'une approche sous forme de paires key/value.
 *  Inclut les champs cachés (defaults backend) — seule l'UI les masque. */
export function defaultParamsFor(type: StrategyType): StrategyParam[] {
  return STRATEGY_PARAM_FIELDS[type].map((f) => ({ key: f.key, value: f.default }));
}

/**
 * Champs visibles dans le formulaire public.
 * Exclut toujours les champs `hidden`. Les champs `guardrail` (garde-fous,
 * Phase 7) ne sont montrés qu'à partir du seuil 55 (master) via
 * `revealGuardrails` ; les champs `sensitive` (indicateurs de confirmation,
 * Phase 4) uniquement à 85+ via `revealSensitive`.
 * Progressive disclosure : moins on a de droits, moins on voit de méthode.
 */
export function visibleParamFields(
  type: StrategyType,
  opts?: { revealSensitive?: boolean; revealGuardrails?: boolean },
): StrategyParamField[] {
  return STRATEGY_PARAM_FIELDS[type].filter(
    (f) =>
      !f.hidden &&
      (!f.guardrail || opts?.revealGuardrails === true) &&
      (!f.sensitive || opts?.revealSensitive === true),
  );
}

export interface Strategy {
  id: string;
  name: string;
  type: StrategyType;
  provider: Provider;
  pair: string;
  timeframe: string;
  status: StrategyStatus;
  capital: number;
  pnl24h: number;
  pnl30d: number;
  winRate: number;
  sharpe: number;
  maxDrawdown: number;
  trades30d: number;
  params: StrategyParam[];
}

export const STRATEGIES: Strategy[] = [
  // ---- Court terme — USDT ----
  {
    id: "strat-mom-btc",
    name: "momentum-btcusdt-15m",
    type: "momentum",
    provider: "binance",
    pair: "BTC/USDT",
    timeframe: "15m",
    status: "paper",
    capital: 15000,
    pnl24h: 0,
    pnl30d: 0,
    winRate: 0,
    sharpe: 0,
    maxDrawdown: 0,
    trades30d: 0,
    params: [
      { key: "lookback", value: "12" },
      { key: "seuil_momentum", value: "0.5" },
      { key: "seuil_sortie", value: "0.15" },
      { key: "rsi_period", value: "10" },
      { key: "rsi_zone", value: "35-70" },
      { key: "volume_mult", value: "1.1" },
      { key: "trend_filter", value: "ema50" },
      { key: "atr_stop", value: "1.5" },
      { key: "take_profit", value: "2.5" },
    ],
  },
  {
    id: "strat-ea-btc",
    name: "ema-atr-btcusdt-15m",
    type: "ema-atr",
    provider: "binance",
    pair: "BTC/USDT",
    timeframe: "15m",
    status: "paper",
    capital: 15000,
    pnl24h: 0,
    pnl30d: 0,
    winRate: 0,
    sharpe: 0,
    maxDrawdown: 0,
    trades30d: 0,
    params: [
      { key: "ema_fast", value: "7" },
      { key: "ema_slow", value: "18" },
      { key: "atr_channel", value: "1.2" },
      { key: "take_profit", value: "2.0" },
      { key: "stop", value: "1.5" },
      { key: "vol_ceiling", value: "5.0" },
    ],
  },
  // Court — ETH/USDT
  {
    id: "strat-bo-eth",
    name: "breakout-ethusdt-15m",
    type: "breakout",
    provider: "binance",
    pair: "ETH/USDT",
    timeframe: "15m",
    status: "paper",
    capital: 12000,
    pnl24h: 0,
    pnl30d: 0,
    winRate: 0,
    sharpe: 0,
    maxDrawdown: 0,
    trades30d: 0,
    params: [
      { key: "range_lookback", value: "20" },
      { key: "breakout_pct", value: "0.30" },
      { key: "volume_mult", value: "1.3" },
      { key: "stop", value: "1.0" },
      { key: "filter_atr_min", value: "0.25" },
    ],
  },
  {
    id: "strat-ea-eth",
    name: "ema-atr-ethusdt-15m",
    type: "ema-atr",
    provider: "binance",
    pair: "ETH/USDT",
    timeframe: "15m",
    status: "paper",
    capital: 12000,
    pnl24h: 0,
    pnl30d: 0,
    winRate: 0,
    sharpe: 0,
    maxDrawdown: 0,
    trades30d: 0,
    params: [
      { key: "ema_fast", value: "9" },
      { key: "ema_slow", value: "21" },
      { key: "atr_channel", value: "1.5" },
      { key: "take_profit", value: "2.2" },
      { key: "stop", value: "1.8" },
      { key: "vol_ceiling", value: "5.0" },
    ],
  },
  // Court — SOL/USDT
  {
    id: "strat-mom-sol",
    name: "momentum-solusdt-15m",
    type: "momentum",
    provider: "binance",
    pair: "SOL/USDT",
    timeframe: "15m",
    status: "paper",
    capital: 8000,
    pnl24h: 0,
    pnl30d: 0,
    winRate: 0,
    sharpe: 0,
    maxDrawdown: 0,
    trades30d: 0,
    params: [
      { key: "lookback", value: "10" },
      { key: "seuil_momentum", value: "0.6" },
      { key: "seuil_sortie", value: "0.2" },
      { key: "rsi_period", value: "10" },
      { key: "rsi_zone", value: "30-75" },
      { key: "volume_mult", value: "1.2" },
      { key: "trend_filter", value: "ema50" },
      { key: "atr_stop", value: "1.8" },
      { key: "take_profit", value: "3.0" },
    ],
  },
  {
    id: "strat-ea-sol",
    name: "ema-atr-solusdt-15m",
    type: "ema-atr",
    provider: "binance",
    pair: "SOL/USDT",
    timeframe: "15m",
    status: "paper",
    capital: 8000,
    pnl24h: 0,
    pnl30d: 0,
    winRate: 0,
    sharpe: 0,
    maxDrawdown: 0,
    trades30d: 0,
    params: [
      { key: "ema_fast", value: "9" },
      { key: "ema_slow", value: "21" },
      { key: "atr_channel", value: "1.5" },
      { key: "take_profit", value: "2.2" },
      { key: "stop", value: "1.8" },
      { key: "vol_ceiling", value: "6.0" },
    ],
  },
  // ---- Moyen terme — USDT ----
  {
    id: "strat-bo-xrp",
    name: "breakout-xrpusdt-1h",
    type: "breakout",
    provider: "binance",
    pair: "XRP/USDT",
    timeframe: "1h",
    status: "paper",
    capital: 10000,
    pnl24h: 0,
    pnl30d: 0,
    winRate: 0,
    sharpe: 0,
    maxDrawdown: 0,
    trades30d: 0,
    params: [
      { key: "range_lookback", value: "20" },
      { key: "breakout_pct", value: "0.35" },
      { key: "volume_mult", value: "1.5" },
      { key: "stop", value: "1.2" },
      { key: "filter_atr_min", value: "0.3" },
    ],
  },
  {
    id: "strat-tf-xrp",
    name: "trend-following-xrpusdt-1h",
    type: "trend-following",
    provider: "binance",
    pair: "XRP/USDT",
    timeframe: "1h",
    status: "paper",
    capital: 10000,
    pnl24h: 0,
    pnl30d: 0,
    winRate: 0,
    sharpe: 0,
    maxDrawdown: 0,
    trades30d: 0,
    params: [
      { key: "ema_fast", value: "50" },
      { key: "ema_slow", value: "200" },
      { key: "adx_filter", value: "22" },
      { key: "regime_filter", value: "adx14>22" },
      { key: "stop", value: "2.5" },
      { key: "trailing_stop", value: "2.0" },
    ],
  },
  // Moyen — ADA/USDT
  {
    id: "strat-bo-ada",
    name: "breakout-adausdt-1h",
    type: "breakout",
    provider: "binance",
    pair: "ADA/USDT",
    timeframe: "1h",
    status: "paper",
    capital: 8000,
    pnl24h: 0,
    pnl30d: 0,
    winRate: 0,
    sharpe: 0,
    maxDrawdown: 0,
    trades30d: 0,
    params: [
      { key: "range_lookback", value: "20" },
      { key: "breakout_pct", value: "0.40" },
      { key: "volume_mult", value: "1.5" },
      { key: "stop", value: "1.2" },
      { key: "filter_atr_min", value: "0.30" },
    ],
  },
  {
    id: "strat-tf-ada",
    name: "trend-following-adausdt-1h",
    type: "trend-following",
    provider: "binance",
    pair: "ADA/USDT",
    timeframe: "1h",
    status: "paper",
    capital: 8000,
    pnl24h: 0,
    pnl30d: 0,
    winRate: 0,
    sharpe: 0,
    maxDrawdown: 0,
    trades30d: 0,
    params: [
      { key: "ema_fast", value: "50" },
      { key: "ema_slow", value: "200" },
      { key: "adx_filter", value: "20" },
      { key: "regime_filter", value: "adx14>22" },
      { key: "stop", value: "3.0" },
      { key: "trailing_stop", value: "2.5" },
    ],
  },
  // Moyen — AVAX/USDT
  {
    id: "strat-bo-avax",
    name: "breakout-avaxusdt-1h",
    type: "breakout",
    provider: "binance",
    pair: "AVAX/USDT",
    timeframe: "1h",
    status: "paper",
    capital: 10000,
    pnl24h: 0,
    pnl30d: 0,
    winRate: 0,
    sharpe: 0,
    maxDrawdown: 0,
    trades30d: 0,
    params: [
      { key: "range_lookback", value: "20" },
      { key: "breakout_pct", value: "0.40" },
      { key: "volume_mult", value: "1.5" },
      { key: "stop", value: "1.0" },
      { key: "filter_atr_min", value: "0.30" },
    ],
  },
  {
    id: "strat-tf-avax",
    name: "trend-following-avaxusdt-1h",
    type: "trend-following",
    provider: "binance",
    pair: "AVAX/USDT",
    timeframe: "1h",
    status: "paper",
    capital: 10000,
    pnl24h: 0,
    pnl30d: 0,
    winRate: 0,
    sharpe: 0,
    maxDrawdown: 0,
    trades30d: 0,
    params: [
      { key: "ema_fast", value: "50" },
      { key: "ema_slow", value: "200" },
      { key: "adx_filter", value: "22" },
      { key: "regime_filter", value: "adx14>22" },
      { key: "stop", value: "2.5" },
      { key: "trailing_stop", value: "2.0" },
    ],
  },
  // ---- Long terme — USDC ----
  {
    id: "strat-tf-btc-long",
    name: "trend-following-btcusdc-4h",
    type: "trend-following",
    provider: "binance",
    pair: "BTC/USDC",
    timeframe: "4h",
    status: "paper",
    capital: 30000,
    pnl24h: 0,
    pnl30d: 0,
    winRate: 0,
    sharpe: 0,
    maxDrawdown: 0,
    trades30d: 0,
    params: [
      { key: "ema_fast", value: "50" },
      { key: "ema_slow", value: "200" },
      { key: "adx_filter", value: "25" },
      { key: "regime_filter", value: "adx14>25" },
      { key: "stop", value: "3.0" },
      { key: "trailing_stop", value: "2.5" },
    ],
  },
  {
    id: "strat-ea-btc-long",
    name: "ema-atr-btcusdc-4h",
    type: "ema-atr",
    provider: "binance",
    pair: "BTC/USDC",
    timeframe: "4h",
    status: "paper",
    capital: 30000,
    pnl24h: 0,
    pnl30d: 0,
    winRate: 0,
    sharpe: 0,
    maxDrawdown: 0,
    trades30d: 0,
    params: [
      { key: "ema_fast", value: "21" },
      { key: "ema_slow", value: "55" },
      { key: "atr_channel", value: "2.0" },
      { key: "take_profit", value: "3.0" },
      { key: "stop", value: "2.0" },
      { key: "vol_ceiling", value: "5.0" },
    ],
  },
  // Long — ETH/USDC
  {
    id: "strat-tf-eth-long",
    name: "trend-following-ethusdc-4h",
    type: "trend-following",
    provider: "binance",
    pair: "ETH/USDC",
    timeframe: "4h",
    status: "paper",
    capital: 20000,
    pnl24h: 0,
    pnl30d: 0,
    winRate: 0,
    sharpe: 0,
    maxDrawdown: 0,
    trades30d: 0,
    params: [
      { key: "ema_fast", value: "50" },
      { key: "ema_slow", value: "200" },
      { key: "adx_filter", value: "22" },
      { key: "regime_filter", value: "adx14>22" },
      { key: "stop", value: "3.0" },
      { key: "trailing_stop", value: "2.5" },
    ],
  },
  {
    id: "strat-ea-eth-long",
    name: "ema-atr-ethusdc-4h",
    type: "ema-atr",
    provider: "binance",
    pair: "ETH/USDC",
    timeframe: "4h",
    status: "paper",
    capital: 20000,
    pnl24h: 0,
    pnl30d: 0,
    winRate: 0,
    sharpe: 0,
    maxDrawdown: 0,
    trades30d: 0,
    params: [
      { key: "ema_fast", value: "12" },
      { key: "ema_slow", value: "26" },
      { key: "atr_channel", value: "1.8" },
      { key: "take_profit", value: "3.0" },
      { key: "stop", value: "2.0" },
      { key: "vol_ceiling", value: "5.0" },
    ],
  },
  // Long — SOL/USDC
  {
    id: "strat-tf-sol-long",
    name: "trend-following-solusdc-4h",
    type: "trend-following",
    provider: "binance",
    pair: "SOL/USDC",
    timeframe: "4h",
    status: "paper",
    capital: 15000,
    pnl24h: 0,
    pnl30d: 0,
    winRate: 0,
    sharpe: 0,
    maxDrawdown: 0,
    trades30d: 0,
    params: [
      { key: "ema_fast", value: "50" },
      { key: "ema_slow", value: "200" },
      { key: "adx_filter", value: "22" },
      { key: "regime_filter", value: "adx14>22" },
      { key: "stop", value: "3.0" },
      { key: "trailing_stop", value: "2.5" },
    ],
  },
  {
    id: "strat-ea-sol-long",
    name: "ema-atr-solusdc-4h",
    type: "ema-atr",
    provider: "binance",
    pair: "SOL/USDC",
    timeframe: "4h",
    status: "paper",
    capital: 15000,
    pnl24h: 0,
    pnl30d: 0,
    winRate: 0,
    sharpe: 0,
    maxDrawdown: 0,
    trades30d: 0,
    params: [
      { key: "ema_fast", value: "21" },
      { key: "ema_slow", value: "55" },
      { key: "atr_channel", value: "2.0" },
      { key: "take_profit", value: "3.5" },
      { key: "stop", value: "2.2" },
      { key: "vol_ceiling", value: "6.0" },
    ],
  },
];

/* ---------- Positions ---------- */

export interface Position {
  id: string;
  strategy: string;
  pair: string;
  side: Side;
  size: number;
  entry: number;
  mark: number;
  pnl: number;
  pnlPct: number;
  leverage: number;
  margin: number;
  liquidation: number;
  openedAt: string;
  notional: number;
}

export const POSITIONS: Position[] = [
  {
    id: "pos-88412",
    strategy: "momentum-ethusdt-1h",
    pair: "ETH/USDT",
    side: "LONG",
    size: 6.5,
    entry: 3398.2,
    mark: 3412.5,
    pnl: 92.95,
    pnlPct: 0.42,
    leverage: 3,
    margin: 7362.77,
    liquidation: 2265.4,
    openedAt: "2026-08-02 09:14",
    notional: 22181.25,
  },
  {
    id: "pos-88391",
    strategy: "trend-btcusdt-4h",
    pair: "BTC/USDT",
    side: "LONG",
    size: 0.42,
    entry: 64120,
    mark: 63860,
    pnl: -109.2,
    pnlPct: -0.41,
    leverage: 5,
    margin: 5375.04,
    liquidation: 51300,
    openedAt: "2026-08-01 21:02",
    notional: 26821.2,
  },
  {
    id: "pos-88377",
    strategy: "ema-atr-arbusdt-30m",
    pair: "ARB/USDT",
    side: "LONG",
    size: 12000,
    entry: 1.0842,
    mark: 1.0897,
    pnl: 66.0,
    pnlPct: 0.51,
    leverage: 2,
    margin: 6538.2,
    liquidation: 0.7228,
    openedAt: "2026-08-02 07:45",
    notional: 13076.4,
  },
  {
    id: "pos-88352",
    strategy: "breakout-solusdt-15m",
    pair: "SOL/USDT",
    side: "SHORT",
    size: 140,
    entry: 164.8,
    mark: 166.12,
    pnl: -184.8,
    pnlPct: -0.8,
    leverage: 3,
    margin: 7748.93,
    liquidation: 189.4,
    openedAt: "2026-08-02 04:31",
    notional: 23256.8,
  },
  {
    id: "pos-88340",
    strategy: "trend-btcusdt-4h",
    pair: "BTC/USDT",
    side: "SHORT",
    size: 0.15,
    entry: 64490,
    mark: 63860,
    pnl: 94.5,
    pnlPct: 0.98,
    leverage: 5,
    margin: 1934.7,
    liquidation: 67400,
    openedAt: "2026-08-01 14:20",
    notional: 9579.0,
  },
  {
    id: "pos-88331",
    strategy: "ema-atr-arbusdt-30m",
    pair: "ARB/USDT",
    side: "SHORT",
    size: 8000,
    entry: 1.0911,
    mark: 1.0897,
    pnl: 11.2,
    pnlPct: 0.13,
    leverage: 2,
    margin: 4358.8,
    liquidation: 0.7274,
    openedAt: "2026-08-02 02:58",
    notional: 8717.6,
  },
];

/* ---------- Orders ---------- */

export interface Order {
  id: string;
  time: string;
  strategy: string;
  pair: string;
  side: Side;
  type: OrderType;
  price: number;
  qty: number;
  status: OrderStatus;
  provider: Provider;
}

export const ORDERS: Order[] = [
  { id: "OKX-9f21c7", time: "2026-08-02 09:14", strategy: "momentum-ethusdt-1h", pair: "ETH/USDT", side: "LONG", type: "MARKET", price: 3398.2, qty: 6.5, status: "filled", provider: "okx" },
  { id: "OKX-9f21b2", time: "2026-08-02 08:57", strategy: "ema-atr-arbusdt-30m", pair: "ARB/USDT", side: "LONG", type: "LIMIT", price: 1.0841, qty: 12000, status: "filled", provider: "okx" },
  { id: "BIN-77aa01", time: "2026-08-02 08:12", strategy: "trend-btcusdt-4h", pair: "BTC/USDT", side: "SHORT", type: "STOP", price: 64520, qty: 0.15, status: "open", provider: "binance" },
  { id: "OKX-9f20f4", time: "2026-08-02 07:45", strategy: "ema-atr-arbusdt-30m", pair: "ARB/USDT", side: "SHORT", type: "MARKET", price: 1.0911, qty: 8000, status: "filled", provider: "okx" },
  { id: "OKX-9f20d1", time: "2026-08-02 06:33", strategy: "breakout-solusdt-15m", pair: "SOL/USDT", side: "SHORT", type: "MARKET", price: 164.8, qty: 140, status: "filled", provider: "okx" },
  { id: "BIN-77a9c4", time: "2026-08-02 04:02", strategy: "trend-btcusdt-4h", pair: "BTC/USDT", side: "LONG", type: "LIMIT", price: 64110, qty: 0.42, status: "filled", provider: "binance" },
  { id: "BIN-77a9a0", time: "2026-08-02 03:41", strategy: "trend-btcusdt-4h", pair: "BTC/USDT", side: "LONG", type: "LIMIT", price: 64200, qty: 0.2, status: "canceled", provider: "binance" },
  { id: "OKX-9f1fce", time: "2026-08-02 02:19", strategy: "ema-atr-arbusdt-30m", pair: "ARB/USDT", side: "LONG", type: "LIMIT", price: 1.0877, qty: 5000, status: "rejected", provider: "okx" },
  { id: "BIN-77a88b", time: "2026-08-01 23:57", strategy: "trend-btcusdt-4h", pair: "BTC/USDT", side: "LONG", type: "LIMIT", price: 63850, qty: 0.5, status: "filled", provider: "binance" },
  { id: "OKX-9f1e77", time: "2026-08-01 22:40", strategy: "momentum-ethusdt-1h", pair: "ETH/USDT", side: "SHORT", type: "STOP", price: 3360, qty: 6.5, status: "open", provider: "okx" },
];

/* ---------- Logs ---------- */

export interface LogEntry {
  ts: string;
  level: LogLevel;
  source: string;
  message: string;
}

export const SEED_LOGS: LogEntry[] = [
  { ts: "2026-08-02 09:14:32", level: "SIGNAL", source: "momentum-ethusdt-1h", message: "BUY LONG ETH/USDT @ 3,398.20 — momentum 1.12 %, RSI 61, vol. ok" },
  { ts: "2026-08-02 09:14:33", level: "ORDER", source: "okx-gw", message: "Ordre MARKET envoyé — id OKX-9f21c7 · qty 6.5 ETH · rempli en 42 ms" },
  { ts: "2026-08-02 09:14:35", level: "INFO", source: "risk-engine", message: "Exposition après entrée : 11.4 % du capital — sous la limite (25 %)" },
  { ts: "2026-08-02 08:57:11", level: "SIGNAL", source: "ema-atr-arbusdt-30m", message: "BUY LONG ARB/USDT @ 1.0841 — EMA9 > EMA21, distance 1.4 × ATR" },
  { ts: "2026-08-02 08:57:12", level: "ORDER", source: "okx-gw", message: "Ordre LIMIT envoyé — id OKX-9f21b2 · prix 1.0841 · partiel 60 %" },
  { ts: "2026-08-02 08:12:04", level: "RISK", source: "risk-engine", message: "Alerte : SL/TP non armés sur position BTC pos-88340 (SHORT 0.15)" },
  { ts: "2026-08-02 08:12:05", level: "ORDER", source: "binance-gw", message: "STOP de protection armé — id BIN-77aa01 @ 64,520" },
  { ts: "2026-08-02 07:45:40", level: "SIGNAL", source: "ema-atr-arbusdt-30m", message: "SELL SHORT ARB/USDT @ 1.0911 — divergence ATR, overextension" },
  { ts: "2026-08-02 07:45:41", level: "ORDER", source: "okx-gw", message: "Ordre MARKET envoyé — id OKX-9f20f4 · qty 8,000 ARB" },
  { ts: "2026-08-02 06:33:22", level: "SIGNAL", source: "breakout-solusdt-15m", message: "SELL SHORT SOL/USDT @ 164.80 — breakout baissier du range 20" },
  { ts: "2026-08-02 06:33:23", level: "ORDER", source: "okx-gw", message: "Ordre MARKET envoyé — id OKX-9f20d1 · qty 140 SOL" },
  { ts: "2026-08-02 06:10:00", level: "INFO", source: "scheduler", message: "Candle 15m close SOL — reprise du scan breakout (88 tickers)" },
  { ts: "2026-08-02 05:48:17", level: "INFO", source: "momentum-ethusdt-1h", message: "Aucun signal — momentum 0.31 % sous le seuil (0.8 %)" },
  { ts: "2026-08-02 04:02:51", level: "SIGNAL", source: "trend-btcusdt-4h", message: "BUY LONG BTC/USDT @ 64,110 — EMA50 > EMA200, ADX 27.4" },
  { ts: "2026-08-02 04:02:52", level: "ORDER", source: "binance-gw", message: "Ordre LIMIT envoyé — id BIN-77a9c4 · prix 64,110 · rempli" },
  { ts: "2026-08-02 03:41:09", level: "ORDER", source: "binance-gw", message: "Ordre BIN-77a9a0 annulé — slippage estimé > 0.25 %" },
  { ts: "2026-08-02 02:58:37", level: "SIGNAL", source: "ema-atr-arbusdt-30m", message: "SELL SHORT ARB/USDT @ 1.0911 — touche bande ATR supérieure" },
  { ts: "2026-08-02 02:19:14", level: "ERROR", source: "okx-gw", message: "Ordre OKX-9f1fce rejeté — marge insuffisante (code 51008)" },
  { ts: "2026-08-02 02:19:15", level: "RISK", source: "risk-engine", message: "Limite de marge OKX approchée : 68 % de la limite configurée" },
  { ts: "2026-08-02 00:00:00", level: "INFO", source: "system", message: "Journal du 2026-08-01 clôturé · 214 événements · 3 erreurs · 0 incident" },
  { ts: "2026-08-01 23:57:33", level: "SIGNAL", source: "trend-btcusdt-4h", message: "BUY LONG BTC/USDT @ 63,850 — pullback sur EMA50 confirmé" },
  { ts: "2026-08-01 22:40:18", level: "ORDER", source: "okx-gw", message: "STOP de sortie armé — id OKX-9f1e77 @ 3,360 sur position ETH" },
];

/* ---------- Backtests ---------- */

export interface Backtest {
  id: string;
  name: string;
  type: StrategyType;
  pair: string;
  period: string;
  returnPct: number;
  sharpe: number;
  maxDD: number;
  winRate: number;
  trades: number;
  profitFactor: number;
  /** Métriques étendues de validation. */
  sortino: number;
  calmar: number;
  avgWinLoss: number;
  maxConsecLosses: number;
  timeInMarket: number; // % du temps exposé
  oobReturnPct: number; // rendement hors-échantillon (garde-fou)
}

export const BACKTESTS: Backtest[] = [
  { id: "bt-mom-eth", name: "momentum-ethusdt-1h", type: "momentum", pair: "ETH/USDT", period: "2025-01 → 2026-07", returnPct: 84.3, sharpe: 1.84, maxDD: 6.8, winRate: 58.2, trades: 1240, profitFactor: 1.72, sortino: 2.41, calmar: 2.06, avgWinLoss: 2.31, maxConsecLosses: 4, timeInMarket: 63.4, oobReturnPct: 71.9 },
  { id: "bt-tf-btc", name: "trend-btcusdt-4h", type: "trend-following", pair: "BTC/USDT", period: "2025-01 → 2026-07", returnPct: 61.7, sharpe: 1.31, maxDD: 9.2, winRate: 44.1, trades: 402, profitFactor: 1.48, sortino: 1.72, calmar: 1.11, avgWinLoss: 2.87, maxConsecLosses: 7, timeInMarket: 71.8, oobReturnPct: 54.2 },
  { id: "bt-bo-sol", name: "breakout-solusdt-15m", type: "breakout", pair: "SOL/USDT", period: "2025-01 → 2026-07", returnPct: 42.9, sharpe: 1.12, maxDD: 11.4, winRate: 52.7, trades: 2180, profitFactor: 1.31, sortino: 1.38, calmar: 0.72, avgWinLoss: 1.94, maxConsecLosses: 9, timeInMarket: 58.1, oobReturnPct: 33.4 },
  { id: "bt-ea-arb", name: "ema-atr-arbusdt-30m", type: "ema-atr", pair: "ARB/USDT", period: "2025-01 → 2026-07", returnPct: 51.2, sharpe: 1.67, maxDD: 5.1, winRate: 61.5, trades: 1512, profitFactor: 1.9, sortino: 2.23, calmar: 1.58, avgWinLoss: 1.86, maxConsecLosses: 5, timeInMarket: 69.2, oobReturnPct: 46.8 },
  { id: "bt-mom-link", name: "momentum-linkusdt-4h", type: "momentum", pair: "LINK/USDT", period: "2025-01 → 2026-07", returnPct: 12.6, sharpe: 0.42, maxDD: 14.8, winRate: 41.9, trades: 268, profitFactor: 0.91, sortino: 0.55, calmar: 0.19, avgWinLoss: 1.12, maxConsecLosses: 12, timeInMarket: 55.7, oobReturnPct: 4.1 },
];

/* ---------- Garde-fous anti sur-optimizing ---------- */

/** Résultat d'un garde-fou de validation de backtest. */
export interface GuardrailCheck {
  id: string;
  name: string;
  description: string;
  passed: boolean;
  value: string;
  threshold: string;
}

/**
 * Évalue les garde-fous contre le sur-optimizing pour un backtest donné.
 * Règles dures : hors-échantillon, minimum de trades, walk-forward,
 * sensibilité ±20 %, pénalité de complexité.
 */
export function getBacktestGuardrails(bt: Backtest): GuardrailCheck[] {
  const minTrades = bt.trades >= 100;
  const oobPass = bt.oobReturnPct > 0.15 * bt.returnPct;
  const walkForward = bt.sharpe >= 1.2;
  const sensitivity = bt.profitFactor >= 1.4;
  const complexity = bt.trades >= 20 * 8; // ~8 params max estimés
  return [
    {
      id: "oob",
      name: "Validation hors-échantillon",
      description: "Le rendement sur la fenêtre test (30 %) doit rester significatif (≥ 15 % du rendement train).",
      passed: oobPass,
      value: `${bt.oobReturnPct.toFixed(1)} %`,
      threshold: `≥ ${(0.15 * bt.returnPct).toFixed(1)} %`,
    },
    {
      id: "min-trades",
      name: "Minimum de trades",
      description: "Sous 100 trades, le résultat n'est pas statistiquement significatif.",
      passed: minTrades,
      value: `${bt.trades} trades`,
      threshold: "≥ 100 trades",
    },
    {
      id: "walk-forward",
      name: "Walk-forward",
      description: "Rentabilité maintenue sur fenêtres glissantes hors échantillon (proxy Sharpe).",
      passed: walkForward,
      value: `Sharpe ${bt.sharpe.toFixed(2)}`,
      threshold: "Sharpe ≥ 1.20",
    },
    {
      id: "sensitivity",
      name: "Sensibilité ±20 %",
      description: "La performance ne doit pas s'effondrer quand les paramètres bougent de ±20 % (proxy profit factor).",
      passed: sensitivity,
      value: `PF ${bt.profitFactor.toFixed(2)}`,
      threshold: "PF ≥ 1.40",
    },
    {
      id: "complexity",
      name: "Pénalité de complexité",
      description: "Le nombre de trades doit couvrir la complexité — plus de paramètres exige plus de données.",
      passed: complexity,
      value: `${bt.trades} trades`,
      threshold: "≥ 160 trades",
    },
  ];
}

/* ---------- Risk ---------- */

export interface RiskRule {
  id: string;
  name: string;
  value: string;
  active: boolean;
  kind: "kill-switch" | "limit" | "guard";
}

export const RISK_RULES: RiskRule[] = [
  { id: "ks-1", name: "Kill switch — perte journalière", value: "−3.0 % du capital", active: true, kind: "kill-switch" },
  { id: "ks-2", name: "Kill switch — drawdown cumulé", value: "−12 % sur 7 jours", active: true, kind: "kill-switch" },
  { id: "lim-1", name: "Exposition totale max", value: "25 % du capital", active: true, kind: "limit" },
  { id: "lim-2", name: "Taille max par position", value: "2.5 % du capital", active: true, kind: "limit" },
  { id: "lim-3", name: "Levier max", value: "5 ×", active: true, kind: "limit" },
  { id: "lim-4", name: "Marge utilisée / provider", value: "70 % max", active: true, kind: "limit" },
  { id: "guard-1", name: "Fenêtre de trading", value: "07:00 → 21:00 UTC", active: true, kind: "guard" },
  { id: "guard-2", name: "Slippage max accepté", value: "0.25 %", active: false, kind: "guard" },
  { id: "guard-3", name: "Interdit — volatilité extrême", value: "ATR > 6 % (hault)", active: true, kind: "guard" },
];

export interface Connector {
  id: string;
  provider: Provider;
  label: string;
  env: "production" | "testnet";
  keyMasked: string;
  permissions: string[];
  status: "connected" | "degraded" | "disconnected";
  pingMs: number;
  endpoint: string;
  uptimePct: number;
}

export const CONNECTORS: Connector[] = [
  { id: "conn-okx", provider: "okx", label: "Compte principal OKX", env: "production", keyMasked: "8f3a…c21d", permissions: ["Lecture", "Exécution"], status: "connected", pingMs: 84, endpoint: "wss://ws.okx.com:8443", uptimePct: 99.97 },
  { id: "conn-bin", provider: "binance", label: "Compte futures Binance", env: "production", keyMasked: "b91e…77aa", permissions: ["Lecture", "Exécution"], status: "connected", pingMs: 121, endpoint: "wss://fstream.binance.com", uptimePct: 99.94 },
  { id: "conn-okx-test", provider: "okx", label: "Sandbox testnet OKX", env: "testnet", keyMasked: "t-4a2c…0f9", permissions: ["Lecture"], status: "degraded", pingMs: 340, endpoint: "wss://wspap.okx.com:8443", uptimePct: 97.2 },
];

/* ---------- Series ---------- */

export interface EquityPoint {
  t: string;
  equity: number;
  drawdown: number;
}

/** Deterministic 60-point equity series (simulated account growth). */
export const EQUITY_SERIES: EquityPoint[] = (() => {
  const points: EquityPoint[] = [];
  let equity = 100000;
  let peak = equity;
  const days = 60;
  const labels = ["J-60", "J-52", "J-44", "J-36", "J-28", "J-20", "J-12", "J-4", "J"];
  const steps = [0.14, 0.22, -0.08, 0.31, 0.18, -0.12, 0.27, 0.4, -0.05, 0.33, 0.11, 0.24, -0.15, 0.29, 0.17, 0.38, -0.2, 0.26, 0.09, 0.31, -0.11, 0.19, 0.34, 0.12, 0.23, -0.07, 0.28, 0.15, -0.09, 0.36, 0.13, 0.21, 0.3, -0.13, 0.25, 0.08, 0.32, 0.16, -0.06, 0.29, 0.2, 0.12, 0.35, -0.1, 0.27, 0.14, 0.22, -0.14, 0.31, 0.18, 0.1, 0.33, -0.08, 0.24, 0.3, 0.12, 0.26, -0.11, 0.29, 0.22];
  for (let i = 0; i < days; i++) {
    equity = equity * (1 + steps[i % steps.length] / 100);
    peak = Math.max(peak, equity);
    const drawdown = ((equity - peak) / peak) * 100;
    points.push({
      t: labels[Math.round((i / (days - 1)) * (labels.length - 1))],
      equity: Math.round(equity * 100) / 100,
      drawdown: Math.round(drawdown * 100) / 100,
    });
  }
  return points;
})();

/** Deterministic 36-point series used on the landing hero chart. */
export const HERO_SERIES = (() => {
  const pts: { t: string; v: number }[] = [];
  let v = 100;
  const steps = [1.1, 0.8, 1.4, 0.5, -0.3, 1.2, 0.9, 1.6, 0.6, -0.5, 1.3, 1.0, 0.7, 1.8, 0.4, -0.2, 1.5, 0.9, 1.1, 0.6, 2.0, 0.3, -0.6, 1.7, 1.2, 0.8, 1.4, -0.1, 1.9, 0.5, 1.3, 0.7, 1.6, 1.1, 0.9, 1.5];
  for (let i = 0; i < steps.length; i++) {
    v = v * (1 + steps[i] / 100);
    pts.push({ t: `${i}`, v: Math.round(v * 100) / 100 });
  }
  return pts;
})();

/* ---------- Notifications / Alerts ---------- */

export type AlertSeverity = "critical" | "warning" | "info";
export type AlertCategory = "risk" | "execution" | "system" | "performance";

export interface Notification {
  id: string;
  ts: string;
  severity: AlertSeverity;
  category: AlertCategory;
  title: string;
  message: string;
  source: string;
  read: boolean;
}

export const NOTIFICATIONS: Notification[] = [
  { id: "n-1", ts: "2026-08-02 09:14:35", severity: "info", category: "execution", title: "Position ouverte", message: "LONG ETH/USDT @ 3,398.20 — strategy momentum-ethusdt-1h", source: "okx-gw", read: false },
  { id: "n-2", ts: "2026-08-02 08:12:04", severity: "warning", category: "risk", title: "SL/TP non armés", message: "Position BTC pos-88340 sans stop de protection", source: "risk-engine", read: false },
  { id: "n-3", ts: "2026-08-02 02:19:14", severity: "critical", category: "execution", title: "Ordre rejeté", message: "OKX-9f1fce — marge insuffisante (code 51008)", source: "okx-gw", read: true },
  { id: "n-4", ts: "2026-08-02 02:19:15", severity: "warning", category: "risk", title: "Marge élevée", message: "Marge OKX à 68 % de la limite configurée", source: "risk-engine", read: true },
  { id: "n-5", ts: "2026-08-01 22:40:18", severity: "info", category: "execution", title: "STOP armé", message: "Protection activée — OKX-9f1e77 @ 3,360 sur ETH", source: "okx-gw", read: true },
  { id: "n-6", ts: "2026-08-01 18:00:00", severity: "info", category: "performance", title: "PnL quotidien", message: "Clôture du 2026-08-01 : +312.40 USDT (+0.31 %)", source: "system", read: true },
  { id: "n-7", ts: "2026-08-01 08:00:00", severity: "warning", category: "system", title: "Fenêtre de trading", message: "Ouverture de la session 07:00 UTC — 4 stratégies actives", source: "scheduler", read: true },
  { id: "n-8", ts: "2026-07-31 21:00:00", severity: "info", category: "system", title: "Fermeture session", message: "Clôture trading 21:00 UTC — positions closes: 0, ordes en attente: 2", source: "scheduler", read: true },
];

/* ---------- Portfolio Allocation ---------- */

export interface Allocation {
  strategyId: string;
  strategyName: string;
  pair: string;
  provider: Provider;
  capital: number;
  pnlPct: number;
  riskScore: number; // 1-10
}

export function getPortfolioAllocations(): Allocation[] {
  return STRATEGIES.filter((s) => s.status !== "stopped" && s.status !== "paper").map((s) => ({
    strategyId: s.id,
    strategyName: s.name,
    pair: s.pair,
    provider: s.provider,
    capital: s.capital,
    pnlPct: (s.pnl30d / s.capital) * 100,
    riskScore: Math.round(s.maxDrawdown * 1.2),
  }));
}

/* ---------- Performance Metrics ---------- */

export interface PerformanceMetric {
  label: string;
  value: number;
  unit: string;
  good: boolean;
}

export function getPerformanceMetrics(): PerformanceMetric[] {
  const kpis = lastKpis();
  return [
    { label: "Sharpe ratio", value: 1.54, unit: "", good: true },
    { label: "Sortino ratio", value: 2.12, unit: "", good: true },
    { label: "Calmar ratio", value: 1.87, unit: "", good: true },
    { label: "Max drawdown", value: kpis.maxDrawdown, unit: "%", good: kpis.maxDrawdown > -10 },
    { label: "Win rate", value: 54.8, unit: "%", good: true },
    { label: "Profit factor", value: 1.62, unit: "", good: true },
    { label: "Avg win / loss", value: 2.14, unit: "×", good: true },
    { label: "Max consecutive losses", value: 4, unit: "", good: true },
    { label: "Time in market", value: 67.3, unit: "%", good: true },
    { label: "Fees paid", value: 892, unit: "USD", good: false },
  ];
}

/* ---------- KPI (computed from series) ---------- */

export function lastKpis() {
  const last = EQUITY_SERIES[EQUITY_SERIES.length - 1];
  const prev30 = EQUITY_SERIES[EQUITY_SERIES.length - 31];
  const pnl30d = last.equity - prev30.equity;
  const active = STRATEGIES.filter((s) => s.status === "running");
  const openNotional = POSITIONS.reduce((a, p) => a + p.notional, 0);
  const openPnl = POSITIONS.reduce((a, p) => a + p.pnl, 0);
  const pnl24h = STRATEGIES.reduce((a, s) => a + s.pnl24h, 0);
  return {
    equity: last.equity,
    pnl30d,
    pnl30dPct: (pnl30d / prev30.equity) * 100,
    pnl24h,
    openPositions: POSITIONS.length,
    openNotional,
    openPnl,
    activeStrategies: active.length,
    maxDrawdown: Math.min(...EQUITY_SERIES.map((p) => p.drawdown)),
  };
}

/* ---------- Formatting helpers ---------- */

const nf = new Intl.NumberFormat("fr-FR");

export function fmtUsd(v: number, decimals = 2): string {
  return `${nf.format(v)} USD`;
}

export function fmtNum(v: number, decimals = 2): string {
  return nf.format(v);
}

export function fmtSigned(v: number, decimals = 2): string {
  const s = v > 0 ? "+" : "";
  return `${s}${nf.format(v)}`;
}

export function fmtPct(v: number, decimals = 2): string {
  const s = v > 0 ? "+" : "";
  return `${s}${v.toFixed(decimals)} %`;
}

export function fmtPrice(v: number): string {
  return v >= 1000 ? nf.format(Math.round(v)) : v.toFixed(4);
}
