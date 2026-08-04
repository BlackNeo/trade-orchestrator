import { describe, it, expect } from "vitest";
import {
  DEFAULT_MANAGEMENT_CONFIG,
  targetBand,
  manageStopLevel,
  describeStopManagement,
  calmMarketGate,
  temperEuphoria,
  soberRisk,
  expectancy,
  requiredRewardRisk,
  signalThrottle,
  regimeReadiness,
  managementConfigFromParams,
  TIER_LIMITS,
  investorTierFromCapital,
  capForTier,
  FINANCIER_QUOTE,
  emergencyBrake,
  DEFAULT_EMERGENCY_CONFIG,
  type EmergencyBrakeInput,
  staleExit,
  type StalePositionInput,
} from "./manage";

/* ============================================================
   Tests unitaires — Gestion de la méthode (garde-fous « zen »)
   « Le but n'est pas d'aller vite : c'est d'aller loin. »
   ============================================================ */

describe("targetBand — 10–15 % est un très bon score", () => {
  it("définit la bande 10–15 % comme bon score, 20–30 % comme bonus", () => {
    const r = targetBand("neutral");
    expect(r.good.minPct).toBe(10);
    expect(r.good.maxPct).toBe(15);
    expect(r.extended.minPct).toBe(20);
    expect(r.extended.maxPct).toBe(30);
  });

  it("bull run : la bande étendue est réaliste, on ne rate rien", () => {
    const r = targetBand("bull");
    expect(r.realistic).toBe(true);
    expect(r.note).toContain("très bon score");
  });

  it("bear : la bande étendue n'est pas une exigence", () => {
    const r = targetBand("bear");
    expect(r.realistic).toBe(false);
    expect(r.note).toContain("on ne les court pas");
  });

  it("régime inconnu → conservateur", () => {
    expect(targetBand(undefined).realistic).toBe(false);
  });
});

describe("manageStopLevel — SL recalculé pour couvrir à minima les pertes", () => {
  const entry = 100;
  const initialRisk = 2; // stop initial à 98 (LONG)

  it("avant 1R, le stop initial reste en place", () => {
    const stop = manageStopLevel({ entryPrice: entry, side: "LONG", currentR: 0.5, currentStop: 98, initialRisk });
    expect(stop).toBe(98);
  });

  it("à 1R, le stop est recalculé au point d'entrée (zéro perte)", () => {
    const stop = manageStopLevel({ entryPrice: entry, side: "LONG", currentR: 1.0, currentStop: 98, initialRisk });
    expect(stop).toBe(100);
  });

  it("à 1.5R, le stop est verrouillé à entrée + 0.5R (gain sécurisé)", () => {
    const stop = manageStopLevel({ entryPrice: entry, side: "LONG", currentR: 1.5, currentStop: 100, initialRisk });
    expect(stop).toBe(101);
  });

  it("ne recule jamais (SHORT) : min au lieu de max", () => {
    const stop = manageStopLevel({ entryPrice: entry, side: "SHORT", currentR: 1.5, currentStop: 100, initialRisk });
    expect(stop).toBe(99);
  });

  it("décrit l'état de gestion en langage humain", () => {
    expect(describeStopManagement(1.1)).toContain("stop recalculé au point d'entrée");
    expect(describeStopManagement(0.3)).toContain("le risque est intact");
  });
});

describe("calmMarketGate — ne pas jouer si le marché est trop calme", () => {
  it("ADX et ATR trop bas → on n'invente pas du mouvement", () => {
    const r = calmMarketGate({ adx: 14, atrPct: 0.2 });
    expect(r.tradable).toBe(false);
    expect(r.reason).toContain("trop calme");
  });

  it("ADX faible seul → pas de direction", () => {
    const r = calmMarketGate({ adx: 16, atrPct: 1.5 });
    expect(r.tradable).toBe(false);
  });

  it("marché actif et directionnel → on joue", () => {
    expect(calmMarketGate({ adx: 28, atrPct: 1.2 }).tradable).toBe(true);
  });

  it("bull run fort → la porte reste ouverte, on ne rate rien", () => {
    const r = calmMarketGate({ regime: "bull", adx: 30, atrPct: 0.8 });
    expect(r.tradable).toBe(true);
  });

  it("valeurs absentes → par défaut on joue", () => {
    expect(calmMarketGate({}).tradable).toBe(true);
  });
});

describe("temperEuphoria — tempérer les signaux euphoriques", () => {
  it("extension normale → taille inchangée", () => {
    const r = temperEuphoria({ price: 101, emaFast: 100, atr: 1, size: 10 });
    expect(r.tempered).toBe(false);
    expect(r.size).toBe(10);
  });

  it("extension extrême (> 3.5 ATR) → taille réduite de 50 %", () => {
    const r = temperEuphoria({ price: 105, emaFast: 100, atr: 1, size: 10 });
    expect(r.tempered).toBe(true);
    expect(r.size).toBe(5);
    expect(r.extensionAtr).toBe(5);
  });
});

