// ---- Unified provider model (pure TS — shared by Convex backend & frontend) ----

export type ProviderKind = "binance" | "okx";
export type ProviderEnv = "production" | "testnet";

/** Operational state of a connector after a diagnosis. */
export type ConnectionStatus =
  | "connected"
  | "disconnected"
  | "partial"
  | "error"
  | "unknown";

export type ErrorClass =
  | "network"
  | "auth"
  | "invalid_credentials"
  | "permission"
  | "rate_limit"
  | "invalid_parameters"
  | "server"
  | "unknown";

export interface ProviderCapabilities {
  provider: ProviderKind;
  label: string;
  maxLeverage: number;
  orderTypes: string[];
  supportsWebSocket: boolean;
  wsEndpointProd: string;
  wsEndpointTestnet: string;
  rateLimitMinute: number;
  takerFeeBps: number;
  makerFeeBps: number;
  marginModes: string[];
  supportsReduceOnly: boolean;
  supportsTrailingStop: boolean;
  klineIntervals: string[];
  notes: string[];
}

export const PROVIDER_CAPABILITIES: Record<ProviderKind, ProviderCapabilities> = {
  binance: {
    provider: "binance",
    label: "Binance Futures",
    maxLeverage: 125,
    orderTypes: [
      "LIMIT",
      "MARKET",
      "STOP",
      "STOP_MARKET",
      "TAKE_PROFIT_MARKET",
      "TRAILING_STOP_MARKET",
    ],
    supportsWebSocket: true,
    wsEndpointProd: "wss://fstream.binance.com",
    wsEndpointTestnet: "wss://stream.binancefuture.com",
    rateLimitMinute: 2400,
    takerFeeBps: 4,
    makerFeeBps: 2,
    marginModes: ["cross", "isolated"],
    supportsReduceOnly: true,
    supportsTrailingStop: true,
    klineIntervals: ["1m", "5m", "15m", "1h", "4h", "1d"],
    notes: ["Signature HMAC SHA-256", "Symbole ex : BTCUSDT", "Testnet : testnet.binancefuture.com"],
  },
  okx: {
    provider: "okx",
    label: "OKX",
    maxLeverage: 100,
    orderTypes: ["market", "limit", "post_only", "fok", "ioc", "optimal_limit_ioc"],
    supportsWebSocket: true,
    wsEndpointProd: "wss://ws.okx.com:8443",
    wsEndpointTestnet: "wss://wspap.okx.com:8443",
    rateLimitMinute: 600,
    takerFeeBps: 5,
    makerFeeBps: 2,
    marginModes: ["cross", "isolated"],
    supportsReduceOnly: true,
    supportsTrailingStop: true,
    klineIntervals: ["1m", "5m", "15m", "1H", "4H", "1D"],
    notes: ["Signature HMAC SHA-256 base64", "InstId ex : BTC-USDT-SWAP", "Demo : compte demo trader"],
  },
};

// ---- Structured API error with classification ----

export class ExchangeApiError extends Error {
  readonly code: string;
  readonly className: ErrorClass;
  readonly retryable: boolean;
  readonly provider: ProviderKind;
  readonly httpStatus?: number;

  constructor(opts: {
    message: string;
    code?: string | number;
    provider: ProviderKind;
    httpStatus?: number;
  }) {
    super(opts.message);
    this.name = "ExchangeApiError";
    this.provider = opts.provider;
    this.httpStatus = opts.httpStatus;
    const classified =
      opts.code !== undefined
        ? classifyProviderCode(opts.code, opts.provider, opts.httpStatus)
        : classifyHttpStatus(opts.httpStatus);
    this.code = opts.code !== undefined ? String(opts.code) : classified.className.toUpperCase();
    this.className = classified.className;
    this.retryable = classified.retryable;
  }
}

