/* ============================================================
   STRATOS — Strategy Engine
   Calcul d'indicateurs et génération de signaux.
   Compatible avec les 4 approches : momentum, trend-following,
   breakout, ema-atr + swift-custom et son enhancement.
   ============================================================ */

export type StrategyType =
  | "momentum"
  | "trend-following"
  | "breakout"
  | "ema-atr"
  | "swift-custom"
  | "swift-custom-enhanced";
export type SignalDirection = "LONG" | "SHORT" | "NONE";

// ---- Swift Custom family ----

export type SwiftVariant = "fast" | "mid" | "prudent" | "ultra-short" | "micro-scalp";
export type SwiftVariantOption = "auto" | SwiftVariant;

export const SWIFT_VARIANTS: SwiftVariant[] = ["micro-scalp", "ultra-short", "fast", "mid", "prudent"];
export const SWIFT_VARIANT_OPTIONS: SwiftVariantOption[] = ["auto", ...SWIFT_VARIANTS];

/**
 * Presets « Swift Custom » — squelette commun EMA + momentum + bande ATR.
 */
export const SWIFT_PRESETS: Record<SwiftVariant, Record<string, string>> = {
  fast: {
    variant: "fast",
    ema_fast: "5",
    ema_slow: "15",
    min_gap_atr: "0.3",
    min_momentum_atr: "0.5",
    vol_floor_pct: "0.4",
    vol_ceiling_pct: "3.5",
    stop_atr: "1.0",
    take_profit_atr: "1.5",
    trail_activation_atr: "1.5",
    trail_distance_atr: "1.0",
    cooldown_bars: "3",
    adx_min: "0",
    volume_mult: "0",
    risk_per_trade_pct: "0.5",
    max_trades_day: "20",
    max_leverage: "3",
  },
  mid: {
    variant: "mid",
    ema_fast: "7",
    ema_slow: "20",
    min_gap_atr: "0.4",
    min_momentum_atr: "0.7",
    vol_floor_pct: "0.5",
    vol_ceiling_pct: "4.5",
    stop_atr: "1.0",
    take_profit_atr: "2.0",
    trail_activation_atr: "2.0",
    trail_distance_atr: "1.2",
    cooldown_bars: "5",
    adx_min: "18",
    volume_mult: "1.2",
    risk_per_trade_pct: "0.75",
    max_trades_day: "12",
    max_leverage: "3",
  },
  prudent: {
    variant: "prudent",
    ema_fast: "10",
    ema_slow: "30",
    min_gap_atr: "0.5",
    min_momentum_atr: "1.0",
    vol_floor_pct: "0.6",
    vol_ceiling_pct: "6.0",
    stop_atr: "1.0",
    take_profit_atr: "3.0",
    trail_activation_atr: "2.5",
    trail_distance_atr: "1.5",
    cooldown_bars: "8",
    adx_min: "22",
    volume_mult: "1.5",
    risk_per_trade_pct: "1.0",
    max_trades_day: "8",
    max_leverage: "2",
  },
  // ---- Nouveaux presets multi-TF (TAO) ----
  // 1,3,10 — ordres courts, très réactifs
  "ultra-short": {
    variant: "ultra-short",
    ema_fast: "3",
    ema_slow: "10",
    min_gap_atr: "0.25",
    min_momentum_atr: "0.4",
    vol_floor_pct: "0.3",
    vol_ceiling_pct: "3.0",
    stop_atr: "0.8",
    take_profit_atr: "1.2",
    trail_activation_atr: "1.2",
    trail_distance_atr: "0.8",
    cooldown_bars: "2",
    adx_min: "12",
    volume_mult: "1.1",
    risk_per_trade_pct: "0.3",
    max_trades_day: "30",
    max_leverage: "3",
  },
  // 1,4,12 — ordres courts, filtrés
  "micro-scalp": {
    variant: "micro-scalp",
    ema_fast: "4",
    ema_slow: "12",
    min_gap_atr: "0.3",
    min_momentum_atr: "0.45",
    vol_floor_pct: "0.35",
    vol_ceiling_pct: "3.5",
    stop_atr: "0.9",
    take_profit_atr: "1.4",
    trail_activation_atr: "1.4",
    trail_distance_atr: "0.9",
    cooldown_bars: "3",
    adx_min: "14",
    volume_mult: "1.15",
    risk_per_trade_pct: "0.4",
    max_trades_day: "25",
    max_leverage: "3",
  },
};

export function swiftDefaultParams(variant: SwiftVariant): Array<{ key: string; value: string }> {
  return Object.entries(SWIFT_PRESETS[variant]).map(([key, value]) => ({ key, value }));
}

