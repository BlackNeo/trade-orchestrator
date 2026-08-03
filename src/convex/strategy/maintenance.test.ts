import { describe, it, expect, beforeEach } from "vitest";
import {
  runMaintenance,
  rollbackConstants,
  resetMaintenanceCache,
  shouldAutoDisable,
} from "./maintenance";
import { resetRegimeHistory } from "./regime";
import type { Kline } from "./schema";
import type { PairConstants } from "./constants";

/* ============================================================
   Tests unitaires — Maintenance Job
   Couvre : garde-fous (fréquence, données, confiance), delta
   clampé, dry-run vs live, auto-disable, rollback. Les caches
   module-level (timestamp, history, paper cycles) sont
   systématiquement remis à zéro entre tests.
   ============================================================ */

const BAR_MS = 3_600_000; // 1h

function makeTrendingKlines(
  n: number,
  opts: { symbol?: string; stepPct?: number; rangePct?: number; volumeBoost?: number } = {},
): Kline[] {
  const { stepPct = 0.006, rangePct = 0.012, volumeBoost = 1.6 } = opts;
  const bars: Kline[] = [];
  let price = opts.symbol?.startsWith("BTC") ? 30000 : opts.symbol?.startsWith("ETH") ? 2000 : 100;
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
      // Volume en hausse progressive et boost récent pour dépasser le seuil 1.3×
      volume: 1000 * (1 + i * 0.005) * (i >= n - 5 ? volumeBoost : 1),
    });
    price = close;
  }
  return bars;
}

beforeEach(() => {
  resetMaintenanceCache();
  resetRegimeHistory();
});

// --- Garde-fous ---

describe("runMaintenance — garde-fous", () => {
  it("renvoie une erreur si BTC/USDT klines insuffisantes", () => {
    const m = new Map<string, Kline[]>();
    m.set("BTC/USDT", makeTrendingKlines(50)); // < 100
    const r = runMaintenance(m, new Map());
    expect(r.errors.length).toBeGreaterThan(0);
    expect(r.errors[0]).toContain("insuffisantes");
    expect(r.changes).toHaveLength(0);
  });

  it("ignore un second appel dans la fenêtre minIntervalHours", () => {
    const m = new Map<string, Kline[]>();
    m.set("BTC/USDT", makeTrendingKlines(200));
    const overrides = new Map<string, Partial<PairConstants>>();
    overrides.set("BTC/USDT:ema-atr", { atrStopMult: 3.0 });

    const r1 = runMaintenance(m, overrides, { minIntervalHours: 24 });
    expect(r1.skipped.every((s) => !s.includes("fréquence"))).toBe(true);

    const r2 = runMaintenance(m, overrides, { minIntervalHours: 24 });
    expect(r2.skipped.length).toBeGreaterThan(0);
    expect(r2.skipped[0]).toContain("min 24");
    expect(r2.changes).toHaveLength(0);
    expect(r2.summary).toContain("fréquence");
  });

  it("ignore le job si la confiance régime est < minRegimeConfidence", () => {
    const m = new Map<string, Kline[]>();
    m.set("BTC/USDT", makeTrendingKlines(200, { stepPct: 0.001 })); // trend très faible
    const r = runMaintenance(m, new Map(), {
      minIntervalHours: 0,
      minRegimeConfidence: 1.1, // seuil inatteignable (confiance bornée à [0, 1])
    });
    expect(r.skipped.some((s) => s.includes("Confiance régime"))).toBe(true);
    expect(r.changes).toHaveLength(0);
  });

  it("ignore les paires MVP dont on n'a pas fourni de klines", () => {
    const m = new Map<string, Kline[]>();
    m.set("BTC/USDT", makeTrendingKlines(200));
    // ETH/USDT, SOL/USDT, XRP, ADA, AVAX, BTC/USDC, ETH/USDC, SOL/USDC absents
    const r = runMaintenance(m, new Map(), { minIntervalHours: 0 });
    expect(r.skipped.length).toBeGreaterThanOrEqual(8); // 8 paires manquantes
    for (const s of r.skipped) {
      expect(s).toMatch(/(données insuffisantes|min \d+h)/);
    }
  });
});

// --- Application des changements ---

