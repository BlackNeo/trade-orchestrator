import { describe, it, expect, beforeEach, vi } from "vitest";

/* ============================================================
   Tests unitaires — Demo Engine (pipeline & orchestration)
   Les frontières externes (fetch klines exchanges, risk gate)
   sont mockées : on teste l'orchestration du pipeline —
   garde-fous, trace, ordre, position, notification, cycle.
   Le risk gate lui-même est couvert par risk.test.ts.
   ============================================================ */

// Références partagées pour les factories de mock (compatibles vitest & bun test).
// `vi.hoisted` garantit l'initialisation AVANT le hoisting des `vi.mock`
// (sinon « Cannot access 'mocks' before initialization »).
const mocks = vi.hoisted(() => ({
  binanceFetchKlines: vi.fn(),
  okxFetchKlines: vi.fn(),
  riskGate: vi.fn(),
}));

vi.mock("../exchange/binance", () => ({
  fetchKlines: mocks.binanceFetchKlines,
}));
vi.mock("../exchange/okx", () => ({
  fetchKlines: mocks.okxFetchKlines,
}));
// Seuls les exports utilisés par le moteur sont fournis — le risk gate est
// déjà couvert par risk.test.ts.
vi.mock("../strategy/risk", () => ({
  evaluateFullRiskGate: mocks.riskGate,
  DEFAULT_EXTENDED_RISK_CONFIG: {},
}));

import { runDemoPipeline, runDemoCycle, closeDemoPosition } from "./engine";
import type { Kline } from "../strategy/schema";

const BAR_MS = 900_000; // 15m

// --- Fixtures ---

function makeTrendingKlines(n = 200, stepPct = 0.004): Kline[] {
  const bars: Kline[] = [];
  let price = 30000;
  for (let i = 0; i < n; i++) {
    const open = price;
    const close = price * (1 + stepPct);
    bars.push({
      openTime: 1_700_000_000_000 + i * BAR_MS,
      open,
      high: Math.max(open, close) * 1.005,
      low: Math.min(open, close) * 0.995,
      close,
      volume: 1000,
    });
    price = close;
  }
  return bars;
}

function makeFlatKlines(n = 200): Kline[] {
  return Array.from({ length: n }, (_, i) => ({
    openTime: 1_700_000_000_000 + i * BAR_MS,
    open: 30000,
    high: 30060,
    low: 29940,
    close: 30000,
    volume: 1000,
  }));
}

function pipelineArgs(overrides: Record<string, unknown> = {}) {
  return {
    userId: "user-1",
    strategyId: "strat-1",
    strategyName: "Swift Test",
    strategyType: "swift-custom",
    provider: "binance",
    pair: "BTC/USDT",
    timeframe: "15m",
    params: [
      { key: "variant", value: "mid" },
      { key: "volume_mult", value: "0" }, // filtre volume désactivé (déterministe)
      { key: "adx_min", value: "0" }, // filtre tendance désactivé (déterministe)
    ],
    capital: 10000,
    leverage: 3,
    ...overrides,
  };
}

function defaultAccount() {
  return {
    _id: "acc-1",
    isActive: true,
    autoStopTriggered: false,
    autoStopReason: null,
    currentCapital: 10000,
    drawdownPct: -2.4,
    dailyPnl: 0,
    peakCapital: 10000,
  };
}

interface MockCtx {
  runQuery: ReturnType<typeof vi.fn>;
  runMutation: ReturnType<typeof vi.fn>;
  runAction: ReturnType<typeof vi.fn>;
}

