import { Pill } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Stat } from "@/components/terminal/Stat";
import { TermCell, TermHead, TermRow, TermTable } from "@/components/terminal/TermTable";
import { TermWindow } from "@/components/terminal/TermWindow";
import {
  useAccountBalances,
  useAccountOrders,
  useAccountPositions,
  useMarketTickers,
} from "@/hooks/use-exchange";
import { useStrategies, useBacktests } from "@/hooks/use-business";
import { useAuth } from "@/hooks/use-auth";
import {
  BACKTESTS,
  EQUITY_SERIES,
  STRATEGIES,
  STRATEGY_TYPE_LABEL,
  fmtNum,
  fmtPct,
  fmtSigned,
  fmtUsd,
} from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import { AlertTriangle, TrendingDown, TrendingUp } from "lucide-react";
import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export function Analytics() {
  const { isViewer } = useAuth();
  const { strategies: dbStrategies } = useStrategies();
  const { backtests: dbBacktests } = useBacktests();
  const { balances } = useAccountBalances();
  const { positions: livePositions } = useAccountPositions();
  const { orders: liveOrders } = useAccountOrders();
  const { tickers } = useMarketTickers();

  const real = livePositions.length > 0 || balances.length > 0;
  // Les replis démo/seeds ne sont visibles que par l'invité (viewer) :
  // GOD observe le testnet IRC, les autres rôles le live — jamais de fake data.
  const strategies = dbStrategies.length > 0 ? dbStrategies : isViewer ? STRATEGIES : [];
  const backtests = dbBacktests.length > 0 ? dbBacktests : isViewer ? BACKTESTS : [];

  // --- Compute analytics ---
  const analytics = useMemo(() => {
    // Equity curve — seeds réservés à l'invité (viewer)
    const equityCurve = real || isViewer ? EQUITY_SERIES : [];

    // PnL by strategy
    const stratPnl = strategies.map((s: any) => ({
      name: s.name ?? s.name,
      type: s.type,
      pnl30d: s.pnl30d ?? 0,
      pnl24h: s.pnl24h ?? 0,
      winRate: s.winRate ?? 0,
      sharpe: s.sharpe ?? 0,
      maxDrawdown: s.maxDrawdown ?? 0,
      trades30d: s.trades30d ?? 0,
      capital: s.capital ?? 0,
      returnPct: (s.capital ?? 0) > 0 ? ((s.pnl30d ?? 0) / s.capital) * 100 : 0,
    }));

    // PnL by provider
    const provMap: Record<string, { pnl: number; count: number }> = {};
    for (const p of livePositions) {
      if (!provMap[p.provider]) provMap[p.provider] = { pnl: 0, count: 0 };
      provMap[p.provider].pnl += p.unrealizedPnl;
      provMap[p.provider].count += 1;
    }
    const providerPnl = Object.entries(provMap).map(([provider, data]) => ({
      provider,
      pnl: data.pnl,
      positionCount: data.count,
    }));

    // PnL by asset
    const assetMap: Record<string, { pnl: number; count: number; notional: number }> = {};
    for (const p of livePositions) {
      const asset = p.symbol.split("/")[0];
      if (!assetMap[asset]) assetMap[asset] = { pnl: 0, count: 0, notional: 0 };
      assetMap[asset].pnl += p.unrealizedPnl;
      assetMap[asset].count += 1;
      assetMap[asset].notional += p.margin * p.leverage;
    }
    const assetPnl = Object.entries(assetMap).map(([asset, data]) => ({
      asset,
      pnl: data.pnl,
      count: data.count,
      notional: data.notional,
    }));

    // Aggregate metrics
    const totalPnl = strategies.reduce((a: number, s: any) => a + (s.pnl30d ?? 0), 0);
    const avgWinRate = strategies.length > 0
      ? strategies.reduce((a: number, s: any) => a + (s.winRate ?? 0), 0) / strategies.length
      : 0;
    const avgSharpe = strategies.length > 0
      ? strategies.reduce((a: number, s: any) => a + (s.sharpe ?? 0), 0) / strategies.length
      : 0;
    const maxDrawdown = strategies.length > 0
      ? Math.min(...strategies.map((s: any) => -(s.maxDrawdown ?? 0)))
      : 0;
    const totalTrades = strategies.reduce((a: number, s: any) => a + (s.trades30d ?? 0), 0);

    // Profit factor
    const grossProfit = strategies.filter((s: any) => (s.pnl30d ?? 0) > 0).reduce((a: number, s: any) => a + (s.pnl30d ?? 0), 0);
    const grossLoss = Math.abs(strategies.filter((s: any) => (s.pnl30d ?? 0) < 0).reduce((a: number, s: any) => a + (s.pnl30d ?? 0), 0));
    const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 99 : 0;

    // Backtest vs Live divergence
    const btVsLive = backtests.map((bt: any) => {
      const strat = strategies.find((s: any) => s.name === bt.name);
      const liveReturn = strat && strat.capital > 0 ? ((strat.pnl30d ?? 0) / strat.capital) * 100 : 0;
      const divergence = Math.abs((bt.returnPct ?? 0) - liveReturn);
      return {
        name: bt.name,
        backtestReturn: bt.returnPct ?? 0,
        liveReturn,
        divergence,
        isWarning: divergence > 20,
      };
    });

    return {
      equityCurve,
      stratPnl,
      providerPnl,
      assetPnl,
      totalPnl,
      avgWinRate,
      avgSharpe,
      maxDrawdown,
      totalTrades,
      profitFactor,
      btVsLive,
    };
  }, [strategies, livePositions, liveOrders, backtests, real]);

  // Bar chart data
  const stratBarData = useMemo(
    () => analytics.stratPnl.map((s) => ({ name: s.name.split("-")[0], retour: s.returnPct })),
    [analytics.stratPnl],
  );

  return (
    <div className="fade-up space-y-6">
      <div>
        <p className="text-[11px] text-dim">
          performance réelle · {real ? "données live" : isViewer ? "données de démo" : "aucune donnée live — connectez un provider"} · agrégation par stratégie/provider/actif
        </p>
        <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
          Analytics &amp; Performance
        </h1>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Stat label="PnL total (30j)" value={fmtSigned(analytics.totalPnl, 0)} deltaGoodWhenPositive={false} />
        <Stat label="Win rate moyen" value={`${analytics.avgWinRate.toFixed(1)}%`} />
        <Stat label="Sharpe moyen" value={analytics.avgSharpe.toFixed(2)} />
        <Stat label="Max drawdown" value={fmtPct(analytics.maxDrawdown)} deltaGoodWhenPositive={false} />
        <Stat label="Profit factor" value={analytics.profitFactor.toFixed(2)} delta={analytics.profitFactor >= 1.4 ? "ok" : analytics.profitFactor < 1 ? "danger" : undefined} />
        <Stat label="Trades (30j)" value={String(analytics.totalTrades)} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Equity Curve */}
        <TermWindow title="equity://courbe" right={<span className="text-[10px] uppercase tracking-widest text-dim">60 jours</span>}>
          <div className="h-[250px] p-3">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={analytics.equityCurve} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="t" tick={{ fontSize: 10, fill: "var(--term-dim)" }} tickLine={false} axisLine={{ stroke: "var(--border)" }} />
                <YAxis tick={{ fontSize: 10, fill: "var(--term-dim)" }} tickLine={false} axisLine={false} domain={["dataMin - 2000", "dataMax + 2000"]} width={55} tickFormatter={(v: number) => `$${(v / 1000).toFixed(0)}k`} />
                <Tooltip
                  contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 6, fontSize: 11, fontFamily: "inherit" }}
                  formatter={(value: number) => [`$${value.toLocaleString("fr-FR")}`, "Équité"]}
                />
                <Line type="monotone" dataKey="equity" stroke="var(--term-green)" strokeWidth={1.8} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </TermWindow>

        {/* PnL by Strategy Bar Chart */}
        <TermWindow title="pnl://par-stratégie" right={<span className="text-[10px] uppercase tracking-widest text-dim">% du capital</span>}>
          <div className="h-[250px] p-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stratBarData} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "var(--term-dim)" }} tickLine={false} axisLine={{ stroke: "var(--border)" }} />
                <YAxis tick={{ fontSize: 10, fill: "var(--term-dim)" }} tickLine={false} axisLine={false} tickFormatter={(v: number) => `${v}%`} width={40} />
                <Tooltip
                  cursor={{ fill: "var(--term-green-soft)" }}
                  contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 6, fontSize: 11, fontFamily: "inherit" }}
                  formatter={(value: number) => [`${value.toFixed(1)}%`, "Rendement"]}
                />
                <Bar dataKey="retour" fill="var(--term-green)" radius={[2, 2, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </TermWindow>
      </div>

      {/* Strategy Comparison Table */}
      <div className="space-y-3">
        <SectionHeading marker="##" title="Performance par stratégie" right={<span className="text-[10px] uppercase tracking-widest text-dim">{analytics.stratPnl.length} stratégies</span>} />
        <TermTable
          head={
            <>
              <TermHead>Stratégie</TermHead>
              <TermHead>Type</TermHead>
              <TermHead className="text-right">PnL 30j</TermHead>
              <TermHead className="text-right">Rendement</TermHead>
              <TermHead className="text-right">Win rate</TermHead>
              <TermHead className="text-right">Sharpe</TermHead>
              <TermHead className="text-right">Max DD</TermHead>
              <TermHead className="text-right">Trades</TermHead>
            </>
          }
        >
          {analytics.stratPnl.map((s) => (
            <TermRow key={s.name}>
              <TermCell><span className="font-semibold text-ink text-[11px]">{s.name}</span></TermCell>
              <TermCell className="text-dim text-[11px]">{STRATEGY_TYPE_LABEL[s.type as keyof typeof STRATEGY_TYPE_LABEL] ?? s.type}</TermCell>
              <TermCell className={cn("text-right font-semibold text-[11px]", s.pnl30d >= 0 ? "text-ok" : "text-danger")}>{fmtSigned(s.pnl30d, 0)}</TermCell>
              <TermCell className={cn("text-right font-semibold text-[11px]", s.returnPct >= 0 ? "text-ok" : "text-danger")}>{fmtPct(s.returnPct)}</TermCell>
              <TermCell className="text-right text-[11px] text-dim">{s.winRate.toFixed(1)}%</TermCell>
              <TermCell className="text-right text-[11px] tabular-nums">{s.sharpe.toFixed(2)}</TermCell>
              <TermCell className="text-right text-[11px] text-danger">{fmtPct(-s.maxDrawdown)}</TermCell>
              <TermCell className="text-right text-[11px] text-dim">{s.trades30d}</TermCell>
            </TermRow>
          ))}
        </TermTable>
      </div>

      {/* PnL by Provider & Asset */}
      <div className="grid gap-6 lg:grid-cols-2">
        <TermWindow title="pnl://par-provider" accent="amber">
          <div className="divide-y divide-border/60">
            {analytics.providerPnl.length > 0 ? analytics.providerPnl.map((p) => (
              <div key={p.provider} className="flex items-center justify-between px-3.5 py-2.5">
                <span className="text-[12px] font-semibold text-ink uppercase">{p.provider}</span>
                <div className="flex items-center gap-3 text-[11px]">
                  <span className="text-dim">{p.positionCount} pos.</span>
                  <span className={cn("font-semibold tabular-nums", p.pnl >= 0 ? "text-ok" : "text-danger")}>{fmtSigned(p.pnl, 0)}</span>
                </div>
              </div>
            )) : (
              <div className="px-3.5 py-4 text-center text-[11px] text-dim">Aucune donnée provider — synchronisez vos comptes.</div>
            )}
          </div>
        </TermWindow>

        <TermWindow title="pnl://par-actif" accent="amber">
          <div className="divide-y divide-border/60">
            {analytics.assetPnl.length > 0 ? analytics.assetPnl.map((a) => (
              <div key={a.asset} className="flex items-center justify-between px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-[12px] font-semibold text-ink">{a.asset}</span>
                  <span className="text-[10px] text-dim">{a.count} pos.</span>
                </div>
                <div className="flex items-center gap-3 text-[11px]">
                  <span className="text-dim">notional {fmtUsd(a.notional, 0)}</span>
                  <span className={cn("font-semibold tabular-nums", a.pnl >= 0 ? "text-ok" : "text-danger")}>{fmtSigned(a.pnl, 0)}</span>
                </div>
              </div>
            )) : (
              <div className="px-3.5 py-4 text-center text-[11px] text-dim">Aucune donnée actif — synchronisez vos comptes.</div>
            )}
          </div>
        </TermWindow>
      </div>

      {/* Backtest vs Live */}
      <SectionHeading marker="##" title="Comparaison backtest vs live" right={<span className="text-[10px] uppercase tracking-widest text-dim">divergence</span>} />
      <TermTable
        head={
          <>
            <TermHead>Stratégie</TermHead>
            <TermHead className="text-right">Backtest</TermHead>
            <TermHead className="text-right">Live</TermHead>
            <TermHead className="text-right">Divergence</TermHead>
            <TermHead className="text-right">Alerte</TermHead>
          </>
        }
      >
        {analytics.btVsLive.map((b) => (
          <TermRow key={b.name}>
            <TermCell><span className="font-semibold text-ink text-[11px]">{b.name}</span></TermCell>
            <TermCell className={cn("text-right text-[11px] font-semibold", b.backtestReturn >= 0 ? "text-ok" : "text-danger")}>{fmtPct(b.backtestReturn)}</TermCell>
            <TermCell className={cn("text-right text-[11px] font-semibold", b.liveReturn >= 0 ? "text-ok" : "text-danger")}>{fmtPct(b.liveReturn)}</TermCell>
            <TermCell className="text-right text-[11px] tabular-nums">{fmtPct(b.divergence)}</TermCell>
            <TermCell className="text-right">
              {b.isWarning ? (
                <Pill tone="danger" className="text-[9px]">
                  <AlertTriangle className="mr-0.5 inline size-3" />divergence
                </Pill>
              ) : (
                <Pill tone="ok" className="text-[9px]">cohérent</Pill>
              )}
            </TermCell>
          </TermRow>
        ))}
        {analytics.btVsLive.length === 0 && (
          <TermRow className="hover:bg-transparent">
            <TermCell colSpan={5} className="py-6 text-center text-dim">Lancez des backtests pour comparer avec les performances live.</TermCell>
          </TermRow>
        )}
      </TermTable>

      {analytics.btVsLive.some((b) => b.isWarning) && (
        <div className="flex items-center gap-3 rounded-lg border border-warn/40 bg-warn/10 px-4 py-3">
          <AlertTriangle className="size-5 shrink-0 text-warn" />
          <div>
            <p className="text-[12.5px] font-semibold text-warn">Divergence backtest / live détectée</p>
            <p className="text-[11.5px] text-ink">
              Certaines stratégies montrent une divergence &gt; 20% entre le backtest et les résultats live.
              Vérifiez les conditions de marché et les paramètres.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