export interface Kline {
  openTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SignalResult {
  direction: SignalDirection;
  price: number;
  timestamp: number;
  confidence: number;
  reason: string;
  metadata: Record<string, number>;
}

// ---- Indicators ----

export function ema(closes: number[], period: number): number[] {
  const k = 2 / (period + 1);
  const result: number[] = [];
  let prev = closes[0];
  for (const c of closes) {
    prev = c * k + prev * (1 - k);
    result.push(prev);
  }
  return result;
}

export function sma(values: number[], period: number): number[] {
  const result: number[] = [];
  for (let i = 0; i < values.length; i++) {
    if (i < period - 1) { result.push(NaN); continue; }
    const slice = values.slice(i - period + 1, i + 1);
    result.push(slice.reduce((a, b) => a + b, 0) / period);
  }
  return result;
}

export function atr(klines: Kline[], period: number = 14): number[] {
  const trs: number[] = [];
  for (let i = 0; i < klines.length; i++) {
    if (i === 0) { trs.push(klines[i].high - klines[i].low); continue; }
    const prev = klines[i - 1];
    const curr = klines[i];
    trs.push(Math.max(curr.high - curr.low, Math.abs(curr.high - prev.close), Math.abs(curr.low - prev.close)));
  }
  return ema(trs, period);
}

export function rsi(closes: number[], period: number = 14): number[] {
  const result: number[] = [];
  let avgGain = 0, avgLoss = 0;
  for (let i = 0; i < closes.length; i++) {
    if (i === 0) { result.push(NaN); continue; }
    const change = closes[i] - closes[i - 1];
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? -change : 0;
    if (i <= period) {
      avgGain += gain; avgLoss += loss;
      if (i < period) { result.push(NaN); continue; }
      avgGain /= period; avgLoss /= period;
    } else {
      avgGain = (avgGain * (period - 1) + gain) / period;
      avgLoss = (avgLoss * (period - 1) + loss) / period;
    }
    const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    result.push(100 - 100 / (1 + rs));
  }
  return result;
}

export function adx(klines: Kline[], period: number = 14): number[] {
  const highs = klines.map((k) => k.high);
  const lows = klines.map((k) => k.low);
  const closes = klines.map((k) => k.close);
  const plusDM: number[] = [], minusDM: number[] = [], tr: number[] = [];
  for (let i = 1; i < klines.length; i++) {
    const upMove = highs[i] - highs[i - 1];
    const downMove = lows[i - 1] - lows[i];
    plusDM.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDM.push(downMove > upMove && downMove > 0 ? downMove : 0);
    tr.push(Math.max(highs[i] - lows[i], Math.abs(highs[i] - closes[i - 1]), Math.abs(lows[i] - closes[i - 1])));
  }
  const smoothTR = ema(tr, period);
  const smoothPlusDM = ema(plusDM, period);
  const smoothMinusDM = ema(minusDM, period);
  const dx: number[] = [];
  for (let i = 0; i < smoothTR.length; i++) {
    if (smoothTR[i] === 0) { dx.push(0); continue; }
    const plusDI = (smoothPlusDM[i] / smoothTR[i]) * 100;
    const minusDI = (smoothMinusDM[i] / smoothTR[i]) * 100;
    const sum = plusDI + minusDI;
    dx.push(sum === 0 ? 0 : (Math.abs(plusDI - minusDI) / sum) * 100);
  }
  return ema(dx, period);
}

// ---- Ichimoku Cloud ----
//
// Philosophie zen : le nuage n'est pas un oracle, c'est un cadre.
//  • Tenkan (9)  — équilibre rapide : première intention du marché.
//  • Kijun (26)  — équilibre lent : la tendance qui compte.
//  • Senkou A/B  — frontières du nuage : là où le marché a déjà décidé.
//  • Chikou      — le passé qui valide (ou non) le présent.
//
// Règle d'usage : LONG uniquement au-dessus du nuage, SHORT uniquement
// en dessous. Intérieur du nuage = on n'appartient à personne, on attend.
// « La patience est une position. »

export interface IchimokuOutput {
  tenkan: number[];
  kijun: number[];
  senkouA: number[];
  senkouB: number[];
  chikou: number[];
  /** Nuage à la barre courante (senkou A/B décalés de `displacement`). */
  cloudTop: number[];
  cloudBottom: number[];
}

export function ichimoku(
  klines: Kline[],
  tenkanPeriod = 9,
  kijunPeriod = 26,
  senkouBPeriod = 52,
  displacement = 26,
): IchimokuOutput {
  const highs = klines.map((k) => k.high);
  const lows = klines.map((k) => k.low);
  const closes = klines.map((k) => k.close);
  const n = klines.length;

  const midpoint = (start: number, period: number): number => {
    if (n < start + period || start < 0) return NaN;
    let hi = -Infinity, lo = Infinity;
    for (let i = start; i < start + period; i++) {
      if (highs[i] > hi) hi = highs[i];
      if (lows[i] < lo) lo = lows[i];
    }
    return (hi + lo) / 2;
  };

  const tenkan: number[] = [];
  const kijun: number[] = [];
  const senkouA: number[] = [];
  const senkouB: number[] = [];
  const chikou: number[] = [];

  for (let i = 0; i < n; i++) {
    const t = midpoint(i, tenkanPeriod);
    const k = midpoint(i, kijunPeriod);
    tenkan.push(t);
    kijun.push(k);
    senkouA.push(Number.isNaN(t) || Number.isNaN(k) ? NaN : (t + k) / 2);
    senkouB.push(midpoint(i, senkouBPeriod));
    // Chikou : le close d'il y a `displacement` barres, comparé au prix actuel.
    chikou.push(i - displacement >= 0 ? closes[i - displacement] : NaN);
  }

  // Le nuage affiché à la barre i est formé par les senkou calculés
  // `displacement` barres plus tôt (décalage temporel du nuage).
  const cloudTop: number[] = [];
  const cloudBottom: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = i - displacement >= 0 ? senkouA[i - displacement] : NaN;
    const b = i - displacement >= 0 ? senkouB[i - displacement] : NaN;
    if (Number.isNaN(a) || Number.isNaN(b)) {
      cloudTop.push(NaN);
      cloudBottom.push(NaN);
      continue;
    }
    cloudTop.push(Math.max(a, b));
    cloudBottom.push(Math.min(a, b));
  }

