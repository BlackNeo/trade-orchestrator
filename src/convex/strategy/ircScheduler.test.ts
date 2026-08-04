import { describe, it, expect } from "vitest";
import {
  IRC_MAX_DURATION_SEC,
  IRC_MIN_DURATION_SEC,
  IRC_MIN_GAP_SEC,
  IRC_PRIORITY_PAIRS,
  IRC_DEFAULT_CAPITAL_POLICY,
  ircRandomSessionDuration,
  ircOptimizedCapital,
  ircRandomPair,
  planIrcSession,
  shouldHaltIrcSession,
  decideIrcAutotune,
  isIrcSessionExpired,
} from "./ircScheduler";
import { TIER_LIMITS, type InvestorTier } from "./manage";
import type { MacroRegime } from "./regime";

/* ============================================================
   Tests unitaires — IRC Scheduler (V3.3)
   Séances démo auto-pilotées, durées 30 min—4 h, ML fullcontrol.
   ============================================================ */

// RNG déterministe (testable)
function fakeRand(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return (s % 1_000_000) / 1_000_000;
  };
}

describe("Constantes IRC", () => {
  it("bornes de durée [30 min, 4 h]", () => {
    expect(IRC_MIN_DURATION_SEC).toBe(30 * 60);
    expect(IRC_MAX_DURATION_SEC).toBe(4 * 60 * 60);
  });
  it("gap minimal entre deux sessions = 5 min", () => {
    expect(IRC_MIN_GAP_SEC).toBe(5 * 60);
  });
  it("top 30 paires utilisées", () => {
    expect(IRC_PRIORITY_PAIRS.length).toBe(30);
    expect(IRC_PRIORITY_PAIRS[0]).toBe("BTC/USDT");
    expect(IRC_PRIORITY_PAIRS).toContain("INJ/USDT");
  });
});

describe("ircOptimizedCapital — capital de référence", () => {
  it("défaut : tier small + bornes alignées", () => {
    const r = ircOptimizedCapital();
    expect(IRC_DEFAULT_CAPITAL_POLICY.tier).toBe("small");
    expect(r.tierLimits).toEqual(TIER_LIMITS.small);
    expect(r.leverage).toBe(TIER_LIMITS.small.maxLeverage);
    expect(r.riskPerTradePct).toBe(TIER_LIMITS.small.maxRiskPerTradePct);
  });

  it("personnalisable : tier→limites cohérentes (starter < ... < large)", () => {
    const caps = ["starter", "small", "standard", "large"] as InvestorTier[];
    const leverages = caps.map((t) =>
      ircOptimizedCapital({ tier: t, capitalUsd: TIER_LIMITS[t].minInvestment, rationale: ":" }).leverage,
    );
    expect(leverages[0]).toBeLessThanOrEqual(leverages[1]);
    expect(leverages[1]).toBeLessThanOrEqual(leverages[2]);
    expect(leverages[2]).toBeLessThanOrEqual(leverages[3]);
  });
});

describe("ircRandomSessionDuration — distribution", () => {
  it("tire des durées toujours dans la plage autorisée", () => {
    const rand = fakeRand(42);
    for (let i = 0; i < 200; i++) {
      const d = ircRandomSessionDuration(rand());
      expect(d).toBeGreaterThanOrEqual(IRC_MIN_DURATION_SEC);
      expect(d).toBeLessThanOrEqual(IRC_MAX_DURATION_SEC);
    }
  });
  it("borne haute = 4 h", () => {
    expect(ircRandomSessionDuration(1)).toBeLessThanOrEqual(IRC_MAX_DURATION_SEC);
  });
  it("borne basse = 30 min", () => {
    expect(ircRandomSessionDuration(0)).toBeGreaterThanOrEqual(IRC_MIN_DURATION_SEC);
  });
});

describe("ircRandomPair — priorité 30 paires", () => {
  it("toujours dans la liste", () => {
    const rand = fakeRand(7);
    for (let i = 0; i < 50; i++) {
      expect(IRC_PRIORITY_PAIRS).toContain(ircRandomPair(rand));
    }
  });
});