function makeCtx(
  opts: {
    account?: any;
    positions?: any[];
    mutations?: Record<string, (args: any) => any>;
  } = {},
): MockCtx {
  const account = opts.account === undefined ? defaultAccount() : opts.account;
  const runQuery = vi.fn(async (name: string) => {
    if (name === "demo/accounts:getDemoAccount") return account;
    if (name === "demo/accounts:getDemoPositions") return opts.positions ?? [];
    return undefined;
  });
  const runMutation = vi.fn(async (name: string, args: any) => {
    const fn = opts.mutations?.[name];
    if (fn) return fn(args);
    if (name === "demo/accounts:insertDemoPosition") return { positionId: "pos-1" };
    return {};
  });
  return { runQuery, runMutation, runAction: vi.fn() };
}

type AnyHandler = (ctx: any, args: any) => Promise<any>;
// Le wrapper Convex expose le handler brut sous `_handler`.
const handlerOf = (fn: unknown): AnyHandler => {
  const f = fn as any;
  return f._handler ?? f.handler;
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.riskGate.mockReturnValue({ allowed: true, checks: [], allViolations: [] });
});

// --- Garde-fous d'entrée ---

describe("runDemoPipeline — garde-fous", () => {
  it("refuse quand aucun compte démo actif", async () => {
    const ctx = makeCtx({ account: null });
    const res = await handlerOf(runDemoPipeline)(ctx, pipelineArgs());
    expect(res.success).toBe(false);
    expect(res.error).toContain("Aucun compte démo actif");
    expect(mocks.binanceFetchKlines).not.toHaveBeenCalled();
  });

  it("bloque quand le kill switch démo est actif", async () => {
    const ctx = makeCtx({
      account: {
        ...defaultAccount(),
        autoStopTriggered: true,
        autoStopReason: "drawdown -12 %",
        currentCapital: 8800,
        drawdownPct: -12,
      },
    });
    const res = await handlerOf(runDemoPipeline)(ctx, pipelineArgs());
    expect(res.success).toBe(false);
    expect(res.error).toContain("Kill switch démo actif");
    expect(res.error).toContain("drawdown");
    expect(mocks.binanceFetchKlines).not.toHaveBeenCalled();
  });

  it("freeze : ne prend pas de position au-delà de 5 positions simultanées", async () => {
    const ctx = makeCtx({
      positions: Array.from({ length: 5 }, (_, i) => ({
        _id: `p${i}`,
        symbol: "BTC/USDT",
        side: "LONG",
        margin: 100,
        leverage: 3,
      })),
    });
    const res = await handlerOf(runDemoPipeline)(ctx, pipelineArgs());
    expect(res.success).toBe(true);
    expect(res.executed).toBe(false);
    expect(res.reason).toBe("freeze-max-positions");
    expect(mocks.binanceFetchKlines).not.toHaveBeenCalled();
  });
});

// --- Data & signal ---

describe("runDemoPipeline — données et signal", () => {
  it("échoue proprement si les klines sont indisponibles (fallback OKX inclus)", async () => {
    mocks.binanceFetchKlines.mockRejectedValue(new Error("geo-blocked"));
    mocks.okxFetchKlines.mockRejectedValue(new Error("okx-down"));
    const ctx = makeCtx();
    const res = await handlerOf(runDemoPipeline)(ctx, pipelineArgs());
    expect(res.success).toBe(false);
    expect(res.error).toBeTruthy();
    expect(res.steps.some((s: any) => s.step === "signal" && s.status === "error")).toBe(true);
  });

  it("bascule sur OKX quand Binance est injoignable", async () => {
    mocks.binanceFetchKlines.mockRejectedValue(new Error("geo-blocked"));
    mocks.okxFetchKlines.mockResolvedValue(makeTrendingKlines());
    const ctx = makeCtx();
    const res = await handlerOf(runDemoPipeline)(ctx, pipelineArgs());
    expect(mocks.okxFetchKlines).toHaveBeenCalled();
    expect(res.success).toBe(true);
    expect(res.signal.direction).toBe("LONG");
  });

  it("retourne no-signal sur marché plat (signal → skipped)", async () => {
    mocks.binanceFetchKlines.mockResolvedValue(makeFlatKlines());
    const ctx = makeCtx();
    const res = await handlerOf(runDemoPipeline)(ctx, pipelineArgs());
    expect(res.success).toBe(true);
    expect(res.executed).toBe(false);
    expect(res.reason).toBe("no-signal");
    expect(mocks.binanceFetchKlines).toHaveBeenCalledWith("BTCUSDT", "15m", 200);
    expect(res.steps.some((s: any) => s.step === "signal" && s.status === "skipped")).toBe(true);
  });
});