  return { tenkan, kijun, senkouA, senkouB, chikou, cloudTop, cloudBottom };
}

export type IchimokuTrend = "bull" | "bear" | "neutral";

export interface IchimokuState {
  trend: IchimokuTrend;
  aboveCloud: boolean;
  tenkanAboveKijun: boolean;
  /** Le passé (chikou) valide-t-il le présent ? */
  chikouAbovePrice: boolean;
  /** Épaisseur du nuage en unités ATR (nuage épais = décision forte). */
  cloudThicknessAtr: number;
  price: number;
}

/** État du nuage à la dernière barre — utilisé comme filtre de confirmation. */
export function ichimokuState(
  klines: Kline[],
  params?: { tenkanPeriod?: number; kijunPeriod?: number },
): IchimokuState {
  const out = ichimoku(klines, params?.tenkanPeriod ?? 9, params?.kijunPeriod ?? 26);
  const n = klines.length;
  const last = klines[n - 1];
  const price = last.close;
  const top = out.cloudTop[n - 1];
  const bottom = out.cloudBottom[n - 1];
  const tenkan = out.tenkan[n - 1];
  const kijun = out.kijun[n - 1];
  const chikou = out.chikou[n - 1];

  const atrVals = atr(klines, 14);
  const lastATR = atrVals[atrVals.length - 1] || price * 0.01;

  const aboveCloud = !Number.isNaN(top) && price > top;
  const belowCloud = !Number.isNaN(bottom) && price < bottom;

  return {
    trend: aboveCloud ? "bull" : belowCloud ? "bear" : "neutral",
    aboveCloud,
    tenkanAboveKijun: !Number.isNaN(tenkan) && !Number.isNaN(kijun) && tenkan > kijun,
    chikouAbovePrice: !Number.isNaN(chikou) && chikou > price,
    cloudThicknessAtr: !Number.isNaN(top) && !Number.isNaN(bottom)
      ? (top - bottom) / lastATR
      : 0,
    price,
  };
}

// ---- MACD ----

export interface MacdOutput { macd: number[]; signal: number[]; histogram: number[]; }

export function macd(closes: number[], fast: number = 12, slow: number = 26, signalPeriod: number = 9): MacdOutput {
  const fastEMA = ema(closes, fast);
  const slowEMA = ema(closes, slow);
  const macdLine: number[] = [];
  for (let i = 0; i < closes.length; i++) macdLine.push(fastEMA[i] - slowEMA[i]);
  const signalLine = ema(macdLine, signalPeriod);
  const histogram: number[] = [];
  for (let i = 0; i < macdLine.length; i++) histogram.push(macdLine[i] - signalLine[i]);
  return { macd: macdLine, signal: signalLine, histogram };
}

// ---- Bollinger Bands ----

export interface BollingerOutput { upper: number[]; middle: number[]; lower: number[]; bandwidth: number[]; percentB: number[]; }

export function bollinger(closes: number[], period: number = 20, multiplier: number = 2): BollingerOutput {
  const middle = sma(closes, period);
  const upper: number[] = [], lower: number[] = [], bandwidth: number[] = [], percentB: number[] = [];
  for (let i = 0; i < closes.length; i++) {
    if (isNaN(middle[i])) { upper.push(NaN); lower.push(NaN); bandwidth.push(NaN); percentB.push(NaN); continue; }
    const slice = closes.slice(Math.max(0, i - period + 1), i + 1);
    const mean = slice.reduce((a, b) => a + b, 0) / slice.length;
    const variance = slice.reduce((a, b) => a + (b - mean) ** 2, 0) / slice.length;
    const std = Math.sqrt(variance);
    upper.push(middle[i] + multiplier * std);
    lower.push(middle[i] - multiplier * std);
    const bandW = (upper[upper.length - 1] - lower[lower.length - 1]) / middle[i];
    bandwidth.push(bandW);
    const pB = (closes[i] - lower[lower.length - 1]) / (upper[upper.length - 1] - lower[lower.length - 1]);
    percentB.push(Math.max(0, Math.min(1, pB)));
  }
  return { upper, middle, lower, bandwidth, percentB };
}

