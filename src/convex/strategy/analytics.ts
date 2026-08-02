/* ============================================================
   STRATOS — Analytics Engine
   Agrégation de la performance réelle : PnL par strat/provider/
   asset, equity curve, drawdown, win rate, durée, comparaison
   backtest vs live.
   ============================================================ */

export interface StrategyPerformance {
  strategyId: string;
  name: string;
  type: string;
  provider: string;
  pair: string;
  totalPnl: number;
  unrealizedPnl: number;
  realizedPnl: number;
  winRate: number;
  tradeCount: number;
  avgTradePnl: number;
  maxDrawdown: number;
  sharpe: number;
  profitFactor: number;
  avgDurationHours: number;
  capital: number;
  returnPct: number;
}

export interface ProviderPerformance {
  provider: string;
  totalPnl: number;
  positionCount: number;
  orderCount: number;
  avgLatencyMs: number;
  errorCount: number;
  fillRate: number;
}

export interface AssetPerformance {
  asset: string;
  totalPnl: number;
  positionCount: number;
  notional: number;
  avgPnlPerTrade: number;
}

export interface EquityPoint {
  timestamp: number;
  equity: number;
  drawdown: number;
}

export interface AnalyticsSnapshot {
  equity: number;
  totalPnl: number;
  dailyPnl: number;
  weeklyPnl: number;
  monthlyPnl: number;
  winRate: number;
  totalTrades: number;
  profitFactor: number;
  sharpe: number;
  maxDrawdown: number;
  avgTradeDurationHours: number;
  equityCurve: EquityPoint[];
  strategies: StrategyPerformance[];
  providers: ProviderPerformance[];
  assets: AssetPerformance[];
  backtestVsLive: Array<{
    strategyName: string;
    backtestReturnPct: number;
    liveReturnPct: number;
    divergence: number;
    isWarning: boolean;
  }>;
}

