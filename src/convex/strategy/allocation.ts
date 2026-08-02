/* ============================================================
   STRATOS — Allocation Engine
   Calculs d'allocation du capital entre stratégies, assets
   et providers. Métriques de concentration et d'exposition.
   ============================================================ */

export interface StrategyAllocation {
  strategyId: string;
  name: string;
  type: string;
  provider: string;
  pair: string;
  capital: number;
  margin: number;
  pnl: number;
  leverage: number;
  status: string;
  allocationPct: number;
  unrealizedPnlPct: number;
}

export interface AssetAllocation {
  asset: string;
  notional: number;
  pnl: number;
  margin: number;
  count: number;
  allocationPct: number;
  isLong: boolean;
}

export interface ProviderAllocation {
  provider: string;
  margin: number;
  notional: number;
  pnl: number;
  positionCount: number;
  allocationPct: number;
}

export interface ConcentrationMetrics {
  maxStrategyPct: number;
  maxAssetPct: number;
  maxProviderPct: number;
  hhi: number;          // Herfindahl-Hirschman Index (0-1)
  isConcentrated: boolean;
  warningLevel: "safe" | "caution" | "concentrated" | "danger";
}

export interface AllocationSnapshot {
  equity: number;
  totalMargin: number;
  totalNotional: number;
  availableCapital: number;
  reservedCapital: number;
  netExposure: number;
  grossExposure: number;
  longExposure: number;
  shortExposure: number;
  strategies: StrategyAllocation[];
  assets: AssetAllocation[];
  providers: ProviderAllocation[];
  concentration: ConcentrationMetrics;
  balanceCount: number;
  positionCount: number;
  strategyCount: number;
}