// ---- Momentum Strategy ----

export function momentumSignal(klines: Kline[], params: Record<string, string>): SignalResult {
  const closes = klines.map((k) => k.close);
  const volumes = klines.map((k) => k.volume);
  const lookback = parseInt(params.lookback ?? "14");
  const threshold = parseFloat(params.seuil_momentum ?? "0.8") / 100;
  const exitThreshold = parseFloat(params.seuil_sortie ?? "0.2") / 100;
  const volumeMult = parseFloat(params.volume_mult ?? "1.2");
  const rsiPeriod = parseInt(params.rsi_period ?? "14");
  const rsiZone = (params.rsi_zone ?? "40-70").split("-").map(Number);

  const emaValues = ema(closes, 50);
  const rsiValues = rsi(closes, rsiPeriod);
  const atrValues = atr(klines, 14);
  const volSMA = sma(volumes, 20);

  const last = closes[closes.length - 1];
  const momentum = (last - closes[closes.length - 1 - lookback]) / closes[closes.length - 1 - lookback];
  const currentRSI = rsiValues[rsiValues.length - 1];
  const currentVol = volumes[volumes.length - 1];
  const avgVol = volSMA[volSMA.length - 1];
  const lastATR = atrValues[atrValues.length - 1];

  const trendOk = params.trend_filter === "ema50"
    ? last > emaValues[emaValues.length - 1]
    : params.trend_filter === "adx"
      ? adx(klines, 14)[adx(klines, 14).length - 1] > 25 : true;

  const volOk = currentVol > avgVol * volumeMult;
  const rsiOk = currentRSI >= rsiZone[0] && currentRSI <= rsiZone[1];

  let direction: SignalDirection = "NONE";
  let confidence = 0;
  let reason = "Conditions non remplies";

  if (momentum > threshold && volOk && rsiOk && trendOk) {
    direction = "LONG";
    confidence = Math.min(1, momentum / threshold * 0.5 + (currentRSI - rsiZone[0]) / (rsiZone[1] - rsiZone[0]) * 0.3 + (currentVol / avgVol - 1) * 0.2);
    reason = `Momentum ${(momentum * 100).toFixed(2)}%, RSI ${currentRSI.toFixed(1)}, vol x${(currentVol / avgVol).toFixed(1)}`;
  } else if (momentum < -threshold && volOk && trendOk) {
    direction = "SHORT";
    confidence = Math.min(1, Math.abs(momentum) / threshold * 0.5);
    reason = `Momentum ${(momentum * 100).toFixed(2)}%`;
  } else if (Math.abs(momentum) < exitThreshold) {
    reason = `Momentum épuisé (${(momentum * 100).toFixed(2)}%)`;
  }

  return {
    direction, price: last, timestamp: klines[klines.length - 1].openTime, confidence, reason,
    metadata: { momentum, rsi: currentRSI, atrPct: (lastATR / last) * 100, volumeRatio: currentVol / avgVol },
  };
}

// ---- Trend Following Strategy ----

export function trendFollowingSignal(klines: Kline[], params: Record<string, string>): SignalResult {
  const closes = klines.map((k) => k.close);
  const emaFast = parseInt(params.ema_fast ?? "50");
  const emaSlow = parseInt(params.ema_slow ?? "200");
  const adxMin = parseFloat(params.adx_filter ?? "25");

  const fastEMA = ema(closes, emaFast);
  const slowEMA = ema(closes, emaSlow);
  const adxValues = adx(klines, 14);
  const atrValues = atr(klines, 14);

  const last = closes[closes.length - 1];
  const prevFast = fastEMA[fastEMA.length - 2], currFast = fastEMA[fastEMA.length - 1];
  const prevSlow = slowEMA[slowEMA.length - 2], currSlow = slowEMA[slowEMA.length - 1];
  const currentADX = adxValues[adxValues.length - 1];

  const crossover = prevFast <= prevSlow && currFast > currSlow;
  const undercross = prevFast >= prevSlow && currFast < currSlow;
  const adxOk = currentADX >= adxMin;

  let direction: SignalDirection = "NONE", confidence = 0;
  let reason = "Conditions non remplies";

  if (crossover && adxOk) {
    direction = "LONG";
    confidence = Math.min(1, (currentADX - adxMin) / 20 * 0.5 + 0.5);
    reason = `Golden cross EMA${emaFast}/${emaSlow}, ADX ${currentADX.toFixed(1)}`;
  } else if (undercross && adxOk) {
    direction = "SHORT";
    confidence = Math.min(1, (currentADX - adxMin) / 20 * 0.5 + 0.5);
    reason = `Death cross EMA${emaFast}/${emaSlow}, ADX ${currentADX.toFixed(1)}`;
  }

  return {
    direction, price: last, timestamp: klines[klines.length - 1].openTime, confidence, reason,
    metadata: { emaFast: currFast, emaSlow: currSlow, adx: currentADX, atrPct: (atrValues[atrValues.length - 1] / last) * 100 },
  };
}

