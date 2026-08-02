/* ============================================================
   STRATOS — Risk Engine
   Validation des ordres, gestion du kill switch, limites
   d'exposition, perte journalière, drawdown, tailles max.
   ============================================================ */

export interface RiskConfig {
  dailyLossLimitPct: number;      // -3.0%
  maxDrawdownPct: number;         // -12%
  maxExposurePct: number;         // 25% du capital
  maxPositionSizePct: number;     // 2.5% du capital
  maxLeverage: number;            // 5x
  maxMarginPerProviderPct: number; // 70%
  tradingWindowStart: number;     // 07:00 UTC
  tradingWindowEnd: number;       // 21:00 UTC
  maxSlippagePct: number;         // 0.25%
  maxAtrPct: number;              // 6.0%
}

export const DEFAULT_RISK_CONFIG: RiskConfig = {
  dailyLossLimitPct: -3.0,
  maxDrawdownPct: -12.0,
  maxExposurePct: 25.0,
  maxPositionSizePct: 2.5,
  maxLeverage: 5,
  maxMarginPerProviderPct: 70,
  tradingWindowStart: 7,
  tradingWindowEnd: 21,
  maxSlippagePct: 0.25,
  maxAtrPct: 6.0,
};

export interface RiskCheck {
  id: string;
  name: string;
  passed: boolean;
  value: string;
  threshold: string;
  severity: "critical" | "warning" | "info";
}

export interface OrderValidation {
  allowed: boolean;
  checks: RiskCheck[];
  adjustedSize?: number;
  reason?: string;
}

export interface PortfolioState {
  totalEquity: number;
  totalMarginUsed: number;
  dailyPnl: number;
  peakEquity: number;
  currentEquity: number;
  positions: Array<{
    symbol: string;
    side: "LONG" | "SHORT";
    margin: number;
    leverage: number;
    notional: number;
  }>;
  providerMargin: Record<string, number>;
}

export function validateOrder(
  order: {
    symbol: string;
    side: "BUY" | "SELL";
    size: number;
    price: number;
    leverage: number;
    atrPct?: number;
  },
  portfolio: PortfolioState,
  config: RiskConfig = DEFAULT_RISK_CONFIG,
): OrderValidation {
  const checks: RiskCheck[] = [];

  // 1. Kill switch — perte journalière
  const dailyLossPct = portfolio.totalEquity > 0
    ? (portfolio.dailyPnl / portfolio.totalEquity) * 100
    : 0;
  const dailyLossOk = dailyLossPct > config.dailyLossLimitPct;
  checks.push({
    id: "ks-daily-loss",
    name: "Kill switch perte journalière",
    passed: dailyLossOk,
    value: `${dailyLossPct.toFixed(1)} %`,
    threshold: `${config.dailyLossLimitPct} %`,
    severity: dailyLossOk ? "info" : "critical",
  });

  // 2. Kill switch — drawdown cumulé
  const drawdownPct = portfolio.peakEquity > 0
    ? ((portfolio.currentEquity - portfolio.peakEquity) / portfolio.peakEquity) * 100
    : 0;
  const drawdownOk = drawdownPct > config.maxDrawdownPct;
  checks.push({
    id: "ks-drawdown",
    name: "Kill switch drawdown",
    passed: drawdownOk,
    value: `${drawdownPct.toFixed(1)} %`,
    threshold: `${config.maxDrawdownPct} %`,
    severity: drawdownOk ? "info" : "critical",
  });

  // 3. Exposition totale
  const totalNotional = portfolio.positions.reduce((a, p) => a + p.notional, 0);
  const orderNotional = order.size * order.price;
  const newExposurePct = portfolio.totalEquity > 0
    ? ((totalNotional + orderNotional) / portfolio.totalEquity) * 100
    : 0;
  const exposureOk = newExposurePct <= config.maxExposurePct;
  checks.push({
    id: "exposure-total",
    name: "Exposition totale",
    passed: exposureOk,
    value: `${newExposurePct.toFixed(1)} %`,
    threshold: `${config.maxExposurePct} %`,
    severity: exposureOk ? "info" : "warning",
  });

  // 4. Taille max par position
  const positionSizePct = portfolio.totalEquity > 0
    ? (orderNotional / portfolio.totalEquity) * 100
    : 0;
  const sizeOk = positionSizePct <= config.maxPositionSizePct;
  checks.push({
    id: "position-size",
    name: "Taille max par position",
    passed: sizeOk,
    value: `${positionSizePct.toFixed(1)} %`,
    threshold: `${config.maxPositionSizePct} %`,
    severity: sizeOk ? "info" : "warning",
  });

  // 5. Levier max
  const leverageOk = order.leverage <= config.maxLeverage;
  checks.push({
    id: "leverage-max",
    name: "Levier max",
    passed: leverageOk,
    value: `${order.leverage}x`,
    threshold: `${config.maxLeverage}x`,
    severity: leverageOk ? "info" : "critical",
  });

  // 6. Volatilité extrême (ATR)
  if (order.atrPct !== undefined) {
    const volOk = order.atrPct <= config.maxAtrPct;
    checks.push({
      id: "volatilite",
      name: "Volatilité extrême",
      passed: volOk,
      value: `${(order.atrPct * 100).toFixed(1)} %`,
      threshold: `${config.maxAtrPct} %`,
      severity: volOk ? "info" : "warning",
    });
  }

  // 7. Fenêtre de trading
  const now = new Date();
  const utcHour = now.getUTCHours();
  const inWindow = utcHour >= config.tradingWindowStart && utcHour < config.tradingWindowEnd;
  checks.push({
    id: "trading-window",
    name: "Fenêtre de trading",
    passed: inWindow,
    value: `${utcHour}:00 UTC`,
    threshold: `${config.tradingWindowStart}:00 → ${config.tradingWindowEnd}:00 UTC`,
    severity: inWindow ? "info" : "warning",
  });

  const allowed = checks.every((c) => c.passed);
  let adjustedSize = order.size;

  // Si la taille dépasse, ajuster
  if (!sizeOk && portfolio.totalEquity > 0) {
    adjustedSize = (config.maxPositionSizePct / 100) * portfolio.totalEquity / order.price;
  }

  const failedCritical = checks.find((c) => !c.passed && c.severity === "critical");

  return {
    allowed,
    checks,
    adjustedSize: adjustedSize !== order.size ? adjustedSize : undefined,
    reason: failedCritical ? failedCritical.name : undefined,
  };
}