describe("soberRisk — rester sobre dans les moments pessimistes", () => {
  it("bear : risque plafonné à 0.5 %", () => {
    const r = soberRisk("bear", 1.5);
    expect(r.capped).toBe(true);
    expect(r.riskPct).toBe(0.5);
  });

  it("bull : pas de plafond appliqué", () => {
    const r = soberRisk("bull", 1.0);
    expect(r.capped).toBe(false);
    expect(r.riskPct).toBe(1.0);
  });
});

describe("expectancy — rentable dès 30–40 % de trades gagnés", () => {
  it("35 % de win rate avec reward suffisant → expectancy positive", () => {
    // RR ~2.7:1 → PF 1.44 > 1.2 : un win rate modeste reste rentable
    const r = expectancy({ winRatePct: 35, avgWinPct: 8, avgLossPct: 3 });
    expect(r.positive).toBe(true);
    expect(r.expectancyPct).toBeCloseTo(0.85, 2);
    expect(r.profitFactor).toBeGreaterThan(1.2);
  });

  it("30 % de win rate avec RR 3:1 → rentable (le reward compense)", () => {
    const r = expectancy({ winRatePct: 30, avgWinPct: 12, avgLossPct: 4 });
    expect(r.positive).toBe(true);
    expect(r.profitFactor).toBeGreaterThan(1.2);
  });

  it("40 % de win rate avec RR 2:1 → rentable", () => {
    expect(expectancy({ winRatePct: 40, avgWinPct: 8, avgLossPct: 4 }).positive).toBe(true);
  });

  it("win rate trop bas sans reward → non rentable", () => {
    const r = expectancy({ winRatePct: 25, avgWinPct: 4, avgLossPct: 4 });
    expect(r.positive).toBe(false);
  });

  it("requiert un profit factor minimal (1.2)", () => {
    const r = expectancy({ winRatePct: 50, avgWinPct: 5, avgLossPct: 5 }, { ...DEFAULT_MANAGEMENT_CONFIG, minProfitFactor: 1.2 });
    // PF = 1.0 < 1.2 → non rentable malgré 50 %
    expect(r.positive).toBe(false);
  });

  it("requiredRewardRisk : 40 % de win rate exige RR ≥ 1.5", () => {
    expect(requiredRewardRisk(40)).toBeCloseTo(1.5, 5);
    expect(requiredRewardRisk(30)).toBeCloseTo(2.333, 2);
  });
});

describe("signalThrottle — ralentir la recherche de signaux hors bull", () => {
  it("bull → cadence de base conservée", () => {
    const r = signalThrottle("bull", 5);
    expect(r.throttled).toBe(false);
    expect(r.cooldownBars).toBe(5);
  });

  it("bear → cooldown doublé (buffer libéré)", () => {
    const r = signalThrottle("bear", 5);
    expect(r.throttled).toBe(true);
    expect(r.cooldownBars).toBe(10);
  });

  it("neutre → cadence réduite, jamais à zéro", () => {
    const r = signalThrottle("neutral", 4);
    expect(r.cooldownBars).toBeGreaterThan(4);
    expect(r.cooldownBars).toBeGreaterThan(0);
  });
});

describe("regimeReadiness — ne pas rater un bull run", () => {
  it("bull → prêt à 100 %, bear → 60 % (sobre), neutre → 0 %", () => {
    expect(regimeReadiness("bull")).toBe(1.0);
    expect(regimeReadiness("bear")).toBe(0.6);
    expect(regimeReadiness("neutral")).toBe(0.0);
    expect(regimeReadiness(null)).toBe(0.0);
  });
});

