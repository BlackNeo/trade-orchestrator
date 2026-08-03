/* ============================================================
   STRATOS — Provider Normalization
   Conversion paire/timeframe canonique → format natif provider.

   - Binance futures : "BTCUSDT", barres en minuscules ("1h", "5m")
   - OKX            : "BTC-USDT", barres heures/jours en majuscules
                     ("1H", "4H", "1D", "1W") — minutes en minuscules.
   ============================================================ */

export type ExchangeProvider = "binance" | "okx";

/**
 * Convertit une paire canonique ("BTC/USDT" ou "BTCUSDT")
 * au format natif du provider.
 */
export function toExchangeSymbol(provider: ExchangeProvider, pair: string): string {
  const compact = pair.replace("/", "").replace(/\s+/g, "").toUpperCase();
  if (provider === "okx") {
    // OKX instruments: "BTC-USDT"
    if (compact.includes("-")) return compact;
    const quote = compact.slice(-4); // USDT / USDC / BUSD
    const base = compact.slice(0, -4);
    return `${base}-${quote}`;
  }
  return compact;
}

/**
 * Convertit un timeframe canonique ("1h", "5m", "1d", "4h")
 * au format bar du provider.
 */
export function toExchangeBar(provider: ExchangeProvider, tf: string): string {
  const t = (tf ?? "1h").trim().toLowerCase();
  if (provider === "okx") {
    // OKX: minutes minuscules, heures/jours/semaines en majuscules
    return t.replace(/(\d+)(h|d|w|m)/, (_, n: string, u: string) =>
      u === "m" ? `${n}m` : `${n}${u.toUpperCase()}`,
    );
  }
  return t;
}

/** Paire "BTC-USDT" → "BTC/USDT" (affichage canonique). */
export function toDisplayPair(symbol: string): string {
  if (symbol.includes("/")) return symbol;
  if (symbol.includes("-")) {
    const [base, quote] = symbol.split("-");
    return `${base}/${quote}`;
  }
  const quote = symbol.slice(-4);
  const base = symbol.slice(0, -4);
  return `${base}/${quote}`;
}
