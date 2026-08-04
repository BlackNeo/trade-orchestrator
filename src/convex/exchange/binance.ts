"use node";

import crypto from "crypto";
import { ExchangeApiError } from "./provider";

const BINANCE_FUTURES_BASE = "https://fapi.binance.com";
const BINANCE_FUTURES_TESTNET = "https://testnet.binancefuture.com";

function getBaseUrl(env: string): string {
  return env === "testnet" ? BINANCE_FUTURES_TESTNET : BINANCE_FUTURES_BASE;
}

function sign(queryString: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(queryString).digest("hex");
}

/** Parse a non-OK response into a classified ExchangeApiError. */
async function throwApiError(
  label: string,
  res: Response,
  provider: "binance" | "okx" = "binance"
): Promise<never> {
  const raw = await res.text();
  let code: string | undefined;
  let msg = raw;
  try {
    const j = JSON.parse(raw);
    code = j?.code !== undefined ? String(j.code) : undefined;
    msg = j?.msg ?? raw;
  } catch {
    // non-JSON body
  }
  throw new ExchangeApiError({
    message: `${label}: ${msg}`,
    code,
    provider,
    httpStatus: res.status,
  });
}

// ---- Public endpoints (no auth) ----

/** Ping — server time. Used for latency/connectivity diagnosis. */
export async function fetchServerTime(env: string = "production"): Promise<number> {
  const base = getBaseUrl(env);
  const res = await fetch(`${base}/fapi/v1/time`);
  if (!res.ok) await throwApiError("Binance time", res);
  const data = await res.json();
  return data.serverTime as number;
}

export async function fetchTicker(
  symbol: string,
  env: string = "production",
): Promise<{
  symbol: string;
  lastPrice: number;
  price24hPct: number;
  volume24h: number;
  high24h: number;
  low24h: number;
}> {
  const base = getBaseUrl(env);
  const res = await fetch(`${base}/fapi/v1/ticker/24hr?symbol=${symbol}`);
  if (!res.ok) await throwApiError(`Binance ticker ${symbol}`, res);
  const data = await res.json();
  return {
    symbol: data.symbol,
    lastPrice: parseFloat(data.lastPrice),
    price24hPct: parseFloat(data.priceChangePercent),
    volume24h: parseFloat(data.quoteVolume),
    high24h: parseFloat(data.highPrice),
    low24h: parseFloat(data.lowPrice),
  };
}

export async function fetchKlines(
  symbol: string,
  interval: string = "1h",
  limit: number = 100,
  env: string = "production",
): Promise<
  Array<{
    openTime: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
  }>
> {
  const base = getBaseUrl(env);
  const res = await fetch(
    `${base}/fapi/v1/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`,
  );
  if (!res.ok) await throwApiError(`Binance klines ${symbol}`, res);
  const data = await res.json();
  return data.map((k: any[]) => ({
    openTime: k[0],
    open: parseFloat(k[1]),
    high: parseFloat(k[2]),
    low: parseFloat(k[3]),
    close: parseFloat(k[4]),
    volume: parseFloat(k[5]),
  }));
}

/** Nombre de décimales d'un tick (ex: 0.01 → 2). */
function decimalsOf(v: number): number {
  if (!Number.isFinite(v) || v <= 0) return 8;
  return Math.max(0, String(v).split(".")[1]?.length ?? 0);
}

export interface ExchangeLimitsDoc {
  symbol: string;
  tickSize: number;
  stepSize: number;
  minNotional: number;
  pricePrecision: number;
  maxLeverage?: number;
}

/** Parse la réponse brute de /fapi/v1/exchangeInfo (endpoint public, sans clé). */
export function parseBinanceExchangeInfo(data: any): ExchangeLimitsDoc[] {
  const out: ExchangeLimitsDoc[] = [];
  for (const s of data?.symbols ?? []) {
    if (!s?.symbol) continue;
    let tickSize: number | undefined;
    let stepSize: number | undefined;
    let minNotional: number | undefined;
    for (const f of s.filters ?? []) {
      if (f?.filterType === "PRICE_FILTER") tickSize = parseFloat(f.tickSize);
      else if (f?.filterType === "LOT_SIZE") stepSize = parseFloat(f.stepSize);
      else if (f?.filterType === "MIN_NOTIONAL") minNotional = parseFloat(f.notional);
    }
    if (tickSize === undefined || !(tickSize > 0)) continue;
    out.push({
      symbol: s.symbol,
      tickSize,
      stepSize: stepSize !== undefined && stepSize > 0 ? stepSize : tickSize,
      minNotional: minNotional !== undefined && Number.isFinite(minNotional) ? minNotional : 0,
      pricePrecision: Number.isInteger(s.pricePrecision) ? s.pricePrecision : decimalsOf(tickSize),
    });
  }
  return out;
}

