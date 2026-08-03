import { describe, it, expect } from "vitest";
import {
  DEMO_PRICES,
  LIVE_SYMBOLS,
  normalizeSymbol,
  mergeTickers,
  type RawTicker,
} from "./live-tickers";

/* ============================================================
   Tests unitaires — Fusion de prix WS → DB → démo (Phase WS)
   ============================================================ */

describe("DEMO_PRICES — couverture des 9 paires MVP", () => {
  it("toutes les paires LIVE_SYMBOLS ont un prix de repli démo", () => {
    for (const symbol of LIVE_SYMBOLS) {
      expect(DEMO_PRICES[symbol]).toBeTypeOf("number");
    }
  });
  it("des prix réalistes (BTC > 10000, ETH > 500, SOL > 10)", () => {
    expect(DEMO_PRICES["BTC/USDT"]).toBeGreaterThan(10000);
    expect(DEMO_PRICES["ETH/USDT"]).toBeGreaterThan(500);
    expect(DEMO_PRICES["SOL/USDT"]).toBeGreaterThan(10);
  });
});

describe("normalizeSymbol", () => {
  it("BTCUSDT → BTC/USDT", () => {
    expect(normalizeSymbol("BTCUSDT")).toBe("BTC/USDT");
  });
  it("BTC-USDT → BTC/USDT", () => {
    expect(normalizeSymbol("BTC-USDT")).toBe("BTC/USDT");
  });
  it("BTC/USDT inchangé", () => {
    expect(normalizeSymbol("BTC/USDT")).toBe("BTC/USDT");
  });
  it("SOLUSDC → SOL/USDC", () => {
    expect(normalizeSymbol("SOLUSDC")).toBe("SOL/USDC");
  });
});

describe("mergeTickers — priorité ws > db > démo", () => {
  const symbols = ["BTC/USDT", "ETH/USDT"];

  const wsTicker: RawTicker = {
    symbol: "BTC/USDT",
    provider: "binance",
    lastPrice: 65000,
    price24hPct: 2.5,
    volume24h: 1e9,
    high24h: 65200,
    low24h: 64000,
    timestamp: 1000,
  };

  const dbTicker: RawTicker = {
    symbol: "ETH/USDT",
    provider: "okx",
    lastPrice: 3400,
    price24hPct: -1.2,
    volume24h: 5e8,
    high24h: 3450,
    low24h: 3350,
    timestamp: 2000,
  };

  it("WS prioritaire sur DB", () => {
    const ws = new Map([["BTC/USDT", wsTicker]]);
    const out = mergeTickers(ws, [dbTicker], symbols);
    expect(out.get("BTC/USDT")!.source).toBe("ws");
    expect(out.get("BTC/USDT")!.lastPrice).toBe(65000);
    expect(out.get("ETH/USDT")!.source).toBe("db");
  });

  it("DB fallback quand pas de WS", () => {
    const ws = new Map<string, RawTicker>();
    const out = mergeTickers(ws, [wsTicker, dbTicker], symbols);
    expect(out.get("BTC/USDT")!.source).toBe("db");
    expect(out.get("BTC/USDT")!.lastPrice).toBe(65000);
    expect(out.get("ETH/USDT")!.source).toBe("db");
  });

  it("démo quand ni WS ni DB", () => {
    const out = mergeTickers(new Map(), [], symbols);
    expect(out.get("BTC/USDT")!.source).toBe("demo");
    expect(out.get("BTC/USDT")!.lastPrice).toBe(DEMO_PRICES["BTC/USDT"]);
    expect(out.get("ETH/USDT")!.source).toBe("demo");
  });

  it("DB restitué après normalisation du symbole", () => {
    const rawDb: RawTicker = { ...wsTicker, symbol: "btcusdt", provider: "binance" };
    const out = mergeTickers(new Map(), [rawDb], symbols);
    expect(out.get("BTC/USDT")!.source).toBe("db");
  });

  it("liste vide → démo pour tous les symboles demandés", () => {
    const syms = ["BTC/USDT", "ETH/USDT", "SOL/USDT", "XRP/USDT", "ADA/USDT", "AVAX/USDT", "BTC/USDC", "ETH/USDC", "SOL/USDC"];
    const out = mergeTickers(new Map(), [], syms);
    expect(out.size).toBe(9);
    for (const t of out.values()) expect(t.source).toBe("demo");
  });
});