describe("TIER_LIMITS — capital minimum pour petits porteurs", () => {
  it("définit 4 tiers : starter (100) → small (250) → standard (1000) → large (3000+)", () => {
    expect(TIER_LIMITS.starter.minInvestment).toBe(100);
    expect(TIER_LIMITS.small.minInvestment).toBe(250);
    expect(TIER_LIMITS.standard.minInvestment).toBe(1000);
    expect(TIER_LIMITS.large.minInvestment).toBe(3000);
  });

  it("starter : levier 2× / 0,5 % par trade / 1,5 % perte journalière max", () => {
    expect(TIER_LIMITS.starter.maxLeverage).toBe(2);
    expect(TIER_LIMITS.starter.maxRiskPerTradePct).toBe(0.5);
    expect(TIER_LIMITS.starter.maxDailyLossPct).toBe(1.5);
  });

  it("small : levier 3× / 0,75 % par trade / 2 % perte journalière max", () => {
    expect(TIER_LIMITS.small.maxLeverage).toBe(3);
    expect(TIER_LIMITS.small.maxRiskPerTradePct).toBe(0.75);
    expect(TIER_LIMITS.small.maxDailyLossPct).toBe(2);
  });

  it("chaque tier porte un label et une description", () => {
    expect(TIER_LIMITS.starter.label).toBe("Démarrage");
    expect(TIER_LIMITS.small.label).toBe("Petit porteur");
    expect(TIER_LIMITS.standard.label).toBe("Standard");
    expect(TIER_LIMITS.large.label).toBe("Confirmé");
    for (const t of Object.values(TIER_LIMITS)) {
      expect(t.description.length).toBeGreaterThan(20);
    }
  });
});

describe("investorTierFromCapital — dérive le tier à partir du capital", () => {
  it("capital 50 USD → starter", () => {
    const r = investorTierFromCapital(50);
    expect(r.tier).toBe("starter");
    expect(r.limits.minInvestment).toBe(100);
  });

  it("capital 150 USD → starter (en dessous de 250)", () => {
    const r = investorTierFromCapital(150);
    expect(r.tier).toBe("starter");
  });

  it("capital 250 USD → small (porte d'entrée petit porteur)", () => {
    const r = investorTierFromCapital(250);
    expect(r.tier).toBe("small");
  });

  it("capital 999 USD → small", () => {
    expect(investorTierFromCapital(999).tier).toBe("small");
  });

  it("capital 1 000 USD → standard", () => {
    const r = investorTierFromCapital(1000);
    expect(r.tier).toBe("standard");
  });

  it("capital 10 000 USD → large (à partir de 10× standard)", () => {
    expect(investorTierFromCapital(10000).tier).toBe("large");
  });

  it("capital 100 000 USD → large", () => {
    expect(investorTierFromCapital(100000).tier).toBe("large");
  });
});

describe("capForTier — plafonne le sizing selon le tier", () => {
  it("starter : levier 5× demandé → ramené à 2×", () => {
    const r = capForTier(150, 5, 1.5);
    expect(r.cappedLeverage).toBe(2);
    expect(r.tier).toBe("starter");
    expect(r.underMin).toBe(false);
  });

  it("starter : risque 2 % demandé → ramené à 0,5 %", () => {
    const r = capForTier(150, 1, 2);
    expect(r.cappedRiskPct).toBe(0.5);
  });

  it("small : risque 1,5 % demandé → ramené à 0,75 %", () => {
    const r = capForTier(500, 1, 1.5);
    expect(r.cappedRiskPct).toBe(0.75);
    expect(r.tier).toBe("small");
  });

  it("standard : respects the requested limits", () => {
    const r = capForTier(2000, 3, 0.9);
    expect(r.tier).toBe("standard");
    expect(r.cappedLeverage).toBe(3);
    expect(r.cappedRiskPct).toBe(0.9);
  });

  it("levier 0 → ramené au minimum 1×", () => {
    const r = capForTier(500, 0, 0.5);
    expect(r.cappedLeverage).toBe(1);
  });

  it("capital sous le minimum du tier courant → underMin true", () => {
    const r = capForTier(50, 1, 0.5);
    expect(r.underMin).toBe(true);
    expect(r.tier).toBe("starter");
  });
});

describe("FINANCIER_QUOTE — citation du financier légendaire", () => {
  it("contient la doctrine des trois états (monte / descend / neutre)", () => {
    expect(FINANCIER_QUOTE.text).toContain("neutre");
    expect(FINANCIER_QUOTE.text).toContain("tu joues pas");
  });

  it("règle cliente claire : tenir compte du sens, pas du bruit", () => {
    expect(FINANCIER_QUOTE.clientRule).toContain("bull run");
    expect(FINANCIER_QUOTE.clientRule).toContain("plat");
  });
});

describe("managementConfigFromParams — réglages modulables depuis les params", () => {
  it("lit les garde-fous des params de stratégie", () => {
    const cfg = managementConfigFromParams([
      { key: "breakeven_after_r", value: "0.8" },
      { key: "euphoria_cap_atr", value: "4" },
      { key: "calm_adx_floor", value: "22" },
    ]);
    expect(cfg.breakevenAfterR).toBe(0.8);
    expect(cfg.euphoriaExtensionAtr).toBe(4);
    expect(cfg.calmAdxFloor).toBe(22);
  });

  it("repli sur les defaults si absents", () => {
    const cfg = managementConfigFromParams([]);
    expect(cfg.breakevenAfterR).toBe(DEFAULT_MANAGEMENT_CONFIG.breakevenAfterR);
    expect(cfg.calmAtrFloorPct).toBe(DEFAULT_MANAGEMENT_CONFIG.calmAtrFloorPct);
  });
});