// ---- Breakout Strategy ----

export function breakoutSignal(klines: Kline[], params: Record<string, string>): SignalResult {
  const lookback = parseInt(params.range_lookback ?? "20");
  const breakoutPct = parseFloat(params.breakout_pct ?? "0.35") / 100;
  const volumeMult = parseFloat(params.volume_mult ?? "1.5");
  const atrMin = parseFloat(params.filter_atr_min ?? "0.3") / 100;

  const recent = klines.slice(-lookback - 1);
  const rangeHigh = Math.max(...recent.map((k) => k.high));
  const rangeLow = Math.min(...recent.map((k) => k.low));
  const closes = klines.map((k) => k.close);
  const volumes = klines.map((k) => k.volume);
  const volSMA = sma(volumes, 20);
  const atrValues = atr(klines, 14);

  const last = closes[closes.length - 1];
  const volOk = volumes[volumes.length - 1] > volSMA[volSMA.length - 1] * volumeMult;
  const atrPct = atrValues[atrValues.length - 1] / last;
  const atrOk = atrPct >= atrMin;

  let direction: SignalDirection = "NONE", confidence = 0;
  let reason = "Pas de breakout";

  if (last > rangeHigh * (1 + breakoutPct) && volOk && atrOk) {
    direction = "LONG";
    confidence = Math.min(1, ((last - rangeHigh) / rangeHigh) / breakoutPct * 0.5 + 0.5);
    reason = `Breakout haut ${((last / rangeHigh - 1) * 100).toFixed(2)}%, vol x${(volumes[volumes.length - 1] / volSMA[volSMA.length - 1]).toFixed(1)}`;
  } else if (last < rangeLow * (1 - breakoutPct) && volOk && atrOk) {
    direction = "SHORT";
    confidence = Math.min(1, ((rangeLow - last) / rangeLow) / breakoutPct * 0.5 + 0.5);
    reason = `Breakout bas ${((1 - last / rangeLow) * 100).toFixed(2)}%`;
  }

  return {
    direction, price: last, timestamp: klines[klines.length - 1].openTime, confidence, reason,
    metadata: { rangeHigh, rangeLow, breakoutPct: (last / rangeHigh - 1) * 100, atrPct: atrPct * 100 },
  };
}

// ---- EMA/ATR Strategy ----

export function emaAtrSignal(klines: Kline[], params: Record<string, string>): SignalResult {
  const closes = klines.map((k) => k.close);
  const emaFastPeriod = parseInt(params.ema_fast ?? "9");
  const emaSlowPeriod = parseInt(params.ema_slow ?? "21");
  const atrMult = parseFloat(params.atr_channel ?? "1.5");
  const volCeiling = parseFloat(params.vol_ceiling ?? "6.0") / 100;

  const fastEMA = ema(closes, emaFastPeriod);
  const slowEMA = ema(closes, emaSlowPeriod);
  const atrValues = atr(klines, 14);

  const last = closes[closes.length - 1];
  const currFast = fastEMA[fastEMA.length - 1], currSlow = slowEMA[slowEMA.length - 1];
  const lastATR = atrValues[atrValues.length - 1], atrPct = lastATR / last;
  const trendUp = currFast > currSlow, trendDown = currFast < currSlow;
  const aboveChannel = last > currSlow + atrMult * lastATR;
  const belowChannel = last < currSlow - atrMult * lastATR;
  const volOk = atrPct <= volCeiling;

  let direction: SignalDirection = "NONE", confidence = 0;
  let reason = "Conditions non remplies";

  if (trendUp && aboveChannel && volOk) {
    direction = "LONG";
    confidence = Math.min(1, ((last - currSlow) / lastATR) / atrMult * 0.5 + 0.5);
    reason = `Tendance up, au-dessus du canal ATR (${(atrPct * 100).toFixed(2)}%)`;
  } else if (trendDown && belowChannel && volOk) {
    direction = "SHORT";
    confidence = Math.min(1, ((currSlow - last) / lastATR) / atrMult * 0.5 + 0.5);
    reason = `Tendance down, en-dessous du canal ATR`;
  } else if (atrPct > volCeiling) {
    reason = `Volatilité extrême (${(atrPct * 100).toFixed(2)}%) — entrée interdite`;
  }

  return {
    direction, price: last, timestamp: klines[klines.length - 1].openTime, confidence, reason,
    metadata: { emaFast: currFast, emaSlow: currSlow, atrPct: atrPct * 100, channel: atrMult * lastATR },
  };
}

