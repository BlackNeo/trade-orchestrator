/* ============================================================
   STRATOS — Strategy Engine
   Calcul d'indicateurs et génération de signaux.
   Compatible avec les 4 approches : momentum, trend-following,
   breakout, ema-atr.
   ============================================================ */

export type StrategyType =
  | "momentum"
  | "trend-following"
  | "breakout"
  | "ema-atr"
  | "swift-custom";
export type SignalDirection = "LONG" | "SHORT" | "NONE";

// ---- Swift Custom family ----

export type SwiftVariant = "fast" | "mid" | "prudent";
export type SwiftVariantOption = "auto" | SwiftVariant;

export const SWIFT_VARIANTS: SwiftVariant[] = ["fast", "mid", "prudent"];
/** Valeur « auto » = cadence choisie par le sélecteur de régime à chaque cycle. */
export const SWIFT_VARIANT_OPTIONS: SwiftVariantOption[] = ["auto", ...SWIFT_VARIANTS];

/**
 * Presets « Swift Custom » — un seul squelette (EMA + momentum + bande ATR),
 * trois réglages de réactivité. Triplet : stop ×ATR / EMA rapide / EMA lente.
 * Tous les seuils sont normalisés (×ATR ou %) : robustes d'une paire à l'autre.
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
};

/** Params d'une cadence sous forme de paires key/value (pour l'UI et la persistance). */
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
  confidence: number; // 0-1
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
    if (i < period - 1) {
      result.push(NaN);
      continue;
    }
    const slice = values.slice(i - period + 1, i + 1);
    result.push(slice.reduce((a, b) => a + b, 0) / period);
  }
  return result;
}

export function atr(klines: Kline[], period: number = 14): number[] {
  const trs: number[] = [];
  for (let i = 0; i < klines.length; i++) {
    if (i === 0) {
      trs.push(klines[i].high - klines[i].low);
      continue;
    }
    const prev = klines[i - 1];
    const curr = klines[i];
    trs.push(
      Math.max(
        curr.high - curr.low,
        Math.abs(curr.high - prev.close),
        Math.abs(curr.low - prev.close),
      ),
    );
  }
  return ema(trs, period);
}

