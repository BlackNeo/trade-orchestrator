/* ============================================================
   Tests unitaires — Strategy Copilot
   Couvre : analyzeStrategy (3 modes), checks, score, health
   ============================================================ */

import { describe, it, expect } from "vitest";
import { analyzeStrategy, type CopilotContext } from "./copilot";

function ctx(overrides: Partial<CopilotContext> = {}): CopilotContext {
  return {
    strategyId: "s1",
    strategyName: "Test",
    type: overrides.type ?? "momentum",
    params: overrides.params ?? [],
    pair: overrides.pair ?? "BTC/USDT",
    horizon: overrides.horizon ?? "court",
    provider: overrides.provider ?? "binance",
    timeframe: overrides.timeframe ?? "15m",
    mode: overrides.mode ?? "paper",
    winRate: overrides.winRate ?? 55,
    maxDrawdown: overrides.maxDrawdown ?? -5,
    trades30d: overrides.trades30d ?? 15,
    pnl30dPct: overrides.pnl30dPct ?? 5,
    regime: overrides.regime ?? "neutral",
    capital: overrides.capital ?? 10000,
    leverage: overrides.leverage ?? 3,
  };
}

describe("analyzeStrategy — structure", () => {
  it("retourne un rapport valide", () => {
    const r = analyzeStrategy(ctx());
    expect(r.strategyId).toBe("s1");
    expect(r.health).toBeDefined();
    expect(r.score).toBeGreaterThanOrEqual(0);
    expect(r.score).toBeLessThanOrEqual(100);
    expect(r.findings).toBeInstanceOf(Array);
    expect(r.summary.length).toBeGreaterThan(10);
  });
});

describe("analyzeStrategy — modes", () => {
  it("balanced: rapport valide", () => {
    const r = analyzeStrategy(ctx(), "balanced");
    expect(r.score).toBeGreaterThanOrEqual(0);
    expect(r.mode).toBe("balanced");
  });

  it("strict: accès au mode", () => {
    const r = analyzeStrategy(ctx(), "strict");
    expect(r.mode).toBe("strict");
  });

  it("aggressive: accès au mode", () => {
    const r = analyzeStrategy(ctx(), "aggressive");
    expect(r.mode).toBe("aggressive");
  });
});

describe("analyzeStrategy — détection de problèmes", () => {
  it("drawdown -25% → health = disable", () => {
    const r = analyzeStrategy(ctx({ maxDrawdown: -25 }));
    expect(r.health).toBe("disable");
  });

  it("win rate 25% + 12 trades → findings critiques", () => {
    const r = analyzeStrategy(ctx({ winRate: 25, trades30d: 12 }));
    const crits = r.findings.filter(f => f.severity === "critical");
    expect(crits.length).toBeGreaterThan(0);
  });

  it("PnL -10% → finding warning ou critical", () => {
    const r = analyzeStrategy(ctx({ pnl30dPct: -10 }));
    const negs = r.findings.filter(f => f.rationale.includes("PnL") || f.title.includes("pnl"));
    expect(negs.length).toBeGreaterThan(0);
  });

  it("moins de 5 trades → info", () => {
    const r = analyzeStrategy(ctx({ trades30d: 3 }));
    const infos = r.findings.filter(f => f.severity === "info");
    expect(infos.length).toBeGreaterThan(0);
  });
});

describe("analyzeStrategy — cohérence", () => {
  it("BTC/USDC long + momentum → warning cohérence", () => {
    const r = analyzeStrategy(ctx({ pair: "BTC/USDC", horizon: "long" }));
    const coh = r.findings.filter(f => f.category === "coherence");
    expect(coh.length).toBeGreaterThan(0);
  });

  it("timeframe 1d + horizon court → avertissement", () => {
    const r = analyzeStrategy(ctx({ timeframe: "1d", horizon: "court" }));
    const tfIssues = r.findings.filter(f => f.title.includes("timeframe"));
    expect(tfIssues.length).toBeGreaterThan(0);
  });
});

describe("analyzeStrategy — bear market", () => {
  it("bear + stop serré → findings", () => {
    const r = analyzeStrategy(ctx({
      regime: "bear",
      params: [{ key: "atr_stop", value: "1.5" }],
    }));
    const regimeIssues = r.findings.filter(f => f.rationale.toLowerCase().includes("baissier"));
    expect(regimeIssues.length).toBeGreaterThan(0);
  });
});