/**
 * Récupère les limites d'exécution (tickSize, stepSize, minNotional)
 * depuis l'endpoint PUBLIC — aucune clé API n'est utilisée.
 */
export async function fetchExchangeInfo(env: string = "production"): Promise<ExchangeLimitsDoc[]> {
  const base = getBaseUrl(env);
  const res = await fetch(`${base}/fapi/v1/exchangeInfo`);
  if (!res.ok) await throwApiError("Binance exchangeInfo", res);
  return parseBinanceExchangeInfo(await res.json());
}

// ---- Authenticated endpoints ----

export async function fetchAccountBalance(
  apiKey: string,
  apiSecret: string,
  env: string = "production",
): Promise<
  Array<{
    asset: string;
    free: number;
    locked: number;
    total: number;
  }>
> {
  const base = getBaseUrl(env);
  const timestamp = Date.now();
  const queryString = `timestamp=${timestamp}`;
  const signature = sign(queryString, apiSecret);

  const res = await fetch(
    `${base}/fapi/v2/account?${queryString}&signature=${signature}`,
    { headers: { "X-MBX-APIKEY": apiKey } },
  );
  if (!res.ok) await throwApiError("Binance account", res);
  const data = await res.json();
  return (data.assets || [])
    .filter((a: any) => parseFloat(a.walletBalance) !== 0)
    .map((a: any) => ({
      asset: a.asset,
      free: parseFloat(a.availableBalance),
      locked: parseFloat(a.walletBalance) - parseFloat(a.availableBalance),
      total: parseFloat(a.walletBalance),
    }));
}

export async function fetchPositions(
  apiKey: string,
  apiSecret: string,
  env: string = "production",
): Promise<
  Array<{
    symbol: string;
    side: "LONG" | "SHORT";
    size: number;
    entryPrice: number;
    markPrice: number;
    unrealizedPnl: number;
    leverage: number;
    margin: number;
    liquidationPrice: number;
  }>
> {
  const base = getBaseUrl(env);
  const timestamp = Date.now();
  const queryString = `timestamp=${timestamp}`;
  const signature = sign(queryString, apiSecret);

  const res = await fetch(
    `${base}/fapi/v2/positionRisk?${queryString}&signature=${signature}`,
    { headers: { "X-MBX-APIKEY": apiKey } },
  );
  if (!res.ok) await throwApiError("Binance positions", res);
  const data = await res.json();
  return data
    .filter((p: any) => parseFloat(p.positionAmt) !== 0)
    .map((p: any) => ({
      symbol: p.symbol,
      side: parseFloat(p.positionAmt) > 0 ? "LONG" : "SHORT",
      size: Math.abs(parseFloat(p.positionAmt)),
      entryPrice: parseFloat(p.entryPrice),
      markPrice: parseFloat(p.markPrice),
      unrealizedPnl: parseFloat(p.unRealizedProfit),
      leverage: parseInt(p.leverage),
      margin: parseFloat(p.isolatedMargin || p.initialMargin || "0"),
      liquidationPrice: parseFloat(p.liquidationPrice || "0"),
    }));
}

export async function fetchOpenOrders(
  apiKey: string,
  apiSecret: string,
  env: string = "production",
): Promise<
  Array<{
    orderId: string;
    symbol: string;
    side: "BUY" | "SELL";
    type: string;
    price: number;
    qty: number;
    status: string;
    time: number;
  }>
> {
  const base = getBaseUrl(env);
  const timestamp = Date.now();
  const queryString = `timestamp=${timestamp}`;
  const signature = sign(queryString, apiSecret);

  const res = await fetch(
    `${base}/fapi/v1/openOrders?${queryString}&signature=${signature}`,
    { headers: { "X-MBX-APIKEY": apiKey } },
  );
  if (!res.ok) await throwApiError("Binance openOrders", res);
  const data = await res.json();
  return data.map((o: any) => ({
    orderId: o.orderId.toString(),
    symbol: o.symbol,
    side: o.side,
    type: o.type,
    price: parseFloat(o.price),
    qty: parseFloat(o.origQty),
    status: o.status,
    time: o.time,
  }));
}