describe("runMaintenance — changements", () => {
  it("produit un changement sur l'atrStopMult quand manualOverride s'écarte du régime", () => {
    const m = new Map<string, Kline[]>();
    m.set("BTC/USDT", makeTrendingKlines(200));
    const overrides = new Map<string, Partial<PairConstants>>();
    overrides.set("BTC/USDT:ema-atr", { atrStopMult: 3.0 });

    const r = runMaintenance(m, overrides, { minIntervalHours: 0, mode: "dry-run" });
    expect(r.regime).toBe("bull");
    const atr = r.changes.find((c) => c.field === "atrStopMult");
    expect(atr).toBeDefined();
    expect(atr!.oldValue).toBe(3.0);
    // delta 50 % > maxParamDeltaPct (15) → clamp à oldVal × (1 - 0.15) = 2.55
    expect(atr!.newValue).toBeCloseTo(3.0 * 0.85, 2);
    expect(atr!.applied).toBe(false); // dry-run par défaut
    expect(atr!.rolledBack).toBe(false);
    expect(atr!.reason).toMatch(/Régime bull/);
  });

  it("mode 'live' marque tous les changements comme applied", () => {
    const m = new Map<string, Kline[]>();
    m.set("BTC/USDT", makeTrendingKlines(200));
    const overrides = new Map<string, Partial<PairConstants>>();
    overrides.set("BTC/USDT:ema-atr", { atrStopMult: 3.0 });
    overrides.set("BTC/USDT:momentum-breakout", { maxRiskPerTradePct: 5.0 });

    const r = runMaintenance(m, overrides, { minIntervalHours: 0, mode: "live" });
    expect(r.changes.length).toBeGreaterThan(0);
    for (const c of r.changes) expect(c.applied).toBe(true);
  });

  it("respecte maxParamDeltaPct (clamp à 15 % même si delta = 100 %)", () => {
    const m = new Map<string, Kline[]>();
    m.set("BTC/USDT", makeTrendingKlines(200));
    const overrides = new Map<string, Partial<PairConstants>>();
    // override avec valeurs extrêmes dans les bornes du clamp : atrStopMult 10, maxRiskPerTradePct 5
    overrides.set("BTC/USDT:ema-atr", { atrStopMult: 10, maxRiskPerTradePct: 5 });

    const r = runMaintenance(m, overrides, { minIntervalHours: 0, maxParamDeltaPct: 15 });
    expect(r.changes.length).toBeGreaterThan(0);
    for (const c of r.changes) {
      const deltaPct = Math.abs((c.newValue - c.oldValue) / (c.oldValue || 1)) * 100;
      // La nouvelle valeur a été clampée à ±15% de l'ancienne
      expect(deltaPct).toBeLessThanOrEqual(15.001);
    }
  });

  it("mode 'paper' équivaut à dry-run (applied = false)", () => {
    const m = new Map<string, Kline[]>();
    m.set("BTC/USDT", makeTrendingKlines(200));
    const overrides = new Map<string, Partial<PairConstants>>();
    overrides.set("BTC/USDT:ema-atr", { atrStopMult: 3.0 });

    const r = runMaintenance(m, overrides, { minIntervalHours: 0, mode: "paper" });
    const atr = r.changes.find((c) => c.field === "atrStopMult");
    expect(atr?.applied).toBe(false);
  });
});

// --- Rollback ---

describe("rollbackConstants", () => {
  it("retourne null si l'historique est vide", () => {
    expect(rollbackConstants("BTC/USDT:ema-atr")).toBeNull();
  });

  it("retourne la version précédente après deux exécutions", () => {
    const m = new Map<string, Kline[]>();
    m.set("BTC/USDT", makeTrendingKlines(200));
    const overrides = new Map<string, Partial<PairConstants>>();
    overrides.set("BTC/USDT:ema-atr", { atrStopMult: 3.0 });

    runMaintenance(m, overrides, { minIntervalHours: 0, maxParamDeltaPct: 100 }); // laisse tout passer
    runMaintenance(m, overrides, { minIntervalHours: 0, maxParamDeltaPct: 100 });

    const restored = rollbackConstants("BTC/USDT:ema-atr");
    expect(restored).not.toBeNull();
    expect(restored!.key.pair).toBe("BTC/USDT");
    expect(restored!.key.strategy).toBe("ema-atr");
    expect(typeof restored!.atrStopMult).toBe("number");
  });

  it("ne lève pas si la clé est absente", () => {
    expect(() => rollbackConstants("UNKNOWN:ema-atr")).not.toThrow();
    expect(rollbackConstants("UNKNOWN:ema-atr")).toBeNull();
  });
});

// --- Auto-disable ---

describe("shouldAutoDisable", () => {
  it("désactive si drawdown ≤ limite (défaut -15)", () => {
    const r = shouldAutoDisable(45, -20);
    expect(r.disable).toBe(true);
    expect(r.reason).toContain("Drawdown");
  });

  it("désactive si win rate 20j < min (défaut 35)", () => {
    const r = shouldAutoDisable(20, -3);
    expect(r.disable).toBe(true);
    expect(r.reason).toContain("Win rate");
  });

  it("ne désactive pas si les deux métriques sont au-dessus des seuils", () => {
    const r = shouldAutoDisable(50, -8);
    expect(r.disable).toBe(false);
    expect(r.reason).toBeNull();
  });

  it("respecte les seuils personnalisés", () => {
    // drawdown -10 ≤ limite -5 (= trop profond) → désactiver
    expect(shouldAutoDisable(40, -10, -5, 50).disable).toBe(true);
    // drawdown -3 > limite -5 (= sain) ET winrate 50 ≥ 50 → ne pas désactiver
    expect(shouldAutoDisable(50, -3, -5, 50).disable).toBe(false);
  });
});

// --- Cache ---

describe("resetMaintenanceCache", () => {
  it("après reset, le premier run est traité (pas de skip fréquence)", () => {
    const m = new Map<string, Kline[]>();
    m.set("BTC/USDT", makeTrendingKlines(200));
    const overrides = new Map<string, Partial<PairConstants>>();
    overrides.set("BTC/USDT:ema-atr", { atrStopMult: 3.0 });

    runMaintenance(m, overrides, { minIntervalHours: 24 });
    // maintenant le timestamp est mis à jour

    resetMaintenanceCache();
    const r2 = runMaintenance(m, overrides, { minIntervalHours: 24 });
    expect(r2.skipped.every((s) => !s.includes("min 24"))).toBe(true);
  });
});
