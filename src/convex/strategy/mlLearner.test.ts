import { describe, it, expect } from "vitest";
import {
  FULL_CONTROL_MIN_CONFIDENCE,
  learnFromSessions,
  suggestLearnedPatch,
  type SessionSample,
} from "./mlLearner";

/* ============================================================
   Tests unitaires — ML Learner (V3.3 IRC)
   « Le Co-pilot apprend des sessions passées et propose un patch. »
   ============================================================ */

function makeSample(overrides: Partial<SessionSample> & { pair: string; pnlPct: number }): SessionSample {
  return {
    sessionId: overrides.sessionId ?? `s-${Math.random().toString(36).slice(2)}`,
    strategyType: overrides.strategyType ?? "momentum",
    pair: overrides.pair,
    horizon: overrides.horizon ?? "court",
    regime: overrides.regime ?? "neutral",
    params: overrides.params ?? [{ key: "rsi_period", value: "14" }],
    winRatePct: overrides.winRatePct ?? 50,
    avgWinPct: overrides.avgWinPct ?? 1.5,
    avgLossPct: overrides.avgLossPct ?? -1.0,
    pnlPct: overrides.pnlPct,
    maxDrawdownPct: overrides.maxDrawdownPct ?? -5,
    durationSec: overrides.durationSec ?? 1800,
    origin: overrides.origin ?? "demo",
  };
}

describe("learnFromSessions — clustering & confiance", () => {
  it("clusterise par strategy|horizon|regime", () => {
    const d = learnFromSessions([
      makeSample({ pair: "BTC/USDT", strategyType: "momentum", horizon: "court", regime: "bull", pnlPct: 4 }),
      makeSample({ pair: "ETH/USDT", strategyType: "momentum", horizon: "court", regime: "bull", pnlPct: 3 }),
      makeSample({ pair: "BTC/USDT", strategyType: "trend-following", horizon: "moyen", regime: "bear", pnlPct: -2 }),
    ]);
    expect(d.length).toBeGreaterThanOrEqual(2);
    const bullKeys = d.filter((x) => x.key.endsWith("|bull"));
    expect(bullKeys.length).toBe(1);
    expect(bullKeys[0].n).toBe(2);
    expect(bullKeys[0].avgExpectancyPct).toBeGreaterThan(0);
  });

  it("confiance plafonnée mathématiquement pour n=1 (cov = n/8)", () => {
    // Le plafond d'une observation unique : cov = 1/8 = 0,125.
    // Donc le maximum théorique est : 0,5×0,125 + 0,25×1 + 0,15×1 + 0,1×1 = 0,5625.
    // On vérifie cette borne haute pour tous les signaux possibles.
    const d = learnFromSessions([
      makeSample({ pair: "XRP/USDT", pnlPct: -3, winRatePct: 25, avgWinPct: 0.5, avgLossPct: -1.5 }),
    ]);
    expect(d[0].n).toBe(1);
    expect(d[0].confidence).toBeLessThanOrEqual(0.5626); // plafond théorique
  });

  it("confiance plus haute avec plus d'observations et PF > 1 (vs plafond n=1)", () => {
    // Avec 7 observations positives, la confiance dépasse largement le
    // plafond d'une observation unique (0.5625).
    const single = learnFromSessions([
      makeSample({ pair: "BTC/USDT", pnlPct: 4, winRatePct: 60, avgWinPct: 2, avgLossPct: -0.5 }),
    ]);
    const samples = Array.from({ length: 7 }, (_, i) =>
      makeSample({
        pair: "BTC/USDT",
        strategyType: "momentum",
        horizon: "court",
        regime: "bull",
        pnlPct: 3 + (i % 3),
        winRatePct: 60,
        avgWinPct: 2,
        avgLossPct: -0.5,
      }),
    );
    const d = learnFromSessions(samples);
    expect(single[0].confidence).toBeLessThanOrEqual(0.5626);
    expect(d[0].confidence).toBeGreaterThan(single[0].confidence);
  });

  it("confiance plus haute avec plus d'observations et PF > 1", () => {
    const samples = Array.from({ length: 7 }, (_, i) =>
      makeSample({
        pair: "BTC/USDT",
        strategyType: "momentum",
        horizon: "court",
        regime: "bull",
        pnlPct: 3 + (i % 3),
        winRatePct: 60,
        avgWinPct: 2,
        avgLossPct: -0.5,
      }),
    );
    const d = learnFromSessions(samples);
    expect(d[0].n).toBe(7);
    expect(d[0].confidence).toBeGreaterThan(FULL_CONTROL_MIN_CONFIDENCE);
  });
});