/** Compute allocation from raw DB data. */
export function computeAllocation(params: {
  strategies: Array<{
    _id: string;
    name: string;
    type: string;
    provider: string;
    pair: string;
    capital: number;
    leverage: number;
    status: string;
  }>;
  balances: Array<{
    asset: string;
    total: number;
    usdValue: number;
  }>;
  positions: Array<{
    symbol: string;
    provider: string;
    side: "LONG" | "SHORT";
    size: number;
    entryPrice: number;
    markPrice: number;
    unrealizedPnl: number;
    leverage: number;
    margin: number;
  }>;
}): AllocationSnapshot {
  const totalStableBalance = params.balances
    .filter((b) => /USDT|USD|USDC|BUSD/.test(b.asset))
    .reduce((a, b) => a + b.total, 0);
  const totalPositionPnl = params.positions.reduce((a, p) => a + p.unrealizedPnl, 0);
  const totalMargin = params.positions.reduce((a, p) => a + p.margin, 0);
  const totalNotional = params.positions.reduce((a, p) => a + p.margin * p.leverage, 0);
  const equity = totalStableBalance + totalPositionPnl;

  // --- Allocation par stratégie ---
  const stratAlloc: StrategyAllocation[] = params.strategies.map((s) => {
    const rootAsset = s.pair.split("/")[0].toUpperCase();
    const stratPositions = params.positions.filter((p) =>
      p.symbol.toUpperCase().includes(rootAsset),
    );
    const stratMargin = stratPositions.reduce((a, p) => a + p.margin, 0);
    const stratPnl = stratPositions.reduce((a, p) => a + p.unrealizedPnl, 0);
    return {
      strategyId: s._id,
      name: s.name,
      type: s.type,
      provider: s.provider,
      pair: s.pair,
      capital: s.capital,
      margin: stratMargin,
      pnl: stratPnl,
      leverage: s.leverage,
      status: s.status,
      allocationPct: equity > 0 ? (stratMargin / equity) * 100 : 0,
      unrealizedPnlPct: s.capital > 0 ? (stratPnl / s.capital) * 100 : 0,
    };
  });

  // --- Allocation par asset ---
  const assetMap: Record<string, { notional: number; pnl: number; margin: number; count: number; longMargin: number; shortMargin: number }> = {};
  for (const p of params.positions) {
    const asset = p.symbol.split("/")[0];
    if (!assetMap[asset]) {
      assetMap[asset] = { notional: 0, pnl: 0, margin: 0, count: 0, longMargin: 0, shortMargin: 0 };
    }
    assetMap[asset].notional += p.margin * p.leverage;
    assetMap[asset].pnl += p.unrealizedPnl;
    assetMap[asset].margin += p.margin;
    assetMap[asset].count += 1;
    if (p.side === "LONG") assetMap[asset].longMargin += p.margin;
    else assetMap[asset].shortMargin += p.margin;
  }
  const assetAlloc: AssetAllocation[] = Object.entries(assetMap).map(([asset, data]) => ({
    asset,
    notional: data.notional,
    pnl: data.pnl,
    margin: data.margin,
    count: data.count,
    allocationPct: totalNotional > 0 ? (data.notional / totalNotional) * 100 : 0,
    isLong: data.longMargin > data.shortMargin,
  }));

  // --- Allocation par provider ---
  const provMap: Record<string, { margin: number; notional: number; pnl: number; count: number }> = {};
  for (const p of params.positions) {
    if (!provMap[p.provider]) provMap[p.provider] = { margin: 0, notional: 0, pnl: 0, count: 0 };
    provMap[p.provider].margin += p.margin;
    provMap[p.provider].notional += p.margin * p.leverage;
    provMap[p.provider].pnl += p.unrealizedPnl;
    provMap[p.provider].count += 1;
  }
  const providerAlloc: ProviderAllocation[] = Object.entries(provMap).map(([provider, data]) => ({
    provider,
    margin: data.margin,
    notional: data.notional,
    pnl: data.pnl,
    positionCount: data.count,
    allocationPct: totalNotional > 0 ? (data.notional / totalNotional) * 100 : 0,
  }));

  // --- Concentration ---
  const maxStratPct = stratAlloc.length > 0 ? Math.max(...stratAlloc.map((s) => s.allocationPct)) : 0;
  const maxAssetPct = assetAlloc.length > 0 ? Math.max(...assetAlloc.map((a) => a.allocationPct)) : 0;
  const maxProvPct = providerAlloc.length > 0 ? Math.max(...providerAlloc.map((p) => p.allocationPct)) : 0;
  const hhi = stratAlloc.reduce((a, s) => a + Math.pow(s.allocationPct / 100, 2), 0);

  let warningLevel: ConcentrationMetrics["warningLevel"] = "safe";
  if (hhi > 0.4 || maxStratPct > 60 || maxAssetPct > 70) warningLevel = "danger";
  else if (hhi > 0.25 || maxStratPct > 40 || maxAssetPct > 50) warningLevel = "concentrated";
  else if (hhi > 0.15 || maxStratPct > 30 || maxAssetPct > 40) warningLevel = "caution";

  // --- Exposition nette / brute ---
  const longExposure = params.positions
    .filter((p) => p.side === "LONG")
    .reduce((a, p) => a + p.margin * p.leverage, 0);
  const shortExposure = params.positions
    .filter((p) => p.side === "SHORT")
    .reduce((a, p) => a + p.margin * p.leverage, 0);

  return {
    equity,
    totalMargin,
    totalNotional,
    availableCapital: Math.max(0, totalStableBalance - totalMargin),
    reservedCapital: totalMargin,
    netExposure: longExposure - shortExposure,
    grossExposure: longExposure + shortExposure,
    longExposure,
    shortExposure,
    strategies: stratAlloc,
    assets: assetAlloc,
    providers: providerAlloc,
    concentration: {
      maxStrategyPct: maxStratPct,
      maxAssetPct: maxAssetPct,
      maxProviderPct: maxProvPct,
      hhi,
      isConcentrated: warningLevel !== "safe" && warningLevel !== "caution",
      warningLevel,
    },
    balanceCount: params.balances.length,
    positionCount: params.positions.length,
    strategyCount: params.strategies.length,
  };
}
