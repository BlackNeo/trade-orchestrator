import { describe, it, expect } from "vitest";
import {
  evaluateKillSwitch,
  calculateStopLoss,
  calculateTakeProfit,
  calculateTrailingStop,
  validateOrder,
  validateStrategyLimits,
  validateAssetLimits,
  evaluateAutoPause,
  evaluateFullRiskGate,
  isRuleEnforced,
  DEFAULT_RISK_CONFIG,
  DEFAULT_EXTENDED_RISK_CONFIG,
  type PortfolioState,
  type ExtendedRiskConfig,
} from "./risk";

/* ============================================================
   Tests unitaires — Risk Engine
   Couvre kill switch, stops, validation, sizing, gate
   ============================================================ */

// --- Fixtures ---

function makePortfolio(overrides?: Partial<PortfolioState>): PortfolioState {
  return {
    totalEquity: 10000,
    totalMarginUsed: 500,
    dailyPnl: 50,
    peakEquity: 10000,
    currentEquity: 10000,
    positions: [],
    providerMargin: {},
    ...overrides,
  };
}

describe("evaluateKillSwitch", () => {
  it("ne déclenche pas quand tout est normal", () => {
    const result = evaluateKillSwitch(makePortfolio());
    expect(result.triggered).toBe(false);
  });

  it("déclenche sur perte journalière excessive", () => {
    const result = evaluateKillSwitch(
      makePortfolio({ dailyPnl: -500, totalEquity: 10000 }),
    );
    expect(result.triggered).toBe(true);
    expect(result.reason).toContain("Perte journalière");
  });

  it("déclenche sur drawdown cumulé excessif", () => {
    const result = evaluateKillSwitch(
      makePortfolio({
        currentEquity: 8700,
        peakEquity: 10000,
        dailyPnl: 0,
      }),
    );
    expect(result.triggered).toBe(true);
    expect(result.reason).toContain("Drawdown");
  });

  it("ne déclenche pas sur drawdown modéré", () => {
    const result = evaluateKillSwitch(
      makePortfolio({
        currentEquity: 9500,
        peakEquity: 10000,
        dailyPnl: 0,
      }),
    );
    expect(result.triggered).toBe(false);
  });
});

describe("calculateStopLoss", () => {
  it("LONG : stop = entry - ATR × mult", () => {
    const stop = calculateStopLoss(3000, "LONG", 50, 2);
    expect(stop).toBe(2900);
  });

  it("SHORT : stop = entry + ATR × mult", () => {
    const stop = calculateStopLoss(3000, "SHORT", 50, 2);
    expect(stop).toBe(3100);
  });
});

describe("calculateTakeProfit", () => {
  it("LONG : TP = entry + ATR × mult", () => {
    const tp = calculateTakeProfit(3000, "LONG", 50, 3);
    expect(tp).toBe(3150);
  });

  it("SHORT : TP = entry - ATR × mult", () => {
    const tp = calculateTakeProfit(3000, "SHORT", 50, 3);
    expect(tp).toBe(2850);
  });
});

describe("calculateTrailingStop", () => {
  it("LONG : le stop monte avec le prix", () => {
    const initial = calculateStopLoss(3000, "LONG", 50, 2);
    const updated = calculateTrailingStop(3100, "LONG", 50, 2, initial);
    expect(updated).toBeGreaterThan(initial);
    expect(updated).toBe(3000); // 3100 - 100 = 3000
  });

  it("LONG : le stop ne recule jamais", () => {
    const initial = calculateStopLoss(3000, "LONG", 50, 2); // 2900
    const updated = calculateTrailingStop(2950, "LONG", 50, 2, initial);
    expect(updated).toBe(initial); // ne recule pas
  });

  it("SHORT : le stop baisse avec le prix", () => {
    const initial = calculateStopLoss(3000, "SHORT", 50, 2);
    const updated = calculateTrailingStop(2900, "SHORT", 50, 2, initial);
    expect(updated).toBeLessThan(initial);
    expect(updated).toBe(3000); // 2900 + 100 = 3000
  });
});

describe("validateOrder — core checks", () => {
  // size=0.05 * price=3000 = 150 notional, 150/10000 = 1.5% < 2.5% max
  const order = { symbol: "ETH/USDT", side: "BUY" as const, size: 0.05, price: 3000, leverage: 3 };
  // Fenêtre 0-24 pour éviter les échecs liés au fuseau horaire du test
  const openConfig = { ...DEFAULT_RISK_CONFIG, tradingWindowStart: 0, tradingWindowEnd: 24 };

  it("accepte un ordre normal", () => {
    const result = validateOrder(order, makePortfolio(), openConfig);
    expect(result.allowed).toBe(true);
    expect(result.checks.length).toBeGreaterThanOrEqual(6);
  });

  it("bloque levier excessif", () => {
    const result = validateOrder({ ...order, leverage: 10 }, makePortfolio());
    expect(result.allowed).toBe(false);
    const leverageCheck = result.checks.find((c) => c.id === "leverage-max");
    expect(leverageCheck?.passed).toBe(false);
  });

  it("bloque exposition excessive", () => {
    const bigOrder = { ...order, size: 10, price: 3000 }; // 30k notional, 300% exposure
    const result = validateOrder(bigOrder, makePortfolio());
    const exposureCheck = result.checks.find((c) => c.id === "exposure-total");
    expect(exposureCheck?.passed).toBe(false);
  });

  it("bloque kill switch perte journalière", () => {
    const result = validateOrder(
      order,
      makePortfolio({ dailyPnl: -500, totalEquity: 10000 }),
    );
    expect(result.allowed).toBe(false);
  });
});

