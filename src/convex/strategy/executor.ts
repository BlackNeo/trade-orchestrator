/* ============================================================
   STRATOS — Order Executor
   Exécution d'ordres : paper trading (simulation) + live
   (OKX / Binance). Gestion du slippage simulé, latence,
   rejets, et journalisation.
   ============================================================ */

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

// ---- Paper Trading Simulation ----

const PAPER_SLIPPAGE_BPS = 5; // 0.05% slippage simulé
const PAPER_LATENCY_MS = 80; // 80ms latency simulée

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

// ---- Live Order Placement (via Convex action context) ----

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
  const bodyObj = {
    instId: order.symbol.replace("/", "-"),
    tdMode: "isolated",
    side: order.side.toLowerCase(),
    ordType: order.type.toLowerCase(),
    sz: order.size.toString(),
  };

  if (order.type === "LIMIT") {
    (bodyObj as any).px = order.price.toString();
  }
  if (order.type === "STOP" || order.type === "STOP_LIMIT") {
    (bodyObj as any).slTriggerPx = (order.stopPrice ?? order.price).toString();
    (bodyObj as any).slOrdPx = "-1";
  }

  return {
    url: `${baseUrl}/api/v5/trade/order`,
    body: JSON.stringify(bodyObj),
    method: "POST",
  };
}

// ---- Validation before execution ----

export function validateOrderBasic(order: ExecOrder): { valid: boolean; error?: string } {
  if (order.size <= 0) return { valid: false, error: "Taille invalide" };
  if (order.price <= 0) return { valid: false, error: "Prix invalide" };
  if (order.leverage < 1 || order.leverage > 125) return { valid: false, error: "Levier invalide" };
  if (!order.symbol) return { valid: false, error: "Paire manquante" };
  if (order.type === "STOP" && !order.stopPrice) return { valid: false, error: "Stop price requis" };
  return { valid: true };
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