export function classifyHttpStatus(
  status?: number
): { className: ErrorClass; retryable: boolean } {
  if (!status) return { className: "unknown", retryable: false };
  if (status === 400) return { className: "invalid_parameters", retryable: false };
  if (status === 401) return { className: "auth", retryable: false };
  if (status === 403) return { className: "permission", retryable: false };
  if (status === 418 || status === 429) return { className: "rate_limit", retryable: true };
  if (status >= 500) return { className: "server", retryable: true };
  return { className: "unknown", retryable: false };
}

const BINANCE_CODE_CLASS: Record<string, { className: ErrorClass; retryable: boolean }> = {
  "-1021": { className: "invalid_parameters", retryable: true }, // timestamp recency
  "-1003": { className: "rate_limit", retryable: true }, // too many requests
  "-2014": { className: "invalid_credentials", retryable: false }, // invalid api key
  "-2015": { className: "invalid_credentials", retryable: false }, // invalid api-key/ip
  "-2011": { className: "permission", retryable: false }, // permission denied / unknown order
  "-2018": { className: "invalid_parameters", retryable: false }, // insufficient balance
  "-2021": { className: "invalid_parameters", retryable: false }, // order would trigger
  "-1006": { className: "server", retryable: true }, // unexpected response
  "-1020": { className: "server", retryable: true }, // unsupported operation
  "-1004": { className: "server", retryable: true }, // server busy
};

const OKX_CODE_CLASS: Record<string, { className: ErrorClass; retryable: boolean }> = {
  "50111": { className: "invalid_credentials", retryable: false }, // invalid OK-ACCESS-KEY
  "50112": { className: "invalid_credentials", retryable: false }, // ip not allowed
  "50113": { className: "invalid_credentials", retryable: false }, // invalid OK-ACCESS-SIGN
  "50114": { className: "invalid_parameters", retryable: true }, // invalid OK-ACCESS-TIMESTAMP
  "50115": { className: "invalid_credentials", retryable: false }, // invalid passphrase
  "50101": { className: "invalid_parameters", retryable: true }, // timestamp expired
  "50004": { className: "rate_limit", retryable: true },
  "50011": { className: "rate_limit", retryable: true },
  "50016": { className: "permission", retryable: false }, // insufficient permissions
  "50001": { className: "server", retryable: true }, // service unavailable
  "50013": { className: "server", retryable: true }, // duplicate order
  "50110": { className: "server", retryable: true },
};

export function classifyProviderCode(
  code: string | number,
  provider: ProviderKind,
  httpStatus?: number
): { className: ErrorClass; retryable: boolean } {
  const map = provider === "binance" ? BINANCE_CODE_CLASS : OKX_CODE_CLASS;
  const found = map[String(code)];
  if (found) return found;
  if (httpStatus) return classifyHttpStatus(httpStatus);
  return { className: "unknown", retryable: false };
}

export function classifyExchangeError(
  err: unknown,
  provider: ProviderKind
): { code: string; className: ErrorClass; retryable: boolean; message: string } {
  if (err instanceof ExchangeApiError) {
    return { code: err.code, className: err.className, retryable: err.retryable, message: err.message };
  }
  const message = err instanceof Error ? err.message : String(err);
  if (/fetch failed|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|aborted|network|timeout/i.test(message)) {
    return { code: "NETWORK", className: "network", retryable: true, message };
  }
  return { code: "UNKNOWN", className: "unknown", retryable: false, message };
}

// ---- Human-readable metadata for the UI ----

export const ERROR_CLASS_LABEL: Record<ErrorClass, string> = {
  network: "réseau",
  auth: "authentification",
  invalid_credentials: "credentials invalides",
  permission: "permission manquante",
  rate_limit: "rate limit",
  invalid_parameters: "paramètres invalides",
  server: "serveur",
  unknown: "inconnu",
};

export const STATUS_META: Record<ConnectionStatus, { label: string; description: string }> = {
  connected: { label: "connecté", description: "Ping & authentification validés" },
  disconnected: { label: "déconnecté", description: "Ping réseau en échec" },
  partial: { label: "partiel", description: "Auth OK — certaines routes en échec" },
  error: { label: "erreur", description: "Authentification refusée" },
  unknown: { label: "inconnu", description: "Non diagnostiqué" },
};
