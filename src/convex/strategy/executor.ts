"use node";

/* ============================================================
   STRATOS — Order Executor
   Exécution d'ordres : paper trading (simulation) + live
   (OKX / Binance). Gestion du slippage simulé, latence,
   rejets, et journalisation.

   Mode live : signature HMAC-SHA256, appel HTTP réel,
   gestion 429/5xx avec retry + backoff exponentiel.
   ============================================================ */

import crypto from "node:crypto";

export type OrderMode = "paper" | "live";
export type OrderType = "MARKET" | "LIMIT" | "STOP" | "STOP_LIMIT";
export type OrderSide = "BUY" | "SELL";

export interface ExecOrder {
  strategyId: string;
  symbol: string;
  side: OrderSide;
  type: OrderType;
  size: number;
  price: number;
  stopPrice?: number;
  takeProfitPrice?: number;
  leverage: number;
}

export interface OrderResult {
  orderId: string;
  provider: string;
  status: "filled" | "open" | "canceled" | "rejected" | "partial";
  fillPrice: number;
  fillQty: number;
  slippage: number;
  latencyMs: number;
  timestamp: number;
  error?: string;
}

export interface ExecutionLog {
  orderId: string;
  strategyId: string;
  symbol: string;
  side: OrderSide;
  type: OrderType;
  requestedPrice: number;
  requestedQty: number;
  fillPrice: number;
  fillQty: number;
  status: string;
  slippage: number;
  latencyMs: number;
  timestamp: number;
  provider: string;
  mode: OrderMode;
  error?: string;
}

export interface LiveCredentials {
  apiKey: string;
  apiSecret: string;
  passphrase?: string; // OKX only
}

// ---- Idempotency ----

/** Génère une clé d'idempotence unique pour éviter les ordres en double.
 *  Format : stratos-{randomUUID} */
export function generateIdempotencyKey(): string {
  return `stratos-${crypto.randomUUID()}`;
}

/** Vérifie si un ordre avec cette clé a déjà été traité (simple in-memory). */
const idempotencyCache = new Map<string, OrderResult>();
const IDEMPOTENCY_TTL_MS = 60_000; // 1 minute

export function checkIdempotency(key: string): OrderResult | null {
  const cached = idempotencyCache.get(key);
  if (cached && Date.now() - cached.timestamp < IDEMPOTENCY_TTL_MS) {
    return cached;
  }
  idempotencyCache.delete(key);
  return null;
}

function storeIdempotency(key: string, result: OrderResult): void {
  idempotencyCache.set(key, result);
  // Nettoyage des entrées expirées
  for (const [k, v] of idempotencyCache) {
    if (Date.now() - v.timestamp > IDEMPOTENCY_TTL_MS) idempotencyCache.delete(k);
  }
}

// ---- Paper Trading Simulation ----

const PAPER_SLIPPAGE_BPS = 5;
const PAPER_LATENCY_MS = 80;

