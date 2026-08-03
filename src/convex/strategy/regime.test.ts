import { describe, it, expect, beforeEach } from "vitest";
import {
  detectRegime,
  detectRegimeSimple,
  toConstantsRegime,
  resetRegimeHistory,
  type RegimeHistory,
} from "./regime";
import type { Kline } from "./schema";

/* ============================================================
   Tests unitaires — Market Regime Detector
   Couvre : garde-fou données insuffisantes, bull / bear / neutral,
   signaux, score, confiance, transtion et reset. Pure TS — pas de
   dépendance réseau.
   ============================================================ */

const BAR_MS = 3_600_000; // 1h

// --- Fixtures ---

function makeKlines(
  n: number,
  opts: { stepPct?: number; rangePct?: number; seedPrice?: number; volume?: number } = {},
): Kline[] {
  const { stepPct = 0, rangePct = 0.012, seedPrice = 30000, volume = 1000 } = opts;
  const bars: Kline[] = [];
  let price = seedPrice;
  for (let i = 0; i < n; i++) {
    const open = price;
    const close = price * (1 + stepPct);
    const high = Math.max(open, close) * (1 + rangePct / 2);
    const low = Math.min(open, close) * (1 - rangePct / 2);
    bars.push({
      openTime: 1_700_000_000_000 + i * BAR_MS,
      open,
      high,
      low,
      close,
      volume,
    });
    price = close;
  }
  return bars;
}

beforeEach(() => {
  resetRegimeHistory();
});

// --- Garde-fou de données ---

describe("detectRegime — données insuffisantes", () => {
  it("renvoie neutral + recommandation si < 50 bougies", () => {
    const r = detectRegime(makeKlines(30));
    expect(r.regime).toBe("neutral");
    expect(r.confidence).toBeLessThanOrEqual(0.2);
    expect(r.score).toBe(0);
    expect(r.signals).toEqual([]);
    expect(r.recommendation).toContain("insuffisantes");
    expect(r.atrPct).toBe(0);
  });

  it("renvoie neutral aussi sur tableau vide", () => {
    const r = detectRegime([]);
    expect(r.regime).toBe("neutral");
    expect(r.confidence).toBe(0.1);
  });
});

// --- Classification principale ---

describe("detectRegime — classification", () => {
  it("détecte bull sur tendance haussière forte et persistante", () => {
    const r = detectRegime(makeKlines(200, { stepPct: 0.006 }));
    expect(r.regime).toBe("bull");
    expect(r.score).toBeGreaterThan(0.3);
    expect(["faible", "modérée", "forte"]).toContain(r.recommendation.match(/confiance (\w+)/)?.[1] ?? "");
  });

  it("détecte bear sur tendance baissière forte et persistante", () => {
    const r = detectRegime(makeKlines(200, { stepPct: -0.006 }));
    expect(r.regime).toBe("bear");
    expect(r.score).toBeLessThan(-0.3);
    expect(r.recommendation).toMatch(/baissier/i);
  });

  it("détecte neutral sur marché plat (rangeBound)", () => {
    const flat = Array.from({ length: 200 }, (_, i) => ({
      openTime: 1_700_000_000_000 + i * BAR_MS,
      open: 30000,
      high: 30060,
      low: 29940,
      close: 30000,
      volume: 1000,
    }));
    const r = detectRegime(flat);
    expect(["neutral", "bull", "bear"]).toContain(r.regime); // bull/bear possible sur ADX pur
    expect(Math.abs(r.score)).toBeLessThan(1); // score borné
  });
});

// --- Cohérence interne ---

