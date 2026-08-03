import { describe, it, expect } from "vitest";
import { runBacktest, type BacktestRequest } from "./backtest";
import type { Kline } from "./schema";

/* ============================================================
   Tests unitaires — Backtest Engine
   Couvre : garde-fous de données, courbe d'équité, frais,
   stops, take-profit, cooldown, sizing, bornes des métriques.
   ============================================================ */

const BAR_MS = 3_600_000; // 1h

// --- Fixtures ---

/** Série déterministe : dérive linéaire (stepPct) + range haute/basse. */
function makeKlines(
  n: number,
  opts: { stepPct?: number; rangePct?: number; seedPrice?: number; volume?: number } = {},
): Kline[] {
  const { stepPct = 0, rangePct = 0.004, seedPrice = 30000, volume = 1000 } = opts;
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

/** Série sinusoïdale : alternance hausse/baisse → signaux LONG/SHORT. */
function makeSineKlines(n: number, period = 40, amplitude = 0.06): Kline[] {
  const bars: Kline[] = [];
  let price = 30000;
  for (let i = 0; i < n; i++) {
    const move = amplitude * Math.sin((2 * Math.PI * i) / period);
    const open = price;
    const close = price * (1 + move * 0.3);
    const high = Math.max(open, close) * 1.002;
    const low = Math.min(open, close) * 0.998;
    bars.push({
      openTime: 1_700_000_000_000 + i * BAR_MS,
      open,
      high,
      low,
      close,
      volume: 1000,
    });
    price = close;
  }
  return bars;
}

/** Paramètres momentum lâches : signaux garantis sur tendance (volume/rsi déverrouillés). */
function baseParams(): Array<{ key: string; value: string }> {
  return [
    { key: "lookback", value: "14" },
    { key: "seuil_momentum", value: "0.3" },
    { key: "seuil_sortie", value: "0.1" },
    { key: "volume_mult", value: "0" },
    { key: "rsi_period", value: "14" },
    { key: "rsi_zone", value: "50-100" },
    { key: "atr_stop", value: "2" },
    { key: "take_profit", value: "3" },
  ];
}

function baseReq(overrides: Partial<BacktestRequest> = {}): BacktestRequest {
  return {
    type: "momentum",
    klines: makeKlines(300, { stepPct: 0.004 }),
    params: baseParams(),
    ...overrides,
  };
}

// --- Garde-fous de données ---

describe("runBacktest — données insuffisantes", () => {
  it("renvoie une erreur si moins de 80 barres", () => {
    const r = runBacktest(baseReq({ klines: makeKlines(40) }));
    expect(r.error).toBeDefined();
    expect(r.error).toContain("Données insuffisantes");
    expect(r.error).toContain("40 barres");
    expect(r.metrics).toBeNull();
    expect(r.trades).toEqual([]);
    expect(r.equityCurve).toEqual([]);
    expect(r.klinesUsed).toBe(40);
  });

  it("renvoie une erreur sur données vides", () => {
    const r = runBacktest(baseReq({ klines: [] }));
    expect(r.error).toContain("0 barres");
    expect(r.metrics).toBeNull();
    expect(r.klinesUsed).toBe(0);
  });
});

// --- Exécution complète ---

describe("runBacktest — exécution", () => {
  it("produit un backtest complet sur tendance haussière", () => {
    const r = runBacktest(baseReq());
    expect(r.error).toBeUndefined();
    expect(r.metrics).not.toBeNull();
    // la courbe d'équité couvre les barres post-warmup, au plus klines.length
    expect(r.equityCurve.length).toBeGreaterThan(0);
    expect(r.equityCurve.length).toBeLessThanOrEqual(300);
    expect(r.equityCurve.length).toBe(r.drawdownSeries.length);
    expect(r.klinesUsed).toBe(300);
    expect(r.metrics!.trades).toBe(r.trades.length);
    expect(r.trades.length).toBeGreaterThan(0);
    // chaque trade est entièrement renseigné
    for (const t of r.trades) {
      expect(t.entryTime).toBeGreaterThan(0);
      expect(t.exitTime).toBeGreaterThan(t.entryTime);
      expect(t.entryPrice).toBeGreaterThan(0);
      expect(t.exitPrice).toBeGreaterThan(0);
      expect(t.size).toBeGreaterThan(0);
      expect(t.durationBars).toBeGreaterThan(0);
      expect(["LONG", "SHORT"]).toContain(t.side);
    }
  });

  it("trade SHORT sur tendance baissière", () => {
    const r = runBacktest(baseReq({ klines: makeKlines(300, { stepPct: -0.004 }) }));
    expect(r.trades.length).toBeGreaterThan(0);
    expect(r.trades.some((t) => t.side === "SHORT")).toBe(true);
  });

  it("courbe d'équité : part de l'initialCapital, performance cohérente", () => {
    const r = runBacktest(baseReq());
    expect(r.equityCurve[0]).toBe(10000);
    const final = r.equityCurve[r.equityCurve.length - 1];
    // la dernière valeur de courbe inclut le mark-to-market de la position finale ;
    // le netProfit réalise après frais de sortie → tolérance
    expect(Math.abs(r.metrics!.netProfit - (final - 10000))).toBeLessThan(10);
    expect(r.metrics!.netReturnPct).toBeGreaterThan(0); // tendance haussière
    expect(r.metrics!.grossReturnPct).toBeGreaterThan(r.metrics!.netReturnPct); // frais inclus
  });

  it("respecte un initialCapital personnalisé", () => {
    const r = runBacktest(baseReq({ initialCapital: 50000 }));
    expect(r.equityCurve[0]).toBe(50000);
    const final = r.equityCurve[r.equityCurve.length - 1];
    // tolérance relative aux frais de sortie de la position finale
    expect(Math.abs(r.metrics!.netProfit - (final - 50000))).toBeLessThan(50000 * 0.002);
  });
});

// --- Frais ---

describe("runBacktest — frais et slippage", () => {
  it("applique les frais taker par défaut (5 bps) et un impact mesurable", () => {
    const r = runBacktest(baseReq());
    expect(r.metrics!.feesPaid).toBeGreaterThan(0);
    expect(r.metrics!.feeImpactPct).toBeGreaterThan(0);
    expect(r.metrics!.feeImpactPct).toBeLessThan(50);
  });

  it("sans frais ni slippage, la performance brute est supérieure", () => {
    const withFees = runBacktest(baseReq());
    const without = runBacktest(baseReq({ feesBps: 0, slippageBps: 0 }));
    expect(without.metrics!.netReturnPct).toBeGreaterThan(withFees.metrics!.netReturnPct);
    expect(without.metrics!.feesPaid).toBe(0);
  });
});

// --- Sorties ---

describe("runBacktest — sorties", () => {
  it("prend le take-profit sur tendance haussière", () => {
    const r = runBacktest(baseReq());
    expect(r.trades.some((t) => t.exitReason === "take-profit")).toBe(true);
  });

  it("sort en stop quand le prix casse le stop ATR", () => {
    // 210 barres haussières puis krach violent (-3 %/barre)
    const up = makeKlines(210, { stepPct: 0.004 });
    let price = up[up.length - 1].close;
    const crash: Kline[] = [];
    for (let i = 0; i < 40; i++) {
      const open = price;
      const close = price * 0.97;
      crash.push({
        openTime: up[up.length - 1].openTime + (i + 1) * BAR_MS,
        open,
        high: open * 1.002,
        low: close * 0.99,
        close,
        volume: 3000,
      });
      price = close;
    }
    const r = runBacktest(baseReq({ klines: [...up, ...crash] }));
    expect(r.trades.some((t) => t.exitReason === "stop")).toBe(true);
    // après le krach, la stratégie se retourne en SHORT
    expect(r.trades.some((t) => t.side === "SHORT")).toBe(true);
  });

  it("sort au signal opposé quand le momentum s'inverse (sinusoïde)", () => {
    const r = runBacktest(
      baseReq({
        klines: makeSineKlines(400, 40, 0.06),
        params: [
          { key: "lookback", value: "14" },
          { key: "seuil_momentum", value: "0.3" },
          { key: "seuil_sortie", value: "0.05" },
          { key: "volume_mult", value: "0" },
          { key: "rsi_period", value: "14" },
          { key: "rsi_zone", value: "40-100" },
        ],
      }),
    );
    expect(r.trades.length).toBeGreaterThanOrEqual(2);
    expect(r.trades.some((t) => t.exitReason === "signal")).toBe(true);
    expect(r.trades.some((t) => t.exitReason === "end")).toBe(true); // clôture de fin de série
  });
});

// --- Cooldown ---

describe("runBacktest — cooldown", () => {
  it("respecte cooldown_bars entre la sortie et la ré-entrée", () => {
    const r = runBacktest(
      baseReq({
        klines: makeSineKlines(400, 40, 0.06),
        params: [
          { key: "lookback", value: "14" },
          { key: "seuil_momentum", value: "0.3" },
          { key: "seuil_sortie", value: "0.05" },
          { key: "volume_mult", value: "0" },
          { key: "rsi_period", value: "14" },
          { key: "rsi_zone", value: "40-100" },
          { key: "cooldown_bars", value: "10" },
        ],
      }),
    );
    expect(r.trades.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < r.trades.length; i++) {
      const gapBars = (r.trades[i].entryTime - r.trades[i - 1].exitTime) / BAR_MS;
      expect(gapBars).toBeGreaterThanOrEqual(10);
    }
  });
});

// --- Sizing ---

describe("runBacktest — sizing", () => {
  it("plafonne la taille de position selon maxPositionPct", () => {
    const tight = runBacktest(
      baseReq({
        maxPositionPct: 2,
        params: [...baseParams(), { key: "risk_per_trade_pct", value: "5" }],
      }),
    );
    const loose = runBacktest(
      baseReq({
        maxPositionPct: 50,
        params: [...baseParams(), { key: "risk_per_trade_pct", value: "5" }],
      }),
    );
    const maxTight = Math.max(...tight.trades.map((t) => t.size * t.entryPrice), 0);
    const maxLoose = Math.max(...loose.trades.map((t) => t.size * t.entryPrice), 0);
    expect(maxTight).toBeGreaterThan(0);
    expect(maxTight).toBeLessThan(maxLoose * 0.5);
  });

  it("clamp risk_per_trade_pct hors bornes (99 → 5 %)", () => {
    const r = runBacktest(
      baseReq({ params: [...baseParams(), { key: "risk_per_trade_pct", value: "99" }] }),
    );
    expect(r.error).toBeUndefined();
    expect(r.trades.length).toBeGreaterThan(0);
    // sizing borné par le risque clampé + maxPositionPct par défaut (25 %)
    const maxNotional = Math.max(...r.trades.map((t) => t.size * t.entryPrice), 0);
    expect(maxNotional).toBeLessThanOrEqual(10000 * 0.25 * 1.5);
  });
});

// --- Bornes des métriques ---

describe("runBacktest — métriques", () => {
  it("borne les métriques de risque et de performance", () => {
    const r = runBacktest(baseReq());
    expect(r.metrics!.maxDrawdown).toBeLessThanOrEqual(0);
    expect(r.metrics!.winRate).toBeGreaterThanOrEqual(0);
    expect(r.metrics!.winRate).toBeLessThanOrEqual(100);
    expect(r.metrics!.timeInMarket).toBeGreaterThanOrEqual(0);
    expect(r.metrics!.timeInMarket).toBeLessThanOrEqual(100);
    expect(r.metrics!.avgExposurePct).toBeGreaterThanOrEqual(0);
    expect(r.metrics!.avgDurationBars).toBeGreaterThan(0);
    expect(r.metrics!.maxConsecLosses).toBeGreaterThanOrEqual(0);
  });

  it("calcule profitFactor et avgWinLoss sans division par zéro", () => {
    const r = runBacktest(baseReq());
    expect(Number.isFinite(r.metrics!.profitFactor)).toBe(true);
    expect(Number.isFinite(r.metrics!.avgWinLoss)).toBe(true);
    expect(Number.isFinite(r.metrics!.sharpe)).toBe(true);
    expect(Number.isFinite(r.metrics!.sortino)).toBe(true);
  });
});
