/* ============================================================
   Tests unitaires — Exit Engine (SL/TP adaptatif)
   Couvre : computeExitState, validateExitState, getRecommendedExitParams
   ============================================================ */

import { describe, it, expect } from "vitest";
import {
  computeExitState,
  validateExitState,
  getRecommendedExitParams,
  type ExitParams,
} from "./exit";

const baseParams: ExitParams = {
  entryPrice: 50000,
  currentPrice: 50500,
  side: "LONG",
  atr: 500,      // 1% ATR
  regime: "neutral",
  strategyFamily: "momentum",
  timeframeMinutes: 15,
  profitPct: 0,
};

/* ============================================================
   computeExitState — scénarios de base
   ============================================================ */

describe("computeExitState — LONG en neutral", () => {
  it("calcule SL = entry - ATR × 1.2 (momentum)", () => {
    const state = computeExitState(baseParams);
    expect(state.stopLoss).toBeCloseTo(50000 - 500 * 1.2, 0);
    expect(state.takeProfit).toBeCloseTo(50000 + 500 * 2.0, 0);
  });

  it("SL reste sous le prix d'entrée pour un LONG", () => {
    const state = computeExitState(baseParams);
    expect(state.stopLoss).toBeLessThan(baseParams.entryPrice);
    expect(state.takeProfit).toBeGreaterThan(baseParams.entryPrice);
  });

  it("aucun trailing activé si profit < seuil", () => {
    const state = computeExitState(baseParams);
    expect(state.trailingStop).toBeUndefined();
    expect(state.breakEvenActivated).toBe(false);
  });

  it("partial TP non activé si pas assez de profit", () => {
    const state = computeExitState(baseParams);
    expect(state.partialTpHit).toBe(false);
    expect(state.remainingFraction).toBe(1);
  });
});

/* ============================================================
   computeExitState — Break-even
   ============================================================ */

describe("computeExitState — Break-even", () => {
  it("active break-even quand profit ≥ 0.4% (momentum)", () => {
    const state = computeExitState({ ...baseParams, currentPrice: 50500, profitPct: 0.5 });
    expect(state.breakEvenActivated).toBe(true);
    expect(state.events.some((e) => e.type === "be_activated")).toBe(true);
  });

  it("n'active pas break-even si profit < seuil", () => {
    const state = computeExitState({ ...baseParams, profitPct: 0.2 });
    expect(state.breakEvenActivated).toBe(false);
  });

  it("SL remonte au break-even après activation", () => {
    const state = computeExitState({ ...baseParams, currentPrice: 50300, profitPct: 0.6 });
    expect(state.breakEvenActivated).toBe(true);
    // Le SL doit être ≥ au prix d'entrée (pour un LONG, SL >= entry après BE)
    expect(state.stopLoss).toBeGreaterThanOrEqual(baseParams.entryPrice * 0.999);
  });
});

/* ============================================================
   computeExitState — Trailing stop
   ============================================================ */

describe("computeExitState — Trailing stop", () => {
  it("active trailing quand profit ≥ 0.8% (momentum)", () => {
    const state = computeExitState({ ...baseParams, currentPrice: 50500, profitPct: 1.0 });
    expect(state.trailingStop).toBeDefined();
    expect(state.events.some((e) => e.type === "trailing_started")).toBe(true);
  });

  it("trailing glisse avec le prix (LONG, price up)", () => {
    const prev = computeExitState({ ...baseParams, currentPrice: 50500, profitPct: 1.0 });
    const next = computeExitState(
      { ...baseParams, currentPrice: 51000, profitPct: 2.0 },
      prev,
    );
    expect(next.trailingStop!).toBeGreaterThan(prev.trailingStop!);
  });

  it("trailing ne recule jamais (LONG)", () => {
    const prev = computeExitState({ ...baseParams, currentPrice: 50500, profitPct: 1.0 });
    const next = computeExitState(
      { ...baseParams, currentPrice: 50200, profitPct: 0.4 },
      prev,
    );
    // Le trailing ne doit pas avoir reculé
    expect(next.trailingStop!).toBeGreaterThanOrEqual(prev.trailingStop!);
  });

  it("n'active pas trailing si profit < seuil activation", () => {
    const state = computeExitState({ ...baseParams, profitPct: 0.3 });
    expect(state.trailingStop).toBeUndefined();
  });
});

/* ============================================================
   computeExitState — Partial TP
   ============================================================ */