describe("planIrcSession — cohérence du plan", () => {
  it("respecte le tier injecté (capital + leverage + risk)", () => {
    const plan = planIrcSession({
      rand: Math.random,
      strategyType: "momentum",
      horizon: "court",
      regime: "neutral" as MacroRegime,
      initialParams: [],
      capitalPolicy: { tier: "starter", capitalUsd: 100, rationale: "" },
    });
    expect(plan.tier).toBe("starter");
    expect(plan.capitalUsd).toBe(100);
    expect(plan.leverage).toBeLessThanOrEqual(TIER_LIMITS.starter.maxLeverage);
    expect(plan.riskPerTradePct).toBeLessThanOrEqual(TIER_LIMITS.starter.maxRiskPerTradePct);
  });

  it("sessionId, startAt, endAt cohérents (startAt + durationSec = endAt)", () => {
    const now = 1_700_000_000_000;
    const plan = planIrcSession({
      durationSec: 1800,
      strategyType: "momentum",
      horizon: "court",
      regime: "neutral" as MacroRegime,
      initialParams: [],
      nowMs: now,
    });
    expect(plan.startAt).toBe(now);
    expect(plan.endAt - plan.startAt).toBe(1800 * 1000);
  });
});

describe("shouldHaltIrcSession — emergency brake", () => {
  it("déclenche si drawdown sévère", () => {
    const halt = shouldHaltIrcSession(
      { drawdownPct: -30, atrPct: 0, dailyLossPct: -10, weeklyLossPct: -10, consecutiveStopOuts: 0 },
      250,
    );
    expect(halt.triggered).toBe(true);
    expect(["halt_all_strategies", "halt_new_entries_only"]).toContain(halt.action);
  });

  it("déclenche sur volatilité extrême (ATR spike)", () => {
    const halt = shouldHaltIrcSession(
      { drawdownPct: -3, atrPct: 6, dailyLossPct: -1, weeklyLossPct: -1, consecutiveStopOuts: 0 },
      250,
    );
    expect(halt.triggered).toBe(true);
    expect(halt.reason).toContain("ATR");
  });

  it("déclenche sur stop-outs consécutifs (>= 5)", () => {
    const halt = shouldHaltIrcSession(
      { drawdownPct: 0, atrPct: 0, dailyLossPct: 0, weeklyLossPct: 0, consecutiveStopOuts: 5 },
      250,
    );
    expect(halt.triggered).toBe(true);
  });

  it("ne déclenche pas en conditions nominales", () => {
    const halt = shouldHaltIrcSession(
      { drawdownPct: -5, atrPct: 1, dailyLossPct: -0.5, weeklyLossPct: -2, consecutiveStopOuts: 1 },
      250,
    );
    expect(halt.triggered).toBe(false);
    expect(halt.action).toBe("ok");
  });
});

describe("decideIrcAutotune — fullcontrol vs observe", () => {
  const patch = {
    strategyType: "momentum" as const,
    distributionKey: "momentum|court|bull",
    projectedExpectancyPct: 2,
    recommendedParams: [{ key: "rsi_period", value: "10" }],
    adjustments: [{ paramKey: "rsi_period", oldValue: "14", newValue: "10", rationale: "meilleur PF" }],
    rationale: "Cluster bull identifié",
    confidence: 0.7,
    observations: 12,
  };

  it("fullcontrol : applique si confiance ≥ 55 % et ajustements présents", () => {
    const r = decideIrcAutotune(patch, "fullcontrol");
    expect(r.apply).toBe(true);
    expect(r.reason).toContain("fullcontrol");
  });

  it("observe : n'applique jamais", () => {
    const r = decideIrcAutotune(patch, "observe");
    expect(r.apply).toBe(false);
    expect(r.reason).toContain("observe");
  });

  it("refuse si confiance < 55 %", () => {
    const r = decideIrcAutotune({ ...patch, confidence: 0.4 }, "fullcontrol");
    expect(r.apply).toBe(false);
    expect(r.reason).toContain("55");
  });

  it("refuse si pas de patch", () => {
    expect(decideIrcAutotune(null, "fullcontrol").apply).toBe(false);
  });
});

describe("isIrcSessionExpired — garde-fou de clôture", () => {
  it("ne clôture pas une session dont la fenêtre est encore ouverte", () => {
    expect(isIrcSessionExpired({ endsAt: 2_000 }, 1_999)).toBe(false);
  });

  it("clôture une session ouverte exactement à son échéance", () => {
    expect(isIrcSessionExpired({ endsAt: 2_000 }, 2_000)).toBe(true);
  });

  it("ne reclôture jamais une session déjà clôturée", () => {
    expect(isIrcSessionExpired({ endsAt: 1_000, closedAt: 1_001 }, 2_000)).toBe(false);
  });
});

describe("IRC_DEFAULT_CAPITAL_POLICY — défaut petit porteur", () => {
  it("petite porteur par défaut (tier small)", () => {
    expect(IRC_DEFAULT_CAPITAL_POLICY.tier).toBe("small");
    expect(IRC_DEFAULT_CAPITAL_POLICY.capitalUsd).toBeLessThanOrEqual(500);
  });
});