// ---- Swift Custom Strategy ----

export function swiftCustomSignal(klines: Kline[], params: Record<string, string>): SignalResult {
  const variant = (params.variant as SwiftVariantOption) ?? "mid";
  const base = SWIFT_PRESETS[variant === "auto" ? "mid" : (variant as SwiftVariant)] ?? SWIFT_PRESETS.mid;
  const p = { ...base, ...params };

  const closes = klines.map((k) => k.close);
  const volumes = klines.map((k) => k.volume);
  const emaFastP = parseInt(p.ema_fast ?? "7", 10);
  const emaSlowP = parseInt(p.ema_slow ?? "20", 10);
  const minGapAtr = parseFloat(p.min_gap_atr ?? "0.4");
  const minMomAtr = parseFloat(p.min_momentum_atr ?? "0.7");
  // Bande de volatilité exprimée en % (même unité que atrPct ci-dessous)
  const volFloor = parseFloat(p.vol_floor_pct ?? "0.5");
  const volCeiling = parseFloat(p.vol_ceiling_pct ?? "4.5");
  const adxMin = parseFloat(p.adx_min ?? "0");
  const volumeMult = parseFloat(p.volume_mult ?? "0");

  const fastEMA = ema(closes, emaFastP);
  const slowEMA = ema(closes, emaSlowP);
  const atrValues = atr(klines, 14);
  const adxValues = adx(klines, 14);
  const volSMA = sma(volumes, 20);

  const last = closes[closes.length - 1];
  const lastATR = atrValues[atrValues.length - 1] || last * 0.01;
  const atrPct = (lastATR / last) * 100;
  const currFast = fastEMA[fastEMA.length - 1], currSlow = slowEMA[slowEMA.length - 1];
  const gap = (currFast - currSlow) / lastATR;
  const momentum = (last - currFast) / lastATR;
  const currentADX = adxValues[adxValues.length - 1];
  const volRatio = volumes[volumes.length - 1] / (volSMA[volSMA.length - 1] || 1);

  const trendUp = gap >= minGapAtr, trendDown = gap <= -minGapAtr;
  const momUp = momentum >= minMomAtr, momDown = momentum <= -minMomAtr;
  const volOk = atrPct >= volFloor && atrPct <= volCeiling;
  const adxOk = adxMin <= 0 || currentADX >= adxMin;
  const volumeOk = volumeMult <= 0 || volRatio >= volumeMult;

  let direction: SignalDirection = "NONE", confidence = 0;
  let reason = "Conditions non remplies";

  if (!volOk) {
    reason = atrPct > volCeiling
      ? `Volatilité anormale (${atrPct.toFixed(2)} %) — entrée interdite`
      : `Volatilité trop faible (${atrPct.toFixed(2)} %) — régime de range`;
  } else if (!adxOk) {
    reason = `Tendance insuffisante — ADX ${currentADX.toFixed(1)} < ${adxMin}`;
  } else if (!volumeOk) {
    reason = `Volume insuffisant — x${volRatio.toFixed(2)} < ${volumeMult}`;
  } else if (trendUp && momUp) {
    direction = "LONG";
    confidence = Math.min(1, 0.4 * Math.min(1, gap / minGapAtr) + 0.4 * Math.min(1, momentum / minMomAtr) + 0.2 * Math.min(1, currentADX / 30));
    reason = `Swift ${variant} LONG — gap ${gap.toFixed(2)}×ATR, momentum ${momentum.toFixed(2)}×ATR, ADX ${currentADX.toFixed(1)}`;
  } else if (trendDown && momDown) {
    direction = "SHORT";
    confidence = Math.min(1, 0.4 * Math.min(1, gap / minGapAtr) + 0.4 * Math.min(1, Math.abs(momentum) / minMomAtr) + 0.2 * Math.min(1, currentADX / 30));
    reason = `Swift ${variant} SHORT — gap ${gap.toFixed(2)}×ATR, momentum ${momentum.toFixed(2)}×ATR, ADX ${currentADX.toFixed(1)}`;
  } else if (!trendUp && !trendDown) {
    reason = `Écart EMA insuffisant (${gap.toFixed(2)}×ATR < ${minGapAtr})`;
  } else {
    reason = `Momentum insuffisant (${momentum.toFixed(2)}×ATR < ${minMomAtr})`;
  }

  return {
    direction, price: last, timestamp: klines[klines.length - 1].openTime, confidence, reason,
    metadata: {
      emaFast: currFast, emaSlow: currSlow, gap, momentum, atrPct, adx: currentADX,
      volumeRatio: volRatio, cooldownBars: parseFloat(p.cooldown_bars ?? "5"),
      stopAtr: parseFloat(p.stop_atr ?? "1.0"), takeProfitAtr: parseFloat(p.take_profit_atr ?? "2.0"),
      trailActivationAtr: parseFloat(p.trail_activation_atr ?? "2.0"),
      trailDistanceAtr: parseFloat(p.trail_distance_atr ?? "1.2"),
      riskPerTradePct: parseFloat(p.risk_per_trade_pct ?? "0.75"),
    },
  };
}