// --- Exécution ---

describe("runDemoPipeline — exécution", () => {
  it("exécute un signal LONG de bout en bout (ordre + position + trace)", async () => {
    mocks.binanceFetchKlines.mockResolvedValue(makeTrendingKlines());
    const ctx = makeCtx();
    const res = await handlerOf(runDemoPipeline)(ctx, pipelineArgs());

    expect(res.success).toBe(true);
    expect(res.executed).toBe(true);
    expect(res.signal.direction).toBe("LONG");
    expect(res.fillPrice).toBeGreaterThan(0);
    expect(res.fillQty).toBeGreaterThan(0);
    expect(res.fees).toBeGreaterThanOrEqual(0);
    expect(res.positionId).toBe("pos-1");

    // ordre inséré
    const insertOrder = ctx.runMutation.mock.calls.find(([n]) => n === "demo/accounts:insertDemoOrder");
    expect(insertOrder).toBeDefined();
    expect(insertOrder![1].status).toBe("FILLED");
    expect(insertOrder![1].side).toBe("BUY");
    expect(insertOrder![1].symbol).toBe("BTC/USDT");
    expect(insertOrder![1].linkedStrategyId).toBe("strat-1");

    // position ouverte avec SL/TP issus de l'exit engine
    const insertPos = ctx.runMutation.mock.calls.find(([n]) => n === "demo/accounts:insertDemoPosition");
    expect(insertPos).toBeDefined();
    const posArgs = insertPos![1];
    expect(posArgs.side).toBe("LONG");
    expect(posArgs.status).toBe("open");
    expect(posArgs.stopLoss).toBeGreaterThan(0);
    expect(posArgs.takeProfit).toBeGreaterThan(posArgs.entryPrice);
    expect(posArgs.leverage).toBe(3);

    // trace d'exécution + notification + guardrails
    const traceCall = ctx.runMutation.mock.calls.find(([n]) => n === "exchange/data:insertExecutionTrace");
    expect(traceCall).toBeDefined();
    expect(traceCall![1].outcome).toBe("executed");
    expect(traceCall![1].direction).toBe("LONG");
    expect(traceCall![1].mode).toBe("demo");
    expect(traceCall![1].steps.some((s: any) => s.step === "position" && s.status === "ok")).toBe(true);
    expect(ctx.runMutation.mock.calls.some(([n]) => n === "exchange/data:insertNotification")).toBe(true);
    expect(ctx.runMutation.mock.calls.some(([n]) => n === "demo/accounts:checkDemoGuardrails")).toBe(true);
  });

  it("bloque l'ordre quand le risk gate rejette (aucun ordre inséré)", async () => {
    mocks.binanceFetchKlines.mockResolvedValue(makeTrendingKlines());
    mocks.riskGate.mockReturnValue({
      allowed: false,
      checks: [],
      allViolations: [{ ruleName: "leverage-max" }],
    });
    const ctx = makeCtx();
    const res = await handlerOf(runDemoPipeline)(ctx, pipelineArgs());
    expect(res.success).toBe(false);
    expect(res.blocked).toBe(true);
    expect(res.executed).toBe(false);
    expect(res.reason).toContain("leverage-max");
    expect(ctx.runMutation.mock.calls.some(([n]) => n === "demo/accounts:insertDemoOrder")).toBe(false);
    expect(res.steps.some((s: any) => s.step === "risk" && s.status === "blocked")).toBe(true);
  });
});

