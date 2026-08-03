/* ============================================================
   STRATOS — Business Events & Module Interfaces
   Définition typée des événements qui circulent entre les
   modules : stratégie → signal → risk → ordre → position → logs
   → notifications → analytics.

   Chaque événement est immuable et sérialisable (Convex-safe) :
   il constitue la source de vérité de la piste d'audit.
   ============================================================ */

/* ─── Direction & statuts partagés ─── */

export type SignalDirection = "LONG" | "SHORT" | "NONE";
export type OrderSide = "BUY" | "SELL";
export type OrderType = "MARKET" | "LIMIT" | "STOP" | "STOP_LIMIT";
export type OrderStatus =
  | "NEW" | "PENDING" | "PARTIALLY_FILLED" | "FILLED"
  | "CANCELED" | "REJECTED" | "EXPIRED";
export type Provider = "binance" | "okx";
export type ExecutionMode = "paper" | "live";

/* ─── 1. Event: Signal généré ─── */

export interface SignalGeneratedEvent {
  type: "signal.generated";
  strategyId: string;
  strategyType: string;
  provider: Provider;
  pair: string;
  timeframe: string;
  direction: SignalDirection;
  price: number;
  confidence: number;      // 0..1
  reason: string;          // motifs lisibles (filtres, indicateurs)
  metadata: Record<string, any>; // atrPct, rsi, ema, adx, etc.
  klineCount: number;
  timestamp: number;
}

/* ─── 2. Event: Décision de risque ─── */

export interface RiskCheckResult {
  id: string;
  name: string;
  passed: boolean;
  value: string;
  threshold: string;
  severity: "critical" | "warning" | "info";
}

export interface RiskDecisionEvent {
  type: "risk.decision";
  strategyId: string;
  pair: string;
  side: OrderSide;
  allowed: boolean;
  reason?: string;             // raison de blocage si refus
  checks: RiskCheckResult[];   // toutes les vérifications
  violations: Array<{
    ruleId: string;
    ruleName: string;
    severity: "critical" | "warning" | "info";
    message: string;
    blocked: boolean;
  }>;
  simulationMode: boolean;
  adjustedSize?: number;       // taille recalculée si ajustée
  timestamp: number;
}

/* ─── 3. Event: Ordre envoyé / résultat ─── */

export interface OrderEvent {
  type: "order.sent" | "order.filled" | "order.rejected" | "order.canceled";
  strategyId: string;
  provider: Provider | "paper";
  orderId: string;
  symbol: string;
  side: OrderSide;
  orderType: OrderType;
  requestedPrice: number;
  requestedQty: number;
  fillPrice?: number;
  fillQty?: number;
  status: OrderStatus;
  latencyMs: number;
  slippage: number;
  error?: string;
  errorClass?: string;
  retries: number;
  timestamp: number;
}

/* ─── 4. Event: Position ouverte / mise à jour ─── */

export interface PositionEvent {
  type: "position.opened" | "position.updated" | "position.closed";
  strategyId: string;
  provider: Provider | "paper";
  symbol: string;
  side: "LONG" | "SHORT";
  size: number;
  entryPrice: number;
  markPrice: number;
  unrealizedPnl: number;
  leverage: number;
  margin: number;
  liquidationPrice: number;
  stopLoss?: number;
  takeProfit?: number;
  trailingStop?: number;
  status: "open" | "closed" | "partial";
  timestamp: number;
}

/* ─── 5. Event: Notification ─── */

export interface NotificationEvent {
  type: "notification.raised";
  severity: "critical" | "warning" | "info";
  category: "risk" | "execution" | "system" | "performance";
  title: string;
  message: string;
  source: string;
  timestamp: number;
}

/* ─── 6. Event: Log technique ─── */

export type LogLevel = "INFO" | "SIGNAL" | "ORDER" | "RISK" | "ERROR";
export type LogCategory =
  | "order_sent" | "order_filled" | "order_rejected" | "order_canceled"
  | "api_error" | "api_latency" | "risk_check" | "risk_violation"
  | "signal_generated" | "provider_disconnect" | "system_event";

export interface LogEvent {
  type: "log.entry";
  level: LogLevel;
  category: LogCategory;
  source: string;
  message: string;
  strategyId?: string;
  orderId?: string;
  provider?: Provider;
  latencyMs?: number;
  retryCount?: number;
  errorCode?: string;
  timestamp: number;
}

/* ─── Trace de pipeline (unité d'audit) ─── */

export type TraceStepType =
  | "signal"
  | "selector"
  | "risk"
  | "order"
  | "position"
  | "notification"
  | "log"
  | "auto-pause";

export interface TraceStep {
  step: TraceStepType;
  status: "ok" | "blocked" | "skipped" | "error" | "pending";
  detail: string;
  latencyMs?: number;
  event?: any; // l'événement métier sérialisé
  timestamp: number;
}

export interface ExecutionTrace {
  userId: string;
  strategyId: string;
  strategyName?: string;
  provider: Provider | "paper";
  pair: string;
  mode: ExecutionMode;
  outcome: "executed" | "blocked" | "no-signal" | "error";
  direction: SignalDirection;
  totalLatencyMs: number;
  steps: TraceStep[];
  createdAt: number;
}

/* ─── Construction helpers ─── */

export function now(): number {
  return Date.now();
}

/** Construit une étape de trace. */
export function step(
  step: TraceStepType,
  status: TraceStep["status"],
  detail: string,
  latencyMs?: number,
  event?: any,
): TraceStep {
  return { step, status, detail, latencyMs, event, timestamp: now() };
}

/** Résumé lisible d'une trace (pour le module Logs). */
export function summarizeTrace(trace: ExecutionTrace): string {
  const steps = trace.steps.map((s) => `${s.step}:${s.status}`).join(" → ");
  return `[${trace.outcome}] ${trace.pair} ${trace.direction ?? ""} · ${trace.totalLatencyMs}ms · ${steps}`;
}