// ---- Swift Custom Enhanced ----

/**
 * Swift Custom Améliorée — ossature Swift Custom + filtres de confirmation.
 *
 * Filtres : RSI (zone pullback), MACD (direction histogramme),
 *           Bollinger Bands (%B zone pullback), Volume (confirmation).
 *
 * Les filtres ne déclenchent JAMAIS un signal. Ils confirment ou rejettent
 * le signal produit par le squelette Swift Custom.
 *
 * Chaque filtre peut être désactivé individuellement (rsi_enabled = "off").
 * Un seuil de tolérance souple : 1 seul bloqueur sans confirmation = rejet.
 */
export function swiftCustomEnhancedSignal(klines: Kline[], params: Record<string, string>): SignalResult {
  const base = swiftCustomSignal(klines, params);
  if (base.direction === "NONE") return base;

  const closes = klines.map((k) => k.close);
  const volumes = klines.map((k) => k.volume);
  const last = closes[closes.length - 1];

  const rsiEnabled = params.rsi_enabled !== "off" && params.rsi_enabled !== "0";
  const macdEnabled = params.macd_enabled !== "off" && params.macd_enabled !== "0";
  const bollingerEnabled = params.bollinger_enabled !== "off" && params.bollinger_enabled !== "0";
  const volConfirmEnabled = params.vol_confirm_enabled !== "off" && params.vol_confirm_enabled !== "0";
  const ichiEnabled = params.ichimoku_enabled !== "off" && params.ichimoku_enabled !== "0";

  const anyFilterActive = rsiEnabled || macdEnabled || bollingerEnabled || volConfirmEnabled || ichiEnabled;
  if (!anyFilterActive) return base;

  const blockers: string[] = [], confirmers: string[] = [];
  let adjustedConfidence = base.confidence;

  // Filtre RSI — zone de pullback
  if (rsiEnabled) {
    const rsiVal = rsi(closes, parseInt(params.rsi_period ?? "14", 10));
    const currentRSI = rsiVal[rsiVal.length - 1];
    if (base.direction === "LONG") {
      const lo = parseFloat(params.rsi_buy_min ?? "30"), hi = parseFloat(params.rsi_buy_max ?? "55");
      if (currentRSI >= lo && currentRSI <= hi) confirmers.push(`RSI ${currentRSI.toFixed(1)} OK (pullback LONG ${lo}–${hi})`);
      else { blockers.push(`RSI ${currentRSI.toFixed(1)} hors zone LONG`); adjustedConfidence *= 0.6; }
    } else {
      const lo = parseFloat(params.rsi_sell_min ?? "45"), hi = parseFloat(params.rsi_sell_max ?? "70");
      if (currentRSI >= lo && currentRSI <= hi) confirmers.push(`RSI ${currentRSI.toFixed(1)} OK (SHORT ${lo}–${hi})`);
      else { blockers.push(`RSI ${currentRSI.toFixed(1)} hors zone SHORT`); adjustedConfidence *= 0.6; }
    }
    base.metadata.rsi = currentRSI;
  }

  // Filtre MACD — direction histogramme
  if (macdEnabled) {
    const m = macd(closes, parseInt(params.macd_fast ?? "12", 10), parseInt(params.macd_slow ?? "26", 10), parseInt(params.macd_signal ?? "9", 10));
    const curr = m.histogram[m.histogram.length - 1], prev = m.histogram[m.histogram.length - 2];
    if (base.direction === "LONG") {
      if (curr > prev) confirmers.push(`MACD hist. croissant (${curr.toFixed(4)})`);
      else if (curr > 0) confirmers.push(`MACD hist. positif`);
      else { blockers.push(`MACD hist. baissier`); adjustedConfidence *= 0.5; }
    } else {
      if (curr < prev) confirmers.push(`MACD hist. décroissant`);
      else if (curr < 0) confirmers.push(`MACD hist. négatif`);
      else { blockers.push(`MACD hist. haussier`); adjustedConfidence *= 0.5; }
    }
    base.metadata.macdHist = curr;
  }

  // Filtre Bollinger — %B zone pullback
  if (bollingerEnabled) {
    const bb = bollinger(closes, parseInt(params.bb_period ?? "20", 10), parseFloat(params.bb_mult ?? "2.0"));
    const currPB = bb.percentB[bb.percentB.length - 1];
    if (base.direction === "LONG") {
      if (currPB >= 0.15 && currPB <= 0.60) confirmers.push(`BB %B ${currPB.toFixed(2)} zone pullback LONG`);
      else if (currPB > 0.85) { blockers.push(`BB %B ${currPB.toFixed(2)} surachat`); adjustedConfidence *= 0.6; }
      else confirmers.push(`BB %B ${currPB.toFixed(2)} neutre`);
    } else {
      if (currPB >= 0.40 && currPB <= 0.85) confirmers.push(`BB %B ${currPB.toFixed(2)} zone SHORT`);
      else if (currPB < 0.15) { blockers.push(`BB %B ${currPB.toFixed(2)} survente`); adjustedConfidence *= 0.6; }
      else confirmers.push(`BB %B ${currPB.toFixed(2)} neutre`);
    }
    base.metadata.bbPercentB = currPB;
    base.metadata.bbBandwidth = bb.bandwidth[bb.bandwidth.length - 1];
  }

  // Filtre Volume
  if (volConfirmEnabled) {
    const volSMA = sma(volumes, 20);
    const ratio = volumes[volumes.length - 1] / (volSMA[volSMA.length - 1] || 1);
    const mult = parseFloat(params.vol_confirm_mult ?? "1.2");
    if (ratio >= mult) confirmers.push(`Volume x${ratio.toFixed(1)} ≥ ${mult}`);
    else { blockers.push(`Volume x${ratio.toFixed(1)} < ${mult}`); adjustedConfidence *= 0.7; }
    base.metadata.volConfirmRatio = ratio;
  }

  // Filtre Ichimoku — le nuage est un indicateur, pas un bloqueur.
  // « Au-dessus du nuage on monte, en dessous on descend, dedans on attend. »
  // Indice directionnel ++ : aligné → boost de confiance. Désaligné → noté,
  // mais jamais bloquant. Le nuage éclaire, il ne ferme pas la porte.
  if (ichiEnabled) {
    const st = ichimokuState(klines);
    if (base.direction === "LONG") {
      if (st.trend === "bull" && st.tenkanAboveKijun) {
        confirmers.push(`Ichimoku au-dessus du nuage (épaisseur ${st.cloudThicknessAtr.toFixed(1)} ATR) — indicatif ++`);
        adjustedConfidence = Math.min(1, adjustedConfidence * 1.15);
      } else if (st.trend === "bull") {
        confirmers.push(`Ichimoku au-dessus du nuage — favorable`);
      } else {
        // Nuage neutre ou baissier : on note, on ne bloque pas
        confirmers.push(`Ichimoku ${st.trend} — le nuage ne confirme pas le LONG, mais n'interdit rien`);
      }
    } else {
      if (st.trend === "bear" && !st.tenkanAboveKijun) {
        confirmers.push(`Ichimoku sous le nuage (épaisseur ${st.cloudThicknessAtr.toFixed(1)} ATR) — indicatif ++`);
        adjustedConfidence = Math.min(1, adjustedConfidence * 1.15);
      } else if (st.trend === "bear") {
        confirmers.push(`Ichimoku sous le nuage — favorable`);
      } else {
        confirmers.push(`Ichimoku ${st.trend} — le nuage ne confirme pas le SHORT, mais n'interdit rien`);
      }
    }
    base.metadata.ichiTrend = st.trend === "bull" ? 1 : st.trend === "bear" ? -1 : 0;
    base.metadata.ichiCloudThicknessAtr = st.cloudThicknessAtr;
  }

  // Décision : 2+ bloqueurs ou 1 seul sans confirmation = rejet
  if (blockers.length >= 2 || (blockers.length === 1 && confirmers.length === 0)) {
    return {
      direction: "NONE", price: last,
      timestamp: klines[klines.length - 1].openTime, confidence: 0,
      reason: `Signal ${base.direction} rejeté — ${blockers.join(" | ")}`,
      metadata: { ...base.metadata },
    };
  }

  return {
    ...base,
    confidence: Math.min(1, Math.max(0, adjustedConfidence)),
    reason: `${base.reason} [${confirmers.join(" + ")}]${blockers.length ? ` ⚠️ ${blockers.join(" | ")}` : ""}`,
  };
}

// ---- Signal Router ----

export function generateSignal(type: StrategyType, klines: Kline[], params: Record<string, string>): SignalResult {
  switch (type) {
    case "momentum": return momentumSignal(klines, params);
    case "trend-following": return trendFollowingSignal(klines, params);
    case "breakout": return breakoutSignal(klines, params);
    case "ema-atr": return emaAtrSignal(klines, params);
    case "swift-custom": return swiftCustomSignal(klines, params);
    case "swift-custom-enhanced": return swiftCustomEnhancedSignal(klines, params);
  }
}

// ---- Parameters to Record ----

export function paramsToRecord(params: Array<{ key: string; value: string }>): Record<string, string> {
  const record: Record<string, string> = {};
  for (const p of params) record[p.key] = p.value;
  return record;
}