export function rsi(closes: number[], period: number = 14): number[] {
  const result: number[] = [];
  let avgGain = 0;
  let avgLoss = 0;

  for (let i = 0; i < closes.length; i++) {
    if (i === 0) {
      result.push(NaN);
      continue;
    }
    const change = closes[i] - closes[i - 1];
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? -change : 0;

    if (i <= period) {
      avgGain += gain;
      avgLoss += loss;
      if (i < period) {
        result.push(NaN);
        continue;
      }
      avgGain /= period;
      avgLoss /= period;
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

  const plusDM: number[] = [];
  const minusDM: number[] = [];
  const tr: number[] = [];

  for (let i = 1; i < klines.length; i++) {
    const upMove = highs[i] - highs[i - 1];
    const downMove = lows[i - 1] - lows[i];
    plusDM.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDM.push(downMove > upMove && downMove > 0 ? downMove : 0);
    tr.push(
      Math.max(
        highs[i] - lows[i],
        Math.abs(highs[i] - closes[i - 1]),
        Math.abs(lows[i] - closes[i - 1]),
      ),
    );
  }

  const smoothTR = ema(tr, period);
  const smoothPlusDM = ema(plusDM, period);
  const smoothMinusDM = ema(minusDM, period);

  const dx: number[] = [];
  for (let i = 0; i < smoothTR.length; i++) {
    if (smoothTR[i] === 0) {
      dx.push(0);
      continue;
    }
    const plusDI = (smoothPlusDM[i] / smoothTR[i]) * 100;
    const minusDI = (smoothMinusDM[i] / smoothTR[i]) * 100;
    const sum = plusDI + minusDI;
    dx.push(sum === 0 ? 0 : (Math.abs(plusDI - minusDI) / sum) * 100);
  }

  return ema(dx, period);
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
      ? adx(klines, 14)[adx(klines, 14).length - 1] > 25
      : true;

  const volOk = currentVol > avgVol * volumeMult;
  const rsiOk = currentRSI >= rsiZone[0] && currentRSI <= rsiZone[1];

  let direction: SignalDirection = "NONE";
  let confidence = 0;
  let reason = "Conditions non remplies";

  if (momentum > threshold && volOk && rsiOk && trendOk) {
    direction = "LONG";
    confidence = Math.min(1, momentum / threshold * 0.5 + (currentRSI - rsiZone[0]) / (rsiZone[1] - rsiZone[0]) * 0.3 + (currentVol / avgVol - 1) * 0.2);
    reason = `Momentum ${momentum * 100}%, RSI ${currentRSI.toFixed(1)}, vol x${(currentVol / avgVol).toFixed(1)}`;
  } else if (momentum < -threshold && volOk && trendOk) {
    direction = "SHORT";
    confidence = Math.min(1, Math.abs(momentum) / threshold * 0.5);
    reason = `Momentum ${momentum * 100}%`;
  } else if (Math.abs(momentum) < exitThreshold) {
    reason = `Momentum épuisé (${momentum * 100}%)`;
  }

  return {
    direction,
    price: last,
    timestamp: klines[klines.length - 1].openTime,
    confidence,
    reason,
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
  const prevFast = fastEMA[fastEMA.length - 2];
  const prevSlow = slowEMA[slowEMA.length - 2];
  const currFast = fastEMA[fastEMA.length - 1];
  const currSlow = slowEMA[slowEMA.length - 1];
  const currentADX = adxValues[adxValues.length - 1];

  const crossover = prevFast <= prevSlow && currFast > currSlow;
  const undercross = prevFast >= prevSlow && currFast < currSlow;
  const adxOk = currentADX >= adxMin;

  let direction: SignalDirection = "NONE";
  let confidence = 0;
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
    direction,
    price: last,
    timestamp: klines[klines.length - 1].openTime,
    confidence,
    reason,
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
  const prevHigh = rangeHigh;
  const prevLow = rangeLow;
  const volOk = volumes[volumes.length - 1] > volSMA[volSMA.length - 1] * volumeMult;
  const atrPct = atrValues[atrValues.length - 1] / last;
  const atrOk = atrPct >= atrMin;

  let direction: SignalDirection = "NONE";
  let confidence = 0;
  let reason = "Pas de breakout";

  if (last > prevHigh * (1 + breakoutPct) && volOk && atrOk) {
    direction = "LONG";
    confidence = Math.min(1, ((last - prevHigh) / prevHigh) / breakoutPct * 0.5 + 0.5);
    reason = `Breakout haut ${(last / prevHigh - 1) * 100}%, vol x${(volumes[volumes.length - 1] / volSMA[volSMA.length - 1]).toFixed(1)}`;
  } else if (last < prevLow * (1 - breakoutPct) && volOk && atrOk) {
    direction = "SHORT";
    confidence = Math.min(1, ((prevLow - last) / prevLow) / breakoutPct * 0.5 + 0.5);
    reason = `Breakout bas ${(1 - last / prevLow) * 100}%`;
  }

  return {
    direction,
    price: last,
    timestamp: klines[klines.length - 1].openTime,
    confidence,
    reason,
    metadata: { rangeHigh, rangeLow, breakoutPct: (last / prevHigh - 1) * 100, atrPct: atrPct * 100 },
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
  const currFast = fastEMA[fastEMA.length - 1];
  const currSlow = slowEMA[slowEMA.length - 1];
  const lastATR = atrValues[atrValues.length - 1];
  const atrPct = lastATR / last;

  const trendUp = currFast > currSlow;
  const trendDown = currFast < currSlow;
  const aboveChannel = last > currSlow + atrMult * lastATR;
  const belowChannel = last < currSlow - atrMult * lastATR;
  const volOk = atrPct <= volCeiling;

  let direction: SignalDirection = "NONE";
  let confidence = 0;
  let reason = "Conditions non remplies";

  if (trendUp && aboveChannel && volOk) {
    direction = "LONG";
    confidence = Math.min(1, ((last - currSlow) / lastATR) / atrMult * 0.5 + 0.5);
    reason = `Tendance up, au-dessus du canal ATR (${atrPct * 100}%)`;
  } else if (trendDown && belowChannel && volOk) {
    direction = "SHORT";
    confidence = Math.min(1, ((currSlow - last) / lastATR) / atrMult * 0.5 + 0.5);
    reason = `Tendance down, en-dessous du canal ATR`;
  } else if (atrPct > volCeiling) {
    reason = `Volatilité extrême (${atrPct * 100}%) — entrée interdite`;
  }

  return {
    direction,
    price: last,
    timestamp: klines[klines.length - 1].openTime,
    confidence,
    reason,
    metadata: { emaFast: currFast, emaSlow: currSlow, atrPct: atrPct * 100, channel: atrMult * lastATR },
  };
}

// ---- Swift Custom Strategy ----

/**
 * Squelette commun Swift Custom :
 *   Tendance  → écart EMA rapide / EMA lente ≥ min_gap_atr × ATR
 *   Impulsion → prix vs EMA rapide ≥ min_momentum_atr × ATR
 *   Volatilité→ ATR % dans [vol_floor_pct, vol_ceiling_pct]
 *   Filtres   → ADX (optionnel) + volume (optionnel)
 * La cadence (variant) fournit le preset de base ; les params utilisateur
 * écrasent les clés qu'ils fixent explicitement.
 */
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
  const volFloor = parseFloat(p.vol_floor_pct ?? "0.5") / 100;
  const volCeiling = parseFloat(p.vol_ceiling_pct ?? "4.5") / 100;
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
  const currFast = fastEMA[fastEMA.length - 1];
  const currSlow = slowEMA[slowEMA.length - 1];
  const gap = (currFast - currSlow) / lastATR;
  const momentum = (last - currFast) / lastATR;
  const currentADX = adxValues[adxValues.length - 1];
  const volRatio = volumes[volumes.length - 1] / (volSMA[volSMA.length - 1] || 1);

  const trendUp = gap >= minGapAtr;
  const trendDown = gap <= -minGapAtr;
  const momUp = momentum >= minMomAtr;
  const momDown = momentum <= -minMomAtr;
  const volOk = atrPct >= volFloor && atrPct <= volCeiling;
  const adxOk = adxMin <= 0 || currentADX >= adxMin;
  const volumeOk = volumeMult <= 0 || volRatio >= volumeMult;

  let direction: SignalDirection = "NONE";
  let confidence = 0;
  let reason = "Conditions non remplies";

  if (!volOk) {
    reason =
      atrPct > volCeiling
        ? `Volatilité anormale (${atrPct.toFixed(2)} % > ${volCeiling} %) — entrée interdite`
        : `Volatilité trop faible (${atrPct.toFixed(2)} %) — régime de range`;
  } else if (!adxOk) {
    reason = `Tendance insuffisante — ADX ${currentADX.toFixed(1)} < ${adxMin}`;
  } else if (!volumeOk) {
    reason = `Volume insuffisant — x${volRatio.toFixed(2)} < ${volumeMult}`;
  } else if (trendUp && momUp) {
    direction = "LONG";
    confidence = Math.min(
      1,
      0.4 * Math.min(1, gap / minGapAtr) +
        0.4 * Math.min(1, momentum / minMomAtr) +
        0.2 * Math.min(1, currentADX / 30),
    );
    reason = `Swift ${variant} LONG — gap ${gap.toFixed(2)}×ATR, momentum ${momentum.toFixed(2)}×ATR, ADX ${currentADX.toFixed(1)}`;
  } else if (trendDown && momDown) {
    direction = "SHORT";
    confidence = Math.min(
      1,
      0.4 * Math.min(1, gap / minGapAtr) +
        0.4 * Math.min(1, Math.abs(momentum) / minMomAtr) +
        0.2 * Math.min(1, currentADX / 30),
    );
    reason = `Swift ${variant} SHORT — gap ${gap.toFixed(2)}×ATR, momentum ${momentum.toFixed(2)}×ATR, ADX ${currentADX.toFixed(1)}`;
  } else if (!trendUp && !trendDown) {
    reason = `Écart EMA insuffisant (${gap.toFixed(2)}×ATR < ${minGapAtr})`;
  } else {
    reason = `Momentum insuffisant (${momentum.toFixed(2)}×ATR < ${minMomAtr})`;
  }

  return {
    direction,
    price: last,
    timestamp: klines[klines.length - 1].openTime,
    confidence,
    reason,
    metadata: {
      emaFast: currFast,
      emaSlow: currSlow,
      gap,
      momentum,
      atrPct,
      adx: currentADX,
      volumeRatio: volRatio,
      cooldownBars: parseFloat(p.cooldown_bars ?? "5"),
      stopAtr: parseFloat(p.stop_atr ?? "1.0"),
      takeProfitAtr: parseFloat(p.take_profit_atr ?? "2.0"),
      trailActivationAtr: parseFloat(p.trail_activation_atr ?? "2.0"),
      trailDistanceAtr: parseFloat(p.trail_distance_atr ?? "1.2"),
      riskPerTradePct: parseFloat(p.risk_per_trade_pct ?? "0.75"),
    },
  };
}

// ---- Signal Router ----

export function generateSignal(
  type: StrategyType,
  klines: Kline[],
  params: Record<string, string>,
): SignalResult {
  switch (type) {
    case "momentum":
      return momentumSignal(klines, params);
    case "trend-following":
      return trendFollowingSignal(klines, params);
    case "breakout":
      return breakoutSignal(klines, params);
    case "ema-atr":
      return emaAtrSignal(klines, params);
    case "swift-custom":
      return swiftCustomSignal(klines, params);
  }
}

// ---- Parameters to Record ----

export function paramsToRecord(params: Array<{ key: string; value: string }>): Record<string, string> {
  const record: Record<string, string> = {};
  for (const p of params) {
    record[p.key] = p.value;
  }
  return record;
}