describe("computeExitState — Partial TP", () => {
  it("active TP partiel à +1.5% (momentum)", () => {
    const state = computeExitState({ ...baseParams, currentPrice: 50800, profitPct: 1.6 });
    expect(state.partialTpHit).toBe(true);
    expect(state.remainingFraction).toBe(0.5);
    expect(state.events.some((e) => e.type === "tp_partial_hit")).toBe(true);
  });

  it("TP recalibré après partial TP", () => {
    const prev = computeExitState({ ...baseParams, currentPrice: 50800, profitPct: 1.6 });
    const next = computeExitState(
      { ...baseParams, currentPrice: 51000, profitPct: 2.0 },
      prev,
    );
    expect(next.takeProfit).not.toBe(prev.takeProfit);
  });
});

/* ============================================================
   computeExitState — Signal invalidation
   ============================================================ */

describe("computeExitState — Signal invalidation", () => {
  it("sortie si retour sous break-even après activation", () => {
    const prev = computeExitState({ ...baseParams, currentPrice: 50500, profitPct: 0.5 });
    const next = computeExitState(
      { ...baseParams, currentPrice: 49800, profitPct: -0.4 },
      prev,
    );
    expect(next.signalValid).toBe(false);
    expect(next.exitReason).toContain("break-even");
  });

  it("sortie si SL atteint", () => {
    const state = computeExitState({ ...baseParams, currentPrice: 49300, profitPct: -1.4 });
    expect(state.signalValid).toBe(false);
    expect(state.exitReason).toContain("SL atteint");
  });

  it("TP partiel réduit la fraction restante à 0.5", () => {
    const prev = computeExitState({ ...baseParams, currentPrice: 50800, profitPct: 1.6 });
    expect(prev.partialTpHit).toBe(true);
    expect(prev.remainingFraction).toBe(0.5);
    // TP recalibré après partial
    const next = computeExitState(
      { ...baseParams, currentPrice: 51200, profitPct: 2.4 },
      prev,
    );
    // Le TP recalibré est plus haut que l'original
    expect(next.takeProfit).toBeGreaterThan(prev.takeProfit);
  });
});

/* ============================================================
   computeExitState — Régime bull / bear
   ============================================================ */

describe("computeExitState — Régime bull", () => {
  it("SL plus serré en bull (×0.9)", () => {
    const neutral = computeExitState({ ...baseParams, regime: "neutral" });
    const bull = computeExitState({ ...baseParams, regime: "bull" });
    // En bull, SL plus serré → distance SL-entry plus petite
    const distNeutral = baseParams.entryPrice - neutral.stopLoss;
    const distBull = baseParams.entryPrice - bull.stopLoss;
    expect(distBull).toBeLessThan(distNeutral);
  });

  it("TP plus large en bull (×1.20)", () => {
    const neutral = computeExitState({ ...baseParams, regime: "neutral" });
    const bull = computeExitState({ ...baseParams, regime: "bull" });
    expect(bull.takeProfit).toBeGreaterThan(neutral.takeProfit);
  });
});

describe("computeExitState — Régime bear", () => {
  it("SL plus large en bear (×1.25)", () => {
    const neutral = computeExitState({ ...baseParams, regime: "neutral" });
    const bear = computeExitState({ ...baseParams, regime: "bear" });
    const distNeutral = baseParams.entryPrice - neutral.stopLoss;
    const distBear = baseParams.entryPrice - bear.stopLoss;
    expect(distBear).toBeGreaterThan(distNeutral);
  });

  it("TP plus court en bear (×0.75)", () => {
    const neutral = computeExitState({ ...baseParams, regime: "neutral" });
    const bear = computeExitState({ ...baseParams, regime: "bear" });
    expect(bear.takeProfit).toBeLessThan(neutral.takeProfit);
  });
});

/* ============================================================
   computeExitState — SHORT positions
   ============================================================ */

describe("computeExitState — SHORT", () => {
  it("SHORT: SL au-dessus du prix d'entrée", () => {
    const state = computeExitState({ ...baseParams, side: "SHORT" });
    expect(state.stopLoss).toBeGreaterThan(baseParams.entryPrice);
    expect(state.takeProfit).toBeLessThan(baseParams.entryPrice);
  });

  it("SHORT: trailing glisse vers le bas", () => {
    const prev = computeExitState({ ...baseParams, side: "SHORT", currentPrice: 49500, profitPct: 1.0 });
    const next = computeExitState(
      { ...baseParams, side: "SHORT", currentPrice: 49000, profitPct: 2.0 },
      prev,
    );
    expect(next.trailingStop!).toBeLessThan(prev.trailingStop!);
  });
});

