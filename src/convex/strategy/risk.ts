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

/* ============================================================
   Simulation Mode Helper
   ============================================================ */

/** Check if a rule should be enforced (skipped in simulation). */
export function isRuleEnforced(
  ruleId: string,
  simulationMode: boolean,
  simulationOverrides?: Record<string, boolean>,
): boolean {
  if (!simulationMode) return true;
  if (simulationOverrides && ruleId in simulationOverrides) {
    return simulationOverrides[ruleId];
  }
  return false;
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

/* ============================================================
   Position Sizing
   ============================================================ */

export type SizingMethod = "fixed-pct" | "kelly" | "atr-risk" | "fixed-usd" | "fractional-stack";

export interface SizingConfig {
  method: SizingMethod;
  riskPerTradePct: number;   // max % du capital risqué par trade
  fixedPct?: number;         // pour fixed-pct: % du capital alloué
  fixedUsd?: number;         // pour fixed-usd: montant fixe
  kellyFraction?: number;    // pour kelly: fraction de Kelly (0.5 = demi-Kelly)
  atrMultiplier?: number;    // pour atr-risk: slippage en ATR
  // Nouveau: mise fractionnelle (3-8% de la stack disponible, max 80%)
  fractionalPct?: number;    // % de la stack dispo (défaut: 5%)
  maxStackUsagePct?: number; // plafond d'utilisation du capital total (défaut: 80%)
  fixedBet?: number;         // mise fixe en USDT (ignore le calcul proportionnel)
}

export function calculatePositionSize(
  equity: number,
  entryPrice: number,
  stopLossPrice: number,
  leverage: number,
  config: SizingConfig,
  historical?: { winRate: number; avgWin: number; avgLoss: number },
): { size: number; riskAmount: number; notional: number } {
  const riskAmount = (equity * config.riskPerTradePct) / 100;
  const slippage = Math.abs(entryPrice - stopLossPrice);
  if (slippage === 0) return { size: 0, riskAmount: 0, notional: 0 };

  let notional = 0;

  switch (config.method) {
    case "fixed-pct": {
      const pct = config.fixedPct ?? config.riskPerTradePct;
      notional = (equity * pct) / 100;
      break;
    }
    case "fixed-usd": {
      notional = config.fixedUsd ?? riskAmount;
      break;
    }
    case "kelly": {
      if (!historical || historical.avgLoss === 0) {
        notional = riskAmount;
        break;
      }
      const w = historical.winRate / 100;
      const r = historical.avgWin / historical.avgLoss;
      const kellyPct = w - (1 - w) / r;
      const fraction = config.kellyFraction ?? 0.5;
      notional = equity * Math.max(0, kellyPct * fraction);
      break;
    }
    case "atr-risk": {
      // Risk per trade / (ATR-based stop distance / entry)
      notional = riskAmount / (slippage / entryPrice);
      break;
    }
    case "fractional-stack": {
      // Mise entre 3% et 8% de la stack disponible
      // Stack dispo = capital total * maxStackUsagePct (défaut 80%)
      // Mise fixe en USDT si fixedBet est défini
      if (config.fixedBet && config.fixedBet > 0) {
        notional = config.fixedBet;
      } else {
        const pct = config.fractionalPct ?? 5; // 5% par défaut
        const maxStack = equity * (config.maxStackUsagePct ?? 80) / 100;
        notional = maxStack * pct / 100;
      }
      break;
    }
  }

  // Cap at risk amount
  const riskBasedNotional = (riskAmount / slippage) * entryPrice;
  notional = Math.min(notional, riskBasedNotional);

  const size = (notional * leverage) / entryPrice;
  return {
    size: Math.round(size * 10000) / 10000,
    riskAmount: Math.round(riskAmount * 100) / 100,
    notional: Math.round(notional * 100) / 100,
  };
}

/* ============================================================
   Per-strategy & Per-asset Risk Limits
   ============================================================ */

export interface StrategyLimits {
  maxMarginPct: number;       // max % du capital dans cette stratégie
  maxLeverage: number;
  maxDailyTrades: number;
  maxPositionSizePct: number;
}

export interface AssetLimits {
  maxExposurePct: number;     // max % de l'exposition totale sur un actif
  maxPositions: number;       // max positions simultanées sur cet actif
}

export interface ExtendedRiskConfig extends RiskConfig {
  strategyLimits: StrategyLimits;
  assetLimits: AssetLimits;
  simulationMode: boolean;    // log violations mais ne bloque pas
  autoPauseOnViolation: boolean;
  maxConsecutiveLosses: number;
  maxDailyOrders: number;
}

export const DEFAULT_EXTENDED_RISK_CONFIG: ExtendedRiskConfig = {
  ...DEFAULT_RISK_CONFIG,
  strategyLimits: {
    maxMarginPct: 30,
    maxLeverage: 5,
    maxDailyTrades: 50,
    maxPositionSizePct: 5,
  },
  assetLimits: {
    maxExposurePct: 40,
    maxPositions: 3,
  },
  simulationMode: false,
  autoPauseOnViolation: true,
  maxConsecutiveLosses: 5,
  maxDailyOrders: 100,
};

export interface ViolationLog {
  ruleId: string;
  ruleName: string;
  severity: "critical" | "warning" | "info";
  message: string;
  blocked: boolean;
}

/** Validate per-strategy limits. */
export function validateStrategyLimits(
  strategyMargin: number,
  strategyTradesToday: number,
  strategyLeverage: number,
  equity: number,
  config: StrategyLimits,
): { allowed: boolean; violations: ViolationLog[] } {
  const violations: ViolationLog[] = [];
  const marginPct = equity > 0 ? (strategyMargin / equity) * 100 : 0;

  if (marginPct > config.maxMarginPct) {
    violations.push({
      ruleId: "strat-margin",
      ruleName: `Limite marge stratégie (${marginPct.toFixed(1)}% > ${config.maxMarginPct}%)`,
      severity: "warning",
      message: `La stratégie utilise ${marginPct.toFixed(1)}% du capital, au-delà de ${config.maxMarginPct}%.`,
      blocked: true,
    });
  }

  if (strategyLeverage > config.maxLeverage) {
    violations.push({
      ruleId: "strat-leverage",
      ruleName: `Levier stratégie (${strategyLeverage}x > ${config.maxLeverage}x)`,
      severity: "critical",
      message: `Levier ${strategyLeverage}x dépasse la limite ${config.maxLeverage}x.`,
      blocked: true,
    });
  }

  if (strategyTradesToday > config.maxDailyTrades) {
    violations.push({
      ruleId: "strat-daily-trades",
      ruleName: `Limite trades/jour stratégie (${strategyTradesToday} > ${config.maxDailyTrades})`,
      severity: "warning",
      message: `${strategyTradesToday} trades aujourd'hui, au-delà de ${config.maxDailyTrades}.`,
      blocked: true,
    });
  }

  return { allowed: violations.every((v) => !v.blocked), violations };
}

/** Validate per-asset limits. */
export function validateAssetLimits(
  assetNotional: number,
  assetPositionCount: number,
  totalNotional: number,
  config: AssetLimits,
): { allowed: boolean; violations: ViolationLog[] } {
  const violations: ViolationLog[] = [];
  const exposurePct = totalNotional > 0 ? (assetNotional / totalNotional) * 100 : 0;

  if (exposurePct > config.maxExposurePct) {
    violations.push({
      ruleId: "asset-exposure",
      ruleName: `Concentration actif (${exposurePct.toFixed(1)}% > ${config.maxExposurePct}%)`,
      severity: "warning",
      message: `Exposition sur cet actif = ${exposurePct.toFixed(1)}%, au-delà de ${config.maxExposurePct}%.`,
      blocked: true,
    });
  }

  if (assetPositionCount >= config.maxPositions) {
    violations.push({
      ruleId: "asset-positions",
      ruleName: `Max positions actif (${assetPositionCount} >= ${config.maxPositions})`,
      severity: "warning",
      message: `${assetPositionCount} positions sur cet actif, maximum ${config.maxPositions}.`,
      blocked: true,
    });
  }

  return { allowed: violations.every((v) => !v.blocked), violations };
}

/** Evaluate auto-pause conditions for a strategy. */
export function evaluateAutoPause(params: {
  consecutiveLosses: number;
  dailyTrades: number;
  strategyDrawdownPct: number;
  config: ExtendedRiskConfig;
}): { shouldPause: boolean; reason?: string } {
  if (params.consecutiveLosses >= params.config.maxConsecutiveLosses) {
    return { shouldPause: true, reason: `${params.consecutiveLosses} pertes consécutives (max ${params.config.maxConsecutiveLosses})` };
  }
  if (params.dailyTrades >= params.config.maxDailyOrders) {
    return { shouldPause: true, reason: `${params.dailyTrades} ordres aujourd'hui (max ${params.config.maxDailyOrders})` };
  }
  if (params.strategyDrawdownPct <= -20) {
    return { shouldPause: true, reason: `Drawdown stratégie ${params.strategyDrawdownPct.toFixed(1)}% (seuil -20%)` };
  }
  return { shouldPause: false };
}

/** Full risk gate combining all checks. Returns blocked + all violations. */
export function evaluateFullRiskGate(
  order: {
    symbol: string;
    side: "BUY" | "SELL";
    size: number;
    price: number;
    leverage: number;
    atrPct?: number;
    strategyId?: string;
  },
  portfolio: PortfolioState,
  strategyContext?: {
    margin: number;
    tradesToday: number;
    consecutiveLosses: number;
    drawdownPct: number;
  },
  assetContext?: {
    assetNotional: number;
    assetPositionCount: number;
  },
  config: ExtendedRiskConfig = DEFAULT_EXTENDED_RISK_CONFIG,
): { allowed: boolean; allViolations: ViolationLog[]; checks: RiskCheck[] } {
  // 1. Core order validation
  const core = validateOrder(order, portfolio, config);
  const allViolations: ViolationLog[] = [];

  if (!core.allowed && core.reason) {
    allViolations.push({
      ruleId: "core-order",
      ruleName: core.reason,
      severity: "critical",
      message: `Ordre bloqué par le risk engine : ${core.reason}`,
      blocked: true,
    });
  }

  // 2. Per-strategy limits
  if (strategyContext && order.strategyId) {
    const stratCheck = validateStrategyLimits(
      strategyContext.margin,
      strategyContext.tradesToday,
      order.leverage,
      portfolio.totalEquity,
      config.strategyLimits,
    );
    allViolations.push(...stratCheck.violations);
  }

  // 3. Per-asset limits
  if (assetContext) {
    const totalNotional = portfolio.positions.reduce((a, p) => a + p.notional, 0) + order.size * order.price;
    const assetCheck = validateAssetLimits(
      assetContext.assetNotional + order.size * order.price,
      assetContext.assetPositionCount + 1,
      totalNotional,
      config.assetLimits,
    );
    allViolations.push(...assetCheck.violations);
  }

  // 4. Simulation mode: log but don't block
  if (config.simulationMode) {
    return {
      allowed: true,
      allViolations: allViolations.map((v) => ({ ...v, blocked: false })),
      checks: core.checks,
    };
  }

  const blocked = allViolations.some((v) => v.blocked) || !core.allowed;
  return { allowed: !blocked, allViolations, checks: core.checks };
}