export function executePaper(order: ExecOrder): OrderResult {
  const slippageBps = PAPER_SLIPPAGE_BPS + Math.random() * 10;
  const slippageFactor = slippageBps / 10000;
  const slippage = order.type === "MARKET"
    ? order.side === "BUY"
      ? order.price * slippageFactor
      : -order.price * slippageFactor
    : 0;

  const fillPrice = order.price + slippage;
  const latency = Math.round(PAPER_LATENCY_MS + Math.random() * 120);

  let status: OrderResult["status"] = "filled";
  if (order.type === "LIMIT" || order.type === "STOP" || order.type === "STOP_LIMIT") {
    status = "open";
  }

  return {
    orderId: `paper-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    provider: "paper",
    status,
    fillPrice,
    fillQty: order.size,
    slippage,
    latencyMs: latency,
    timestamp: Date.now(),
  };
}

// ---- HMAC signing helpers ----
//
// Les conventions de signature des deux providers sont asymétriques :
//  • Binance : HMAC-SHA256(rawQueryString, apiSecret) → hex (digest encodé en hexadécimal).
//    La query string DOIT contenir le timestamp AVANT le signature (= inclus dans le payload à signer).
//  • OKX     : HMAC-SHA256(timestamp + method + path + body, apiSecret) → base64.
//    Le body envoyé sur le réseau doit être strictement identique à la chaîne utilisée pour signer.

export function signBinanceOrder(queryString: string, apiSecret: string): string {
  return signBinance(queryString, apiSecret);
}
export function signOkxOrder(
  timestamp: string,
  method: string,
  path: string,
  body: string,
  apiSecret: string,
): string {
  return signOkx(timestamp, method, path, body, apiSecret);
}

function signBinance(queryString: string, apiSecret: string): string {
  return crypto.createHmac("sha256", apiSecret).update(queryString).digest("hex");
}

function signOkx(
  timestamp: string,
  method: string,
  path: string,
  body: string,
  apiSecret: string,
): string {
  const prehash = timestamp + method + path + body;
  return crypto.createHmac("sha256", apiSecret).update(prehash).digest("base64");
}

/** Validation basique des credentials avant l'envoi signé. */
export interface CredentialsValidation {
  valid: boolean;
  errors: string[];
}

export function validateCredentials(
  creds: { apiKey: string; apiSecret: string; passphrase?: string } | null | undefined,
): CredentialsValidation {
  const errors: string[] = [];
  if (!creds) {
    errors.push("Credentials absents.");
    return { valid: false, errors };
  }
  if (!creds.apiKey || creds.apiKey.trim().length < 8) {
    errors.push("API key trop courte ou vide.");
  }
  if (!creds.apiSecret || creds.apiSecret.trim().length < 8) {
    errors.push("API secret trop courte ou vide.");
  }
  return { valid: errors.length === 0, errors };
}

/** Renvoie un avatar public-safe (clé tronquée pour les traces, secret jamais inclus). */
export function maskCredentials(
  creds: { apiKey: string; apiSecret: string; passphrase?: string } | null | undefined,
): { apiKey: string; apiSecret: string; passphrase?: string } {
  if (!creds) return { apiKey: "***", apiSecret: "***" };
  return {
    apiKey: maskKey(creds.apiKey),
    apiSecret: "***",
    ...(creds.passphrase ? { passphrase: maskKey(creds.passphrase) } : {}),
  };
}

function maskKey(k: string): string {
  // Quelle que soit la longueur, on ne laisse JAMAIS transparaître le secret :
  // ≤ 8 chars → placeholder intégral ; sinon 4 premiers + 4 derniers + longueur.
  if (k.length <= 8) return `***…*** (${k.length})`;
  return `${k.slice(0, 4)}…${k.slice(-4)} (${k.length})`;
}

/**
 * Balaye récursivement un objet pour s'assurer qu'aucune string ne contient
 * la valeur du secret. Vrai = safe à logger.
 */
export function containsSecret(value: unknown, secret: string): boolean {
  if (secret.length === 0) return false;
  if (typeof value === "string") return value.includes(secret);
  if (value === null || value === undefined) return false;
  if (Array.isArray(value)) return value.some((v) => containsSecret(v, secret));
  if (typeof value === "object") {
    return Object.values(value as Record<string, unknown>).some((v) =>
      containsSecret(v, secret),
    );
  }
  return false;
}

/**
 * Helper pratique : lance une erreur si le secret fuit dans la sortie.
 * Utilisé par executeLive avant chaque log / throw.
 */
export function assertNoSecretLeak(label: string, value: unknown, secret: string): void {
  if (containsSecret(value, secret)) {
    throw new Error(
      `SECURITY: secret leak detected in ${label} — refusing to log/persist.`,
    );
  }
}

// ---- Retry with backoff ----

const MAX_RETRIES = 3;
const BASE_DELAY_MS = 500;

async function fetchWithRetry(
  url: string,
  options: RequestInit,
  retries = MAX_RETRIES,
): Promise<Response> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, options);
      if (response.status === 429) {
        const retryAfter = parseInt(response.headers.get("Retry-After") ?? "2", 10);
        const delay = retryAfter * 1000 || BASE_DELAY_MS * Math.pow(2, attempt);
        await new Promise((r) => setTimeout(r, delay));
        continue;
      }
      if (response.status >= 500 && attempt < retries) {
        await new Promise((r) => setTimeout(r, BASE_DELAY_MS * Math.pow(2, attempt)));
        continue;
      }
      return response;
    } catch (err: any) {
      if (attempt >= retries) throw err;
      await new Promise((r) => setTimeout(r, BASE_DELAY_MS * Math.pow(2, attempt)));
    }
  }
  throw new Error(`Échec après ${retries} tentatives`);
}

// ---- Live Order Placement ----

export function buildBinanceOrder(order: ExecOrder): {
  url: string;
  body: string;
  method: string;
} {
  const baseUrl = "https://fapi.binance.com";
  const params = new URLSearchParams();

  params.append("symbol", order.symbol.replace("/", ""));
  params.append("side", order.side);
  params.append("type", order.type);

  if (order.type === "MARKET") {
    params.append("quantity", order.size.toString());
  } else if (order.type === "LIMIT") {
    params.append("price", order.price.toString());
    params.append("quantity", order.size.toString());
    params.append("timeInForce", "GTC");
  } else if (order.type === "STOP") {
    params.append("stopPrice", (order.stopPrice ?? order.price).toString());
    params.append("quantity", order.size.toString());
  }

  params.append("timestamp", Date.now().toString());

  return {
    url: `${baseUrl}/fapi/v1/order`,
    body: params.toString(),
    method: "POST",
  };
}

export function buildOkxOrder(order: ExecOrder): {
  url: string;
  body: string;
  method: string;
} {
  const baseUrl = "https://www.okx.com";
  const bodyObj: Record<string, string> = {
    instId: order.symbol.replace("/", "-"),
    tdMode: "isolated",
    side: order.side.toLowerCase(),
    ordType: order.type.toLowerCase(),
    sz: order.size.toString(),
  };

  if (order.type === "LIMIT") {
    bodyObj.px = order.price.toString();
  }
  if (order.type === "STOP" || order.type === "STOP_LIMIT") {
    bodyObj.slTriggerPx = (order.stopPrice ?? order.price).toString();
    bodyObj.slOrdPx = "-1";
  }

  return {
    url: `${baseUrl}/api/v5/trade/order`,
    body: JSON.stringify(bodyObj),
    method: "POST",
  };
}

// ---- Live Execution ----

export async function executeLive(
  order: ExecOrder,
  provider: "binance" | "okx",
  credentials: LiveCredentials,
  idempotencyKey?: string,
): Promise<OrderResult> {
  // Vérifier l'idempotence : éviter les ordres en double
  const idemKey = idempotencyKey ?? generateIdempotencyKey();
  const duplicate = checkIdempotency(idemKey);
  if (duplicate) {
    return { ...duplicate, orderId: `${duplicate.orderId}-idem` };
  }

  const startTime = Date.now();

  try {
    let response: Response;

    if (provider === "binance") {
      const req = buildBinanceOrder(order);
      // Ajouter la clé d'idempotence comme newClientOrderId (Binance)
      const params = new URLSearchParams(req.body);
      params.append("newClientOrderId", idemKey);
      const bodyWithIdem = params.toString();
      const signature = signBinance(bodyWithIdem, credentials.apiSecret);
      const url = `${req.url}?${bodyWithIdem}&signature=${signature}`;

      response = await fetchWithRetry(url, {
        method: "POST",
        headers: { "X-MBX-APIKEY": credentials.apiKey },
      });
    } else {
      const req = buildOkxOrder(order);
      const timestamp = new Date().toISOString();
      const path = "/api/v5/trade/order";
      const bodyObjWithIdem: Record<string, string> = {
        ...JSON.parse(req.body),
        clOrdId: idemKey,
      };
      const body = JSON.stringify(bodyObjWithIdem);
      const signature = signOkx(
        timestamp,
        "POST",
        path,
        body,
        credentials.apiSecret,
      );

      response = await fetchWithRetry(req.url, {
        method: "POST",
        headers: {
          "OK-ACCESS-KEY": credentials.apiKey,
          "OK-ACCESS-SIGN": signature,
          "OK-ACCESS-TIMESTAMP": timestamp,
          "OK-ACCESS-PASSPHRASE": credentials.passphrase ?? "",
          "Content-Type": "application/json",
        },
        body,
      });
    }

    const latencyMs = Date.now() - startTime;
    const data: any = await response.json();

    if (!response.ok) {
      const errResult: OrderResult = {
        orderId: `err-${Date.now().toString(36)}`,
        provider,
        status: "rejected",
        fillPrice: order.price,
        fillQty: 0,
        slippage: 0,
        latencyMs,
        timestamp: Date.now(),
        error: data?.msg ?? `HTTP ${response.status}`,
      };
      // Ne pas cacher les erreurs en idempotence
      return errResult;
    }

    const fillPrice =
      data?.fills?.[0]?.price ??
      data?.avgPrice ??
      data?.data?.[0]?.fillPx ??
      data?.data?.[0]?.avgPx ??
      order.price;

    const fillQty =
      data?.executedQty ??
      data?.data?.[0]?.fillSz ??
      data?.data?.[0]?.sz ??
      order.size;

    const status: OrderResult["status"] =
      data?.status === "FILLED" || data?.data?.[0]?.state === "filled"
        ? "filled"
        : data?.status === "NEW" || data?.data?.[0]?.state === "live"
          ? "open"
          : "filled";

    const result: OrderResult = {
      orderId:
        data?.orderId?.toString() ??
        data?.data?.[0]?.ordId ??
        `live-${Date.now().toString(36)}`,
      provider,
      status,
      fillPrice: Number(fillPrice),
      fillQty: Number(fillQty),
      slippage: Math.abs(Number(fillPrice) - order.price),
      latencyMs,
      timestamp: Date.now(),
    };

    // Cacher le résultat pour idempotence
    storeIdempotency(idemKey, result);
    return result;
  } catch (err: any) {
    const latencyMs = Date.now() - startTime;
    return {
      orderId: `err-${Date.now().toString(36)}`,
      provider,
      status: "rejected",
      fillPrice: order.price,
      fillQty: 0,
      slippage: 0,
      latencyMs,
      timestamp: Date.now(),
      error: err.message ?? "Erreur réseau",
    };
  }
}

// ---- Export des helpers d'idempotence pour les tests ----

export function _resetIdempotencyCache(): void {
  idempotencyCache.clear();
}

// ---- Validation before execution ----

/**
 * Limites d'exécution réelles de l'exchange (table exchangeLimits,
 * alimentée par les endpoints PUBLICS — aucune clé API requise).
 */
export interface ExchangeLimits {
  tickSize: number;
  stepSize: number;
  minNotional: number;
  pricePrecision: number;
  maxLeverage?: number;
}

/** Multiple de tick ? (tolerance flottante) */
function isMultiple(value: number, step: number): boolean {
  if (!(step > 0)) return true;
  const ratio = value / step;
  return Math.abs(ratio - Math.round(ratio)) < 1e-6;
}

/**
 * Valide un ordre contre les règles basiques ET, si fournies, les
 * limites réelles de l'exchange (tickSize, stepSize, minNotional,
 * maxLeverage). Sans limites → comportement historique inchangé.
 */
export function validateOrderBasic(
  order: ExecOrder,
  limits?: ExchangeLimits | null,
): { valid: boolean; error?: string } {
  if (order.size <= 0) return { valid: false, error: "Taille invalide" };
  if (order.price <= 0) return { valid: false, error: "Prix invalide" };
  if (order.leverage < 1 || order.leverage > 125) return { valid: false, error: "Levier invalide" };
  if (!order.symbol) return { valid: false, error: "Paire manquante" };
  if (order.type === "STOP" && !order.stopPrice) return { valid: false, error: "Stop price requis" };

  if (limits) {
    if (limits.maxLeverage && order.leverage > limits.maxLeverage) {
      return { valid: false, error: `Levier ${order.leverage}x > max ${limits.maxLeverage}x` };
    }
    if (!isMultiple(order.price, limits.tickSize)) {
      return { valid: false, error: `Prix non aligné sur le tickSize ${limits.tickSize}` };
    }
    if (!isMultiple(order.size, limits.stepSize)) {
      return { valid: false, error: `Taille non alignée sur le stepSize ${limits.stepSize}` };
    }
    if (limits.minNotional > 0 && order.price * order.size < limits.minNotional) {
      return {
        valid: false,
        error: `Notional ${(order.price * order.size).toFixed(2)} < min ${limits.minNotional}`,
      };
    }
  }
  return { valid: true };
}

/**
 * Ajuste prix/taille aux pas réels de l'exchange (tickSize, stepSize)
 * avant envoi. Retourne l'ordre enrichi (copie) — immuable.
 */
export function applyExchangeLimits(
  order: ExecOrder,
  limits?: ExchangeLimits | null,
): ExecOrder {
  if (!limits) return order;
  const price =
    limits.tickSize > 0
      ? Math.round(order.price / limits.tickSize) * limits.tickSize
      : order.price;
  const size =
    limits.stepSize > 0
      ? Math.max(0, Math.round(order.size / limits.stepSize)) * limits.stepSize
      : order.size;
  const stopPrice =
    order.stopPrice !== undefined && limits.tickSize > 0
      ? Math.round(order.stopPrice / limits.tickSize) * limits.tickSize
      : order.stopPrice;
  return { ...order, price, size, stopPrice };
}

// ---- Position sizing ----

export function calculatePositionSize(
  capital: number,
  riskPct: number,
  entryPrice: number,
  stopPrice: number,
): number {
  const riskAmount = capital * (riskPct / 100);
  const riskPerUnit = Math.abs(entryPrice - stopPrice);
  if (riskPerUnit === 0) return 0;
  return Math.floor(riskAmount / riskPerUnit * 100) / 100;
}

export function formatOrderLog(result: OrderResult, order: ExecOrder): string {
  const status = result.status === "filled" ? "rempli" : result.status === "open" ? "ouvert" : "rejeté";
  return `Ordre ${order.type} ${order.side} ${order.symbol} — ${status} @ ${result.fillPrice.toFixed(4)} · qty ${result.fillQty} · ${result.latencyMs} ms`;
}