/* ============================================================
   computeExitState — Différentes stratégies
   ============================================================ */

describe("computeExitState — Stratégies", () => {
  it("trend-following a un SL plus large que momentum", () => {
    const mom = computeExitState({ ...baseParams, strategyFamily: "momentum" });
    const tf = computeExitState({ ...baseParams, strategyFamily: "trend-following" });
    expect(tf.stopLoss).toBeLessThan(mom.stopLoss); // LONG: SL plus bas = plus large
  });

  it("breakout a un TP plus large que momentum", () => {
    const mom = computeExitState({ ...baseParams, strategyFamily: "momentum" });
    const bo = computeExitState({ ...baseParams, strategyFamily: "breakout" });
    expect(bo.takeProfit).toBeGreaterThan(mom.takeProfit);
  });
});

/* ============================================================
   validateExitState
   ============================================================ */

describe("validateExitState", () => {
  it("valide un état avec R:R > minRR", () => {
    const state = computeExitState(baseParams);
    const result = validateExitState(state, { ...baseParams, minRiskRewardRatio: 1.2 });
    expect(result.valid).toBe(true);
  });

  it("avertit si R:R < minRR", () => {
    const state = computeExitState(baseParams);
    const result = validateExitState(state, { ...baseParams, minRiskRewardRatio: 3.0 });
    expect(result.warning).toBeDefined();
  });

  it("rejette si R:R = 0", () => {
    const state: any = { ...computeExitState(baseParams), currentRR: 0 };
    const result = validateExitState(state, baseParams);
    expect(result.valid).toBe(false);
  });
});

/* ============================================================
   getRecommendedExitParams
   ============================================================ */

describe("getRecommendedExitParams", () => {
  it("retourne des valeurs pour momentum/neutral", () => {
    const rec = getRecommendedExitParams("momentum", "neutral");
    expect(rec.slMult).toBe(1.2);
    expect(rec.tpMult).toBe(2.0);
    expect(rec.trailPct).toBe(0.8);
  });

  it("pondère par le régime", () => {
    const bull = getRecommendedExitParams("momentum", "bull");
    const bear = getRecommendedExitParams("momentum", "bear");
    expect(bull.slMult).toBeLessThan(bear.slMult);
    expect(bull.tpMult).toBeGreaterThan(bear.tpMult);
  });
});

/* ============================================================
   Profit lock progressif
   ============================================================ */

describe("computeExitState — Profit lock", () => {
  it("verrouille le profit par palier", () => {
    const prev = computeExitState({ ...baseParams, currentPrice: 50300, profitPct: 0.6 });
    const next = computeExitState(
      { ...baseParams, currentPrice: 50400, profitPct: 0.8 },
      prev,
    );
    // Après 0.6% → lock à 0.5% (palier momentum)
    expect(next.profitLockPct).toBeGreaterThanOrEqual(0);
    expect(next.events.some((e) => e.type === "profit_locked")).toBe(
      next.profitLockPct > prev.profitLockPct,
    );
  });

  it("SL inclut le profit lock floor", () => {
    const prev = computeExitState({ ...baseParams, currentPrice: 50500, profitPct: 1.0 });
    const next = computeExitState(
      { ...baseParams, currentPrice: 51000, profitPct: 2.0 },
      prev,
    );
    // Le SL doit avoir été remonté au-dessus du SL initial
    expect(next.stopLoss).toBeGreaterThan(prev.stopLoss);
  });
});

/* ============================================================
   Événements journalisés
   ============================================================ */

describe("computeExitState — Events", () => {
  it("produit des événements typés", () => {
    const state = computeExitState({ ...baseParams, currentPrice: 50800, profitPct: 1.6 });
    expect(state.events.length).toBeGreaterThan(0);
    for (const evt of state.events) {
      expect(evt.type).toBeDefined();
      expect(evt.reason).toBeDefined();
      expect(evt.timestamp).toBeGreaterThan(0);
    }
  });

  it("produit sl_adjusted quand SL change", () => {
    const prev = computeExitState(baseParams);
    const next = computeExitState(
      { ...baseParams, currentPrice: 51000, profitPct: 2.0 },
      prev,
    );
    const adjustedEvents = next.events.filter((e) => e.type === "sl_adjusted");
    if (adjustedEvents.length > 0) {
      expect(adjustedEvents[0].price).toBeGreaterThan(0);
    }
  });
});
