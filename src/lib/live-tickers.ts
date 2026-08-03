/**
 * Sources de prix live — logique pure, testable.
 *
 * Hiérarchie de repli par paire (garantit des données réelles en
 * permanence, même sans compte provider configuré) :
 *   1. WebSocket public (Binance/OKX, sans clé)  → source "ws"
 *   2. Tickers DB (remplis par le sync provider) → source "db"
 *   3. Prix démo (niveaux réalistes MVP)          → source "demo"
 */
import { MVP_PAIRS } from "./trading-data";

export type TickerSource = "ws" | "db" | "demo";

export interface LiveTicker {
  symbol: string;
  lastPrice: number;
  price24hPct: number;
  volume24h: number;
  high24h: number;
  low24h: number;
  timestamp: number;
  source: TickerSource;
  provider: string;
}

/** Forme minimale d'un ticker brut (WS ou DB) — compatible structurellement. */
export interface RawTicker {
  symbol: string;
  provider?: string;
  lastPrice: number;
  price24hPct: number;
  volume24h: number;
  high24h: number;
  low24h: number;
  timestamp: number;
}

/** Symboles des 9 paires MVP — abonnement WebSocket + repli démo. */
export const LIVE_SYMBOLS: string[] = MVP_PAIRS.map((p) => p.symbol);

/** Prix de repli par paire (niveaux réalistes du marché, août 2026). */
export const DEMO_PRICES: Record<string, number> = {
  "BTC/USDT": 64250,
  "ETH/USDT": 3390,
  "SOL/USDT": 165.4,
  "XRP/USDT": 0.523,
  "ADA/USDT": 0.421,
  "AVAX/USDT": 27.6,
  "BTC/USDC": 64180,
  "ETH/USDC": 3385,
  "SOL/USDC": 165.1,
};

/** Normalise un symbole brut vers "BASE/QUOTE" (BTCUSDT → BTC/USDT). */
export function normalizeSymbol(raw: string): string {
  let sym = raw.trim().toUpperCase().replace("-", "/");
  if (!sym.includes("/")) {
    const knownQuotes = ["USDT", "USDC", "USD", "BUSD", "BTC", "ETH"];
    for (const q of knownQuotes) {
      if (sym.endsWith(q) && sym.length > q.length) {
        sym = `${sym.slice(0, -q.length)}/${q}`;
        break;
      }
    }
  }
  return sym;
}

/**
 * Fusionne WS → DB → démo avec priorité par symbole.
 *
 * @param ws       tickers reçus par le WebSocket (Map symbol → ticker)
 * @param db       tickers de la base (sync provider)
 * @param symbols  paires à couvrir (dans l'ordre souhaité)
 */
export function mergeTickers(
  ws: Map<string, RawTicker>,
  db: RawTicker[],
  symbols: string[],
): Map<string, LiveTicker> {
  const dbBySymbol = new Map<string, RawTicker>();
  for (const t of db) dbBySymbol.set(normalizeSymbol(t.symbol), t);

  const out = new Map<string, LiveTicker>();
  for (const symbol of symbols) {
    const w = ws.get(symbol);
    const d = dbBySymbol.get(symbol);
    if (w) {
      out.set(symbol, { ...w, symbol, provider: w.provider ?? "unknown", source: "ws" });
    } else if (d) {
      out.set(symbol, { ...d, symbol, provider: d.provider ?? "unknown", source: "db" });
    } else {
      const demo = DEMO_PRICES[symbol];
      if (demo !== undefined) {
        out.set(symbol, {
          symbol,
          provider: "demo",
          lastPrice: demo,
          price24hPct: 0,
          volume24h: 0,
          high24h: demo,
          low24h: demo,
          timestamp: Date.now(),
          source: "demo",
        });
      }
    }
  }
  return out;
}