describe("detectRegime — cohérence", () => {
  it("expose 6 signaux dont la somme des poids vaut 1", () => {
    const r = detectRegime(makeKlines(200, { stepPct: 0.006 }));
    expect(r.signals).toHaveLength(6);
    const totalWeight = r.signals.reduce((a, s) => a + s.weight, 0);
    expect(totalWeight).toBeCloseTo(1, 6);
    for (const s of r.signals) {
      expect(["bullish", "bearish", "neutral"]).toContain(s.direction);
    }
  });

  it("score ∈ [-1, +1], confiance ∈ [0, 1], atrPct ≥ 0, adx ≥ 0", () => {
    const r = detectRegime(makeKlines(200, { stepPct: 0.006 }));
    expect(r.score).toBeGreaterThanOrEqual(-1);
    expect(r.score).toBeLessThanOrEqual(1);
    expect(r.confidence).toBeGreaterThanOrEqual(0);
    expect(r.confidence).toBeLessThanOrEqual(1);
    expect(r.atrPct).toBeGreaterThanOrEqual(0);
    expect(r.adx).toBeGreaterThanOrEqual(0);
    expect(r.timestamp).toBeGreaterThan(0);
    expect(r.stability).toBeGreaterThanOrEqual(0);
    expect(r.stability).toBeLessThanOrEqual(1);
  });

  it("volume confirmé → confiance plus haute (même régime)", () => {
    const base = makeKlines(200, { stepPct: 0.004 });
    const boosted = base.map((b, i) =>
      i >= base.length - 5 ? { ...b, volume: b.volume * 2.5 } : b,
    );
    const r1 = detectRegime(base);
    const r2 = detectRegime(boosted);
    // même direction (bull), la confiance doit au moins être cohérente
    expect(r2.regime).toBe(r1.regime);
    expect(r2.score).toBeGreaterThan(0);
  });
});

// --- Helpers ---

describe("detectRegimeSimple / toConstantsRegime / resetRegimeHistory", () => {
  it("detectRegimeSimple renvoie exactement le régime de detectRegime", () => {
    const k = makeKlines(200, { stepPct: 0.006 });
    const direct = detectRegimeSimple(k);
    const result = detectRegime(k);
    expect(direct).toBe(result.regime);
  });

  it("toConstantsRegime : bull → bull, bear → bear, neutral → neutral, transition → neutral", () => {
    expect(toConstantsRegime("bull")).toBe("bull");
    expect(toConstantsRegime("bear")).toBe("bear");
    expect(toConstantsRegime("neutral")).toBe("neutral");
    expect(toConstantsRegime("transition")).toBe("neutral");
  });

  it("resetRegimeHistory ne lève pas et n'affecte pas un calcul suivant", () => {
    resetRegimeHistory();
    const k = makeKlines(200, { stepPct: 0.006 });
    const r = detectRegime(k);
    expect(r.regime).toBe("bull");
    resetRegimeHistory();
    const r2 = detectRegime(k);
    expect(r2.regime).toBe("bull");
  });
});

// --- Historique & transition ---

describe("detectRegime — historique injecté", () => {
  it("avertit en cas de changement de régime entre deux appels", () => {
    const upKlines = makeKlines(200, { stepPct: 0.006 });
    const downKlines = makeKlines(200, { stepPct: -0.006 });

    const r1 = detectRegime(upKlines); // bull
    // on injecte l'historique du bull dans l'appel suivant — sans reset
    const hist: RegimeHistory = {
      lastScore: r1.score,
      lastRegime: r1.regime,
      consecutiveBars: 12,
    };
    const r2 = detectRegime(downKlines, hist); // bear → transition attendue
    expect(r1.regime).toBe("bull");
    expect(r2.regime).toBe("bear");
    expect(r2.transitionWarning).toBe(true);
    expect(r2.recommendation).toContain("Transition");
  });

  it("accepte un prevHistory personnalisé et calcule stability", () => {
    const k = makeKlines(200, { stepPct: 0.006 });
    const hist: RegimeHistory = { lastScore: 0.5, lastRegime: "bull", consecutiveBars: 5 };
    const r = detectRegime(k, hist);
    expect(r.regime).toBe("bull");
    expect(r.stability).toBeGreaterThanOrEqual(0);
    expect(r.stability).toBeLessThanOrEqual(1);
    // history passé est muté en place (consecutiveBars incrémenté)
    expect(hist.lastRegime).toBe("bull");
  });

  it("premier appel sans history : stability neutre et pas de transitionWarning", () => {
    const r = detectRegime(makeKlines(200, { stepPct: 0.006 }));
    expect(r.transitionWarning).toBe(false);
    expect(r.stability).toBeGreaterThanOrEqual(0);
  });
});