// --- Close position ---

describe("closeDemoPosition", () => {
  it("clôture une position et met à jour le compte", async () => {
    const ctx = makeCtx({
      positions: [
        { _id: "p1", symbol: "BTC/USDT", side: "LONG", unrealizedPnl: 25.5, fees: 1.2 },
      ],
    });
    const res = await handlerOf(closeDemoPosition)(ctx, { userId: "user-1", positionId: "p1" });
    expect(res.realizedPnl).toBe(25.5);
    expect(res.fees).toBe(1.2);

    const closeCall = ctx.runMutation.mock.calls.find(([n]) => n === "demo/accounts:closeDemoPosition");
    expect(closeCall).toBeDefined();
    expect(closeCall![1].positionId).toBe("p1");
    expect(closeCall![1].realizedPnl).toBe(25.5);

    const updateCall = ctx.runMutation.mock.calls.find(([n]) => n === "demo/accounts:updateDemoAccount");
    expect(updateCall).toBeDefined();
    expect(updateCall![1].isWin).toBe(true);
    expect(updateCall![1].realizedPnl).toBe(25.5);

    expect(ctx.runMutation.mock.calls.some(([n]) => n === "exchange/data:insertNotification")).toBe(true);
  });

  it("lève une erreur si la position est introuvable", async () => {
    const ctx = makeCtx({ positions: [] });
    await expect(
      handlerOf(closeDemoPosition)(ctx, { userId: "user-1", positionId: "inconnu" }),
    ).rejects.toThrow("introuvable");
  });
});

// --- Cycle batch ---

describe("runDemoCycle", () => {
  it("exécute uniquement les stratégies actives et agrège les résultats", async () => {
    const ctx = makeCtx();
    ctx.runQuery.mockImplementation(async (name: string) => {
      if (name === "exchange/data:getUserStrategies") {
        return [
          { _id: "s1", name: "A", status: "running", type: "swift-custom", provider: "binance", pair: "BTC/USDT", timeframe: "15m", params: [], capital: 10000, leverage: 3 },
          { _id: "s2", name: "B", status: "paused", type: "momentum", provider: "binance", pair: "ETH/USDT", timeframe: "15m", params: [], capital: 10000, leverage: 3 },
        ];
      }
      return undefined;
    });
    ctx.runAction.mockResolvedValue({ executed: true, steps: [] });

    const res = await handlerOf(runDemoCycle)(ctx, { userId: "user-1" });
    expect(res.total).toBe(1);
    expect(res.results).toHaveLength(1);
    expect(res.results[0].strategyId).toBe("s1");
    expect(res.results[0].executed).toBe(true);
    expect(ctx.runAction).toHaveBeenCalledTimes(1);
    expect(ctx.runAction.mock.calls[0][1].strategyType).toBe("swift-custom");
  });

  it("capture les erreurs d'exécution par stratégie sans interrompre le cycle", async () => {
    const ctx = makeCtx();
    ctx.runQuery.mockImplementation(async (name: string) => {
      if (name === "exchange/data:getUserStrategies") {
        return [
          { _id: "s1", name: "A", status: "paper", type: "momentum", provider: "binance", pair: "BTC/USDT", timeframe: "15m", params: [], capital: 10000, leverage: 3 },
          { _id: "s2", name: "C", status: "running", type: "breakout", provider: "binance", pair: "ETH/USDT", timeframe: "1h", params: [], capital: 10000, leverage: 3 },
        ];
      }
      return undefined;
    });
    ctx.runAction.mockRejectedValue(new Error("action failed"));

    const res = await handlerOf(runDemoCycle)(ctx, { userId: "user-1" });
    expect(res.total).toBe(2);
    expect(res.results).toHaveLength(2);
    expect(res.results[0].error).toBe("action failed");
    expect(res.results[1].error).toBe("action failed");
  });
});
