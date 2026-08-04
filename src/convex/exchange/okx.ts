"use node";

import crypto from "crypto";
import { ExchangeApiError } from "./provider";

const OKX_BASE = "https://www.okx.com";
const OKX_DEMO = "https://www.okx.com";

function getBaseUrl(env: string): string {
  return env === "testnet" ? OKX_DEMO : OKX_BASE;
}

function sign(timestamp: string, method: string, path: string, body: string, secret: string): string {
  const prehash = timestamp + method.toUpperCase() + path + body;
  return crypto.createHmac("sha256", secret).update(prehash).digest("base64");
}

/** Parse a non-OK response into a classified ExchangeApiError. */
async function throwApiError(
  label: string,
  res: Response,
  provider: "binance" | "okx" = "okx"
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

/** OKX code guard — throw classified error when body code !== "0". */
function throwOkxCode(json: any, label: string, provider: "binance" | "okx" = "okx"): never {
  throw new ExchangeApiError({
    message: `${label}: ${json?.msg ?? "API error"}`,
    code: json?.code,
    provider,
  });
}

// ---- Public endpoints (no auth) ----

/** Ping — server time. Used for latency/connectivity diagnosis. */
export async function fetchServerTime(env: string = "production"): Promise<number> {
  const base = getBaseUrl(env);
  const res = await fetch(`${base}/api/v5/public/time`);
  if (!res.ok) await throwApiError("OKX time", res);
  const json = await res.json();
  if (json.code !== "0") throwOkxCode(json, "OKX time");
  return parseInt(json.data[0].ts, 10);
}

export async function fetchTicker(
  instId: string,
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
  const res = await fetch(
    `${base}/api/v5/market/ticker?instId=${instId}`,
  );
  if (!res.ok) await throwApiError(`OKX ticker ${instId}`, res);
  const json = await res.json();
  if (json.code !== "0") throwOkxCode(json, `OKX ticker ${instId}`);
  const d = json.data[0];
  return {
    symbol: d.instId,
    lastPrice: parseFloat(d.last),
    price24hPct: parseFloat(d.sodUtc8) > 0
      ? ((parseFloat(d.last) - parseFloat(d.sodUtc8)) / parseFloat(d.sodUtc8)) * 100
      : 0,
    volume24h: parseFloat(d.volCcy24h),
    high24h: parseFloat(d.high24h),
    low24h: parseFloat(d.low24h),
  };
}

export async function fetchKlines(
  instId: string,
  bar: string = "1H",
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
    `${base}/api/v5/market/candles?instId=${instId}&bar=${bar}&limit=${limit}`,
  );
  if (!res.ok) await throwApiError(`OKX klines ${instId}`, res);
  const json = await res.json();
  if (json.code !== "0") throwOkxCode(json, `OKX klines ${instId}`);
  return json.data.map((k: any[]) => ({
    openTime: parseInt(k[0]),
    open: parseFloat(k[1]),
    high: parseFloat(k[2]),
    low: parseFloat(k[3]),
    close: parseFloat(k[4]),
    volume: parseFloat(k[5]),
  }));
}

/** Nombre de décimales d'un tick (ex: 0.1 → 1). */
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

/** Parse la réponse brute de /api/v5/public/instruments (endpoint public, sans clé). */
export function parseOkxInstruments(data: any): ExchangeLimitsDoc[] {
  const out: ExchangeLimitsDoc[] = [];
  for (const d of data?.data ?? []) {
    if (!d?.instId) continue;
    const tickSize = parseFloat(d.tickSz);
    const stepSize = parseFloat(d.lotSz);
    if (!(tickSize > 0)) continue;
    const minSz = parseFloat(d.minSz);
    const ctVal = parseFloat(d.ctVal);
    const maxLeverage = d.lever ? parseInt(d.lever, 10) : undefined;
    out.push({
      symbol: d.instId,
      tickSize,
      stepSize: stepSize > 0 ? stepSize : tickSize,
      minNotional:
        Number.isFinite(minSz) && Number.isFinite(ctVal) && minSz > 0
          ? minSz * ctVal
          : 0,
      pricePrecision: decimalsOf(tickSize),
      maxLeverage: maxLeverage && maxLeverage > 0 ? maxLeverage : undefined,
    });
  }
  return out;
}