export function evaluateKillSwitch(
  portfolio: PortfolioState,
  config: RiskConfig = DEFAULT_RISK_CONFIG,
): { triggered: boolean; reason?: string } {
  const dailyLossPct = portfolio.totalEquity > 0
    ? (portfolio.dailyPnl / portfolio.totalEquity) * 100
    : 0;
  if (dailyLossPct <= config.dailyLossLimitPct) {
    return { triggered: true, reason: `Perte journalière ${dailyLossPct.toFixed(1)}% ≤ ${config.dailyLossLimitPct}%` };
  }

  const drawdownPct = portfolio.peakEquity > 0
    ? ((portfolio.currentEquity - portfolio.peakEquity) / portfolio.peakEquity) * 100
    : 0;
  if (drawdownPct <= config.maxDrawdownPct) {
    return { triggered: true, reason: `Drawdown cumulé ${drawdownPct.toFixed(1)}% ≤ ${config.maxDrawdownPct}%` };
  }

  return { triggered: false };
}

export function calculateStopLoss(
  entryPrice: number,
  side: "LONG" | "SHORT",
  atr: number,
  multiplier: number,
): number {
  return side === "LONG"
    ? entryPrice - atr * multiplier
    : entryPrice + atr * multiplier;
}

export function calculateTakeProfit(
  entryPrice: number,
  side: "LONG" | "SHORT",
  atr: number,
  multiplier: number,
): number {
  return side === "LONG"
    ? entryPrice + atr * multiplier
    : entryPrice - atr * multiplier;
}

export function calculateTrailingStop(
  currentPrice: number,
  side: "LONG" | "SHORT",
  atr: number,
  multiplier: number,
  currentStop: number,
): number {
  const newStop = side === "LONG"
    ? currentPrice - atr * multiplier
    : currentPrice + atr * multiplier;

  // Trailing stop ne recule jamais (LONG) / ne monte jamais (SHORT)
  if (side === "LONG") {
    return Math.max(newStop, currentStop);
  }
  return Math.min(newStop, currentStop);
}