/* ============================================================
   Tests V3.3 — emergencyBrake (arrêt d'urgence) + staleExit
   ============================================================ */

function buildInput(overrides: Partial<EmergencyBrakeInput> = {}): EmergencyBrakeInput {
  return {
    drawdownPct: 0,
    drawdownPeriod: "session",
    atrPct: 0,
    dailyLossPct: 0,
    weeklyLossPct: 0,
    tierLimits: TIER_LIMITS.small,
    consecutiveStopOuts: 0,
    ...overrides,
  };
}

describe("emergencyBrake — circuit breaker automatique", () => {
  it("drawdown sévère en 24h → halt_all_strategies", () => {
    const r = emergencyBrake(buildInput({
      drawdownPct: DEFAULT_EMERGENCY_CONFIG.severeDrawdownPct - 1,
      drawdownPeriod: "24h",
    }));
    expect(r.triggered).toBe(true);
    expect(r.action).toBe("halt_all_strategies");
    expect(r.reason).toContain("Drawdown sévère");
  });

  it("drawdown hebdo trop profond → halt_all_strategies", () => {
    const r = emergencyBrake(buildInput({
      drawdownPct: DEFAULT_EMERGENCY_CONFIG.weeklyDrawdownPct - 1,
      drawdownPeriod: "week",
    }));
    expect(r.triggered).toBe(true);
    expect(r.action).toBe("halt_all_strategies");
  });

  it("perte journalière au plafond du tier → halt_new_entries_only", () => {
    const r = emergencyBrake(buildInput({
      dailyLossPct: -TIER_LIMITS.small.maxDailyLossPct,
    }));
    expect(r.triggered).toBe(true);
    expect(r.action).toBe("halt_new_entries_only");
  });

  it("ATR > seuil volatilité extrême → circuit breaker", () => {
    const r = emergencyBrake(buildInput({
      atrPct: DEFAULT_EMERGENCY_CONFIG.volatilitySpikeAtrPct + 0.5,
    }));
    expect(r.triggered).toBe(true);
    expect(r.reason.toLowerCase()).toContain("atr");
  });

  it("5 stop-outs consécutifs → pause 24 h", () => {
    const r = emergencyBrake(buildInput({
      consecutiveStopOuts: DEFAULT_EMERGENCY_CONFIG.consecutiveStopOutsLimit,
    }));
    expect(r.triggered).toBe(true);
    expect(r.action).toBe("halt_new_entries_only");
  });

  it("conditions nominales → ok", () => {
    const r = emergencyBrake(buildInput({
      drawdownPct: -3,
      atrPct: 1,
      dailyLossPct: -0.5,
      weeklyLossPct: -1,
      consecutiveStopOuts: 1,
    }));
    expect(r.triggered).toBe(false);
    expect(r.action).toBe("ok");
    expect(r.reason).toContain("nominales");
  });
});

describe("staleExit — sortie d'une position stagnante", () => {
  function buildStale(overrides: Partial<StalePositionInput> = {}): StalePositionInput {
    return {
      barsHeld: overrides.barsHeld ?? 30,
      currentR: overrides.currentR ?? 0.3,
      minBarsForStale: overrides.minBarsForStale ?? 20,
      mgmt: overrides.mgmt ?? DEFAULT_MANAGEMENT_CONFIG,
    };
  }

  it("ne sort pas si barsHeld < minBarsForStale", () => {
    const d = staleExit(buildStale({ barsHeld: 10, minBarsForStale: 20 }));
    expect(d.shouldExit).toBe(false);
  });

  it("sort si position stagne entre SL et TP sans franchir le breakeven", () => {
    const d = staleExit(buildStale({ barsHeld: 25, currentR: 0.4, minBarsForStale: 20 }));
    expect(d.shouldExit).toBe(true);
    expect(["breakeven_exit", "scratch_exit"]).toContain(d.exitType);
  });

  it("ne sort pas si le trade a déjà atteint 1R (breakeven atteint)", () => {
    const d = staleExit(buildStale({ barsHeld: 25, currentR: 1.2, minBarsForStale: 20 }));
    expect(d.shouldExit).toBe(false);
  });

  it("rend une rationale lisible côté UI", () => {
    const d = staleExit(buildStale({ barsHeld: 25, currentR: 0.1, minBarsForStale: 20 }));
    expect(typeof d.reason).toBe("string");
    expect(d.reason.length).toBeGreaterThan(0);
  });
});