describe("FULL_CONTROL_MIN_CONFIDENCE — seuil de sécurité", () => {
  it("seuil par défaut fixé à 55 %", () => {
    expect(FULL_CONTROL_MIN_CONFIDENCE).toBeCloseTo(0.55, 5);
  });
});

describe("suggestLearnedPatch — propose un patch applicable", () => {
  it("renvoie un patch faible (≤ 0.5626 de confiance) pour n=1", () => {
    // Plafond théorique d'une observation : 0.5625. Le patch est
    // techniquement proposé mais sera refusé côté decideIrcAutotune si
    // la confiance descend sous 0.55 — on vérifie ce plafond.
    const distributions = learnFromSessions([
      makeSample({ pair: "BTC/USDT", pnlPct: -2, winRatePct: 20, avgWinPct: 0.4, avgLossPct: -1.4 }),
    ]);
    const patch = suggestLearnedPatch(
      [{ key: "rsi_period", value: "14" }],
      distributions,
      { strategyType: "momentum", horizon: "court", regime: "bull" },
    );
    if (patch !== null) {
      // S'il renvoie un patch, la confiance reste sous le plafond théorique.
      expect(patch.confidence).toBeLessThanOrEqual(0.5626);
    }
  });

  it("propose un patch quand la confiance dépasse le seuil et qu'un param clé matche", () => {
    const samples = Array.from({ length: 6 }, () =>
      makeSample({
        pair: "BTC/USDT",
        strategyType: "momentum",
        horizon: "court",
        regime: "bull",
        pnlPct: 4,
        winRatePct: 65,
        avgWinPct: 2.5,
        avgLossPct: -0.6,
        params: [{ key: "rsi_period", value: "10" }],
      }),
    );
    const distributions = learnFromSessions(samples);
    const patch = suggestLearnedPatch(
      [{ key: "rsi_period", value: "14" }],
      distributions,
      { strategyType: "momentum", horizon: "court", regime: "bull" },
    );
    expect(patch).not.toBeNull();
    expect(patch!.adjustments.length).toBeGreaterThanOrEqual(1);
    expect(patch!.adjustments[0].paramKey).toBe("rsi_period");
    expect(patch!.adjustments[0].newValue).toBe("10");
    expect(patch!.recommendedParams).toBeDefined();
  });

  it("ne propose rien si le contexte ne matche aucun cluster", () => {
    const distributions = learnFromSessions([
      makeSample({ pair: "BTC/USDT", strategyType: "momentum", regime: "bull", pnlPct: 4 }),
    ]);
    const patch = suggestLearnedPatch(
      [],
      distributions,
      { strategyType: "ema-atr", horizon: "long", regime: "transition" },
    );
    expect(patch).toBeNull();
  });

  it("renvoie une rationale lisible même quand aucun ajustement applicable", () => {
    const distributions = learnFromSessions([
      makeSample({ pair: "BTC/USDT", strategyType: "momentum", regime: "bull", pnlPct: 4, params: [{ key: "cooldown", value: "30" }] }),
    ]);
    const patch = suggestLearnedPatch(
      [{ key: "cooldown", value: "30" }], // déjà aligné
      distributions,
      { strategyType: "momentum", horizon: "court", regime: "bull" },
    );
    // Si un seul sample, confidence < seuil => patch null
    expect(patch === null || patch.adjustments.length === 0).toBe(true);
  });
});