describe("validateStrategyLimits", () => {
  it("passe pour une stratégie dans les limites", () => {
    const result = validateStrategyLimits(1000, 5, 3, 10000, {
      maxMarginPct: 30,
      maxLeverage: 5,
      maxDailyTrades: 50,
      maxPositionSizePct: 5,
    });
    expect(result.allowed).toBe(true);
    expect(result.violations.length).toBe(0);
  });

  it("bloque levier excessif", () => {
    const result = validateStrategyLimits(1000, 5, 10, 10000, {
      maxMarginPct: 30,
      maxLeverage: 5,
      maxDailyTrades: 50,
      maxPositionSizePct: 5,
    });
    expect(result.allowed).toBe(false);
    expect(result.violations.some((v) => v.ruleId === "strat-leverage")).toBe(true);
  });

  it("bloque marge excessive", () => {
    const result = validateStrategyLimits(4000, 5, 3, 10000, {
      maxMarginPct: 30,
      maxLeverage: 5,
      maxDailyTrades: 50,
      maxPositionSizePct: 5,
    });
    expect(result.allowed).toBe(false);
    expect(result.violations.some((v) => v.ruleId === "strat-margin")).toBe(true);
  });
});

describe("validateAssetLimits", () => {
  it("passe dans les limites", () => {
    const result = validateAssetLimits(1000, 1, 10000, {
      maxExposurePct: 40,
      maxPositions: 3,
    });
    expect(result.allowed).toBe(true);
  });

  it("bloque concentration excessive", () => {
    const result = validateAssetLimits(5000, 1, 10000, {
      maxExposurePct: 40,
      maxPositions: 3,
    });
    expect(result.allowed).toBe(false);
    expect(result.violations.some((v) => v.ruleId === "asset-exposure")).toBe(true);
  });

  it("bloque trop de positions sur un actif", () => {
    const result = validateAssetLimits(500, 3, 10000, {
      maxExposurePct: 40,
      maxPositions: 3,
    });
    expect(result.allowed).toBe(false);
    expect(result.violations.some((v) => v.ruleId === "asset-positions")).toBe(true);
  });
});

describe("evaluateAutoPause", () => {
  const config = DEFAULT_EXTENDED_RISK_CONFIG;

  it("ne pause pas en conditions normales", () => {
    expect(evaluateAutoPause({ consecutiveLosses: 0, dailyTrades: 1, strategyDrawdownPct: -5, config }).shouldPause).toBe(false);
  });

  it("pause sur pertes consécutives", () => {
    expect(evaluateAutoPause({ consecutiveLosses: 5, dailyTrades: 1, strategyDrawdownPct: -5, config }).shouldPause).toBe(true);
  });

  it("pause sur drawdown stratégie excessif", () => {
    expect(evaluateAutoPause({ consecutiveLosses: 0, dailyTrades: 1, strategyDrawdownPct: -25, config }).shouldPause).toBe(true);
  });

  it("pause sur trop de trades", () => {
    expect(evaluateAutoPause({ consecutiveLosses: 0, dailyTrades: 100, strategyDrawdownPct: -5, config }).shouldPause).toBe(true);
  });
});

describe("isRuleEnforced", () => {
  it("toujours enforced hors simulation", () => {
    expect(isRuleEnforced("ks-daily-loss", false)).toBe(true);
  });

  it("non enforced en simulation par défaut", () => {
    expect(isRuleEnforced("ks-daily-loss", true)).toBe(false);
  });

  it("enforced en simulation si override", () => {
    expect(isRuleEnforced("ks-daily-loss", true, { "ks-daily-loss": true })).toBe(true);
  });
});

describe("evaluateFullRiskGate", () => {
  // size=0.05 * price=3000 = 150 notional, 150/10000 = 1.5% < 2.5% max
  const order = { symbol: "ETH/USDT", side: "BUY" as const, size: 0.05, price: 3000, leverage: 3 };
  const config: ExtendedRiskConfig = {
    ...DEFAULT_EXTENDED_RISK_CONFIG,
    simulationMode: false,
    tradingWindowStart: 0,
    tradingWindowEnd: 24,
  };

  it("passe pour un ordre normal", () => {
    const result = evaluateFullRiskGate(order, makePortfolio(), undefined, undefined, config);
    expect(result.allowed).toBe(true);
  });

  it("bloque levier excessif au niveau gate", () => {
    const result = evaluateFullRiskGate({ ...order, leverage: 10 }, makePortfolio(), undefined, undefined, config);
    expect(result.allowed).toBe(false);
  });

  it("laisse passer en mode simulation malgré les violations", () => {
    const simConfig = { ...config, simulationMode: true };
    const result = evaluateFullRiskGate({ ...order, leverage: 10 }, makePortfolio(), undefined, undefined, simConfig);
    expect(result.allowed).toBe(true); // simulation mode
    expect(result.allViolations.length).toBeGreaterThan(0);
  });
});