/**
 * Récupère les limites d'exécution (tickSz, lotSz, minSz) depuis
 * l'endpoint PUBLIC — aucune clé API n'est utilisée.
 */
export async function fetchExchangeInfo(env: string = "production"): Promise<ExchangeLimitsDoc[]> {
  const base = getBaseUrl(env);
  const res = await fetch(`${base}/api/v5/public/instruments?instType=SWAP`);
  if (!res.ok) await throwApiError("OKX instruments", res);
  const json = await res.json();
  if (json.code !== "0") throwOkxCode(json, "OKX instruments");
  return parseOkxInstruments(json);
}

// ---- Authenticated endpoints ----

function authHeaders(
  apiKey: string,
  secret: string,
  passphrase: string,
  method: string,
  path: string,
  body: string = "",
): Record<string, string> {
  const timestamp = new Date().toISOString();
  const sig = sign(timestamp, method, path, body, secret);
  return {
    "OK-ACCESS-KEY": apiKey,
    "OK-ACCESS-SIGN": sig,
    "OK-ACCESS-TIMESTAMP": timestamp,
    "OK-ACCESS-PASSPHRASE": passphrase,
    "Content-Type": "application/json",
  };
}

export async function fetchAccountBalance(
  apiKey: string,
  secret: string,
  passphrase: string,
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
  const path = "/api/v5/account/balance";
  const headers = authHeaders(apiKey, secret, passphrase, "GET", path);

  const res = await fetch(`${base}${path}`, { headers });
  if (!res.ok) await throwApiError("OKX balance", res);
  const json = await res.json();
  if (json.code !== "0") throwOkxCode(json, "OKX balance");

  const details = json.data?.[0]?.details || [];
  return details
    .filter((d: any) => parseFloat(d.availBal) > 0 || parseFloat(d.frozenBal) > 0)
    .map((d: any) => ({
      asset: d.ccy,
      free: parseFloat(d.availBal),
      locked: parseFloat(d.frozenBal),
      total: parseFloat(d.eq),
    }));
}

export async function fetchPositions(
  apiKey: string,
  secret: string,
  passphrase: string,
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
  const path = "/api/v5/account/positions";
  const headers = authHeaders(apiKey, secret, passphrase, "GET", path);

  const res = await fetch(`${base}${path}`, { headers });
  if (!res.ok) await throwApiError("OKX positions", res);
  const json = await res.json();
  if (json.code !== "0") throwOkxCode(json, "OKX positions");

  return json.data
    .filter((p: any) => parseFloat(p.pos) !== 0)
    .map((p: any) => ({
      symbol: p.instId,
      side: parseFloat(p.pos) > 0 ? "LONG" : "SHORT",
      size: Math.abs(parseFloat(p.pos)),
      entryPrice: parseFloat(p.avgPx),
      markPrice: parseFloat(p.markPx),
      unrealizedPnl: parseFloat(p.upl),
      leverage: parseInt(p.lever),
      margin: parseFloat(p.margin),
      liquidationPrice: parseFloat(p.liqPx || "0"),
    }));
}

export async function fetchOpenOrders(
  apiKey: string,
  secret: string,
  passphrase: string,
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
  const path = "/api/v5/trade/orders-pending";
  const headers = authHeaders(apiKey, secret, passphrase, "GET", path);

  const res = await fetch(`${base}${path}`, { headers });
  if (!res.ok) await throwApiError("OKX openOrders", res);
  const json = await res.json();
  if (json.code !== "0") throwOkxCode(json, "OKX openOrders");

  return json.data.map((o: any) => ({
    orderId: o.ordId,
    symbol: o.instId,
    side: o.side.toUpperCase() as "BUY" | "SELL",
    type: o.ordType,
    price: parseFloat(o.px),
    qty: parseFloat(o.sz),
    status: o.state,
    time: parseInt(o.cTime),
  }));
}