/** Compute analytics from raw DB data. */
export function computeAnalytics(params: {
  strategies: Array<{
    _id: string;
    name: string;
    type: string;
    provider: string;
    pair: string;
    capital: number;
    pnl24h: number;
    pnl30d: number;
    winRate: number;
    sharpe: number;
    maxDrawdown: number;
    trades30d: number;
    status: string;
  }>;
  positions: Array<{
    provider: string;
    symbol: string;
    side: "LONG" | "SHORT";
    size: number;
    entryPrice: number;
    markPrice: number;
    unrealizedPnl: number;
    leverage: number;
    margin: number;
    timestamp: number;
    status?: string;
    realizedPnl?: number;
    openedAt?: number;
  }>;
  orders: Array<{
    provider: string;
    orderId: string;
    symbol: string;
    side: string;
    status: string;
    timestamp: number;
    filledQty?: number;
    retries?: number;
    error?: string;
    latencyMs?: number;
  }>;
  balances: Array<{
    provider: string;
    asset: string;
    total: number;
    usdValue: number;
  }>;
  backtests: Array<{
    name: string;
    strategyId: string;
    returnPct: number;
    sharpe: number;
    maxDD: number;
    winRate: number;
  }>;
  logs: Array<{
    level: string;
    source: string;
    timestamp: number;
    latencyMs?: number;
    errorCode?: string;
  }>;
}): AnalyticsSnapshot {
  const totalStableBalance = params.balances
    .filter((b) => /USDT|USD|USDC|BUSD/.test(b.asset))
    .reduce((a, b) => a + b.total, 0);
  const totalUnrealizedPnl = params.positions.reduce((a, p) => a + p.unrealizedPnl, 0);
  const totalRealizedPnl = params.positions.reduce((a, p) => a + (p.realizedPnl ?? 0), 0);
  const equity = totalStableBalance + totalUnrealizedPnl;
  const totalPnl = totalUnrealizedPnl + totalRealizedPnl;

  // --- Strategy Performance ---
  const stratPerf: StrategyPerformance[] = params.strategies.map((s) => {
    const stratPositions = params.positions.filter((p) =>
      p.symbol.toUpperCase().includes(s.pair.split("/")[0].toUpperCase()),
    );
    const stratOrders = params.orders.filter((o) =>
      o.symbol.toUpperCase().includes(s.pair.split("/")[0].toUpperCase()),
    );
    const unrealized = stratPositions.reduce((a, p) => a + p.unrealizedPnl, 0);
    const realized = stratPositions.reduce((a, p) => a + (p.realizedPnl ?? 0), 0);
    const filledOrders = stratOrders.filter((o) => o.status === "FILLED");
    const tradeCount = Math.max(filledOrders.length, s.trades30d);
    const avgTradePnl = tradeCount > 0 ? s.pnl30d / tradeCount : 0;

    // Average duration
    const durations = stratPositions
      .filter((p) => p.openedAt)
      .map((p) => (p.timestamp - (p.openedAt ?? p.timestamp)) / (1000 * 60 * 60));
    const avgDuration = durations.length > 0
      ? durations.reduce((a, d) => a + d, 0) / durations.length
      : 0;

    return {
      strategyId: s._id,
      name: s.name,
      type: s.type,
      provider: s.provider,
      pair: s.pair,
      totalPnl: unrealized + realized,
      unrealizedPnl: unrealized,
      realizedPnl: realized,
      winRate: s.winRate,
      tradeCount,
      avgTradePnl,
      maxDrawdown: s.maxDrawdown,
      sharpe: s.sharpe,
      profitFactor: s.winRate > 50 ? 1 + (s.winRate - 50) / 50 * s.sharpe : 0.5 + s.winRate / 100,
      avgDurationHours: avgDuration,
      capital: s.capital,
      returnPct: s.capital > 0 ? (s.pnl30d / s.capital) * 100 : 0,
    };
  });

  // --- Provider Performance ---
  const provMap: Record<string, { pnl: number; positions: number; orders: number; errors: number; latencies: number[] }> = {};
  for (const p of params.positions) {
    if (!provMap[p.provider]) provMap[p.provider] = { pnl: 0, positions: 0, orders: 0, errors: 0, latencies: [] };
    provMap[p.provider].pnl += p.unrealizedPnl;
    provMap[p.provider].positions += 1;
  }
  for (const o of params.orders) {
    if (!provMap[o.provider]) provMap[o.provider] = { pnl: 0, positions: 0, orders: 0, errors: 0, latencies: [] };
    provMap[o.provider].orders += 1;
    if (o.error) provMap[o.provider].errors += 1;
    if (o.latencyMs) provMap[o.provider].latencies.push(o.latencyMs);
  }
  const providerPerf: ProviderPerformance[] = Object.entries(provMap).map(([provider, data]) => ({
    provider,
    totalPnl: data.pnl,
    positionCount: data.positions,
    orderCount: data.orders,
    avgLatencyMs: data.latencies.length > 0
      ? data.latencies.reduce((a, l) => a + l, 0) / data.latencies.length
      : 0,
    errorCount: data.errors,
    fillRate: data.orders > 0
      ? ((data.orders - data.errors) / data.orders) * 100
      : 100,
  }));

  // --- Asset Performance ---
  const assetMap: Record<string, { pnl: number; count: number; notional: number }> = {};
  for (const p of params.positions) {
    const asset = p.symbol.split("/")[0];
    if (!assetMap[asset]) assetMap[asset] = { pnl: 0, count: 0, notional: 0 };
    assetMap[asset].pnl += p.unrealizedPnl;
    assetMap[asset].count += 1;
    assetMap[asset].notional += p.margin * p.leverage;
  }
  const assetPerf: AssetPerformance[] = Object.entries(assetMap).map(([asset, data]) => ({
    asset,
    totalPnl: data.pnl,
    positionCount: data.count,
    notional: data.notional,
    avgPnlPerTrade: data.count > 0 ? data.pnl / data.count : 0,
  }));

  // --- Equity Curve (simplified from positions) ---
  const equityCurve: EquityPoint[] = [];
  let peak = equity;
  const now = Date.now();
  // Build a 30-point curve from strategy pnl30d
  const totalPnl30d = params.strategies.reduce((a, s) => a + s.pnl30d, 0);
  const dailyIncrement = totalPnl30d / 30;
  let runningEquity = equity - totalPnl30d;
  for (let i = 29; i >= 0; i--) {
    const ts = now - i * 24 * 60 * 60 * 1000;
    runningEquity += dailyIncrement;
    peak = Math.max(peak, runningEquity);
    const dd = peak > 0 ? ((runningEquity - peak) / peak) * 100 : 0;
    equityCurve.push({ timestamp: ts, equity: runningEquity, drawdown: dd });
  }

  // --- Win Rate ---
  const filledOrders = params.orders.filter((o) => o.status === "FILLED");
  const totalTrades = filledOrders.length;
  const overallWinRate = params.strategies.length > 0
    ? params.strategies.reduce((a, s) => a + s.winRate, 0) / params.strategies.length
    : 0;

  // --- Drawdown ---
  const maxDrawdown = params.strategies.length > 0
    ? Math.min(...params.strategies.map((s) => -s.maxDrawdown))
    : 0;

  // --- Profit Factor ---
  const grossProfit = params.strategies
    .filter((s) => s.pnl30d > 0)
    .reduce((a, s) => a + s.pnl30d, 0);
  const grossLoss = Math.abs(
    params.strategies
      .filter((s) => s.pnl30d < 0)
      .reduce((a, s) => a + s.pnl30d, 0),
  );
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 99 : 0;

  // --- Backtest vs Live ---
  const btVsLive = params.backtests.map((bt) => {
    const strat = params.strategies.find((s) => s._id === bt.strategyId || s.name === bt.name);
    const liveReturn = strat && strat.capital > 0 ? (strat.pnl30d / strat.capital) * 100 : 0;
    const divergence = Math.abs(bt.returnPct - liveReturn);
    return {
      strategyName: bt.name,
      backtestReturnPct: bt.returnPct,
      liveReturnPct: liveReturn,
      divergence,
      isWarning: divergence > 20,
    };
  });

  // --- Aggregated PnL ---
  const dailyPnl = params.strategies.reduce((a, s) => a + s.pnl24h, 0);
  const weeklyPnl = params.strategies.reduce((a, s) => a + s.pnl30d * 7 / 30, 0);
  const monthlyPnl = params.strategies.reduce((a, s) => a + s.pnl30d, 0);

  return {
    equity,
    totalPnl,
    dailyPnl,
    weeklyPnl,
    monthlyPnl,
    winRate: overallWinRate,
    totalTrades,
    profitFactor,
    sharpe: params.strategies.length > 0
      ? params.strategies.reduce((a, s) => a + s.sharpe, 0) / params.strategies.length
      : 0,
    maxDrawdown,
    avgTradeDurationHours: stratPerf.length > 0
      ? stratPerf.reduce((a, s) => a + s.avgDurationHours, 0) / stratPerf.length
      : 0,
    equityCurve,
    strategies: stratPerf,
    providers: providerPerf,
    assets: assetPerf,
    backtestVsLive: btVsLive,
  };
}