describe("analyzeStrategy — typologie stratégie", () => {
  it("momentum: ne crash pas", () => {
    const r = analyzeStrategy(ctx({ type: "momentum" }));
    expect(r).toBeDefined();
  });

  it("trend-following: ne crash pas", () => {
    const r = analyzeStrategy(ctx({ type: "trend-following" }));
    expect(r).toBeDefined();
  });

  it("breakout: ne crash pas", () => {
    const r = analyzeStrategy(ctx({ type: "breakout" }));
    expect(r).toBeDefined();
  });

  it("ema-atr: ne crash pas", () => {
    const r = analyzeStrategy(ctx({ type: "ema-atr" }));
    expect(r).toBeDefined();
  });
});

describe("analyzeStrategy — paramètres recommandés", () => {
  it("actionItems contient des actions quand il y a des problèmes", () => {
    const r = analyzeStrategy(ctx({ maxDrawdown: -25 }));
    expect(r.actionItems.length).toBeGreaterThan(0);
  });
});

describe("analyzeStrategy — findings", () => {
  it("chaque finding a un rationale non vide", () => {
    const r = analyzeStrategy(ctx({ maxDrawdown: -25 }));
    for (const f of r.findings) {
      expect(f.rationale.length).toBeGreaterThan(5);
    }
  });

  it("summary est une string non vide", () => {
    const r = analyzeStrategy(ctx({ strategyName: "Mon Momentum" }));
    expect(r.summary.length).toBeGreaterThan(5);
  });
});

describe("analyzeStrategy — tier investisseur (petits porteurs)", () => {
  it("capital 150 USD → tier starter, finding capital", () => {
    const r = analyzeStrategy(ctx({ capital: 150 }));
    expect(r.findings.some((f) => f.title.includes("capital"))).toBe(true);
  });

  it("capital 600 USD → tier small, finding 'tier small'", () => {
    const r = analyzeStrategy(ctx({ capital: 600 }));
    expect(r.findings.some((f) => f.title.toLowerCase().includes("small"))).toBe(true);
  });

  it("levier 7× avec capital 150 USD → critique (dépasse starter.maxLeverage)", () => {
    const r = analyzeStrategy(ctx({ capital: 150, leverage: 7 }));
    expect(r.findings.some((f) => f.title.includes("leverage") && f.severity === "critical")).toBe(true);
  });

  it("risk_per_trade_pct = 5 % avec capital 150 USD → critique (dépasse 0,5 %)", () => {
    const r = analyzeStrategy(ctx({
      capital: 150,
      params: [{ key: "risk_per_trade_pct", value: "5" }],
    }));
    expect(r.findings.some((f) => f.title.includes("risk_per_trade_pct") && f.severity === "critical")).toBe(true);
  });

  it("risk_per_trade_pct = 0,5 % avec capital 600 USD → pas de critique tier", () => {
    const r = analyzeStrategy(ctx({
      capital: 600,
      leverage: 2,
      params: [{ key: "risk_per_trade_pct", value: "0.5" }],
    }));
    const tierCrits = r.findings.filter(
      (f) => f.severity === "critical" && (f.title.includes("risk_per_trade_pct") || f.title.includes("leverage")),
    );
    expect(tierCrits.length).toBe(0);
  });

  it("capital 600 USD → tier small : on cite la doctrine du financier dans le finding", () => {
    const r = analyzeStrategy(ctx({ capital: 600, leverage: 2 }));
    const tierFinding = r.findings.find((f) => f.title.includes("small"));
    expect(tierFinding).toBeDefined();
    expect(tierFinding!.detail).toContain("petit porteur");
  });
});

describe("analyzeStrategy — citation du financier et doctrine 'marché plat = silence'", () => {
  it("régime neutre → résumé cite la doctrine 'quand c'est neutre, on joue pas'", () => {
    const r = analyzeStrategy(ctx({
      regime: "neutral",
      params: [{ key: "atr_stop", value: "2" }],
      adx: 14,
      atrPct: 0.3,
    }));
    expect(
      r.summary.includes("neutre") && r.summary.includes("joue pas"),
    ).toBe(true);
  });

  it("bull run → résumé contient la citation 'tu montes'", () => {
    const r = analyzeStrategy(ctx({
      regime: "bull",
      regimeConfidence: 0.8,
      winRate: 50,
      trades30d: 20,
      pnl30dPct: 8,
    }));
    expect(r.summary).toContain("tu montes");
  });

  it("marché baissier → résumé contient 'tu descends' et la sobriété", () => {
    const r = analyzeStrategy(ctx({
      regime: "bear",
      regimeConfidence: 0.7,
      leverage: 2,
      params: [{ key: "risk_per_trade_pct", value: "0.5" }],
    }));
    expect(r.summary).toContain("tu descends");
  });
});
