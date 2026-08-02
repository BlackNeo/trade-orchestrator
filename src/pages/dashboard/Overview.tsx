import { Pill } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Stat } from "@/components/terminal/Stat";
import { TermCell, TermHead, TermRow, TermTable } from "@/components/terminal/TermTable";
import { TermWindow } from "@/components/terminal/TermWindow";
import { useAccountBalances, useAccountPositions, useExchangeKeys, useMarketTickers, useSyncExchangeData } from "@/hooks/use-exchange";
import {
  EQUITY_SERIES,
  SEED_LOGS,
  STRATEGIES,
  fmtPct,
  fmtSigned,
  fmtUsd,
  lastKpis,
  type Strategy,
} from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import { useMemo } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";

function statusPill(s: Strategy) {
  switch (s.status) {
    case "running":
      return (
        <Pill tone="ok" pulse>
          run
        </Pill>
      );
    case "paused":
      return <Pill tone="warn">pause</Pill>;
    case "stopped":
      return <Pill tone="danger">stop</Pill>;
    default:
      return <Pill tone="muted">paper</Pill>;
  }
}

function ChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { value: number }[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border bg-card px-3 py-2 text-[11px] shadow-sm">
      <p className="text-dim">{label}</p>
      <p className="tabular-nums font-semibold text-ok">
        {fmtUsd(payload[0]?.value ?? 0, 0)}
      </p>
    </div>
  );
}

export function Overview() {
  const kpis = useMemo(() => lastKpis(), []);
  const signals = SEED_LOGS.filter(
    (l) => l.level === "SIGNAL" || l.level === "ORDER",
  ).slice(0, 5);
  const alerts = SEED_LOGS.filter(
    (l) => l.level === "RISK" || l.level === "ERROR",
  ).slice(0, 4);

  const { keys, isLoading: keysLoading } = useExchangeKeys();
  const { balances } = useAccountBalances();
  const { positions } = useAccountPositions();
  const { tickers } = useMarketTickers();
  const { syncMarketData, syncAccountData, isSyncing } = useSyncExchangeData();

  const connectedKeys = keys.filter((k) => k.isActive);
  const hasLiveData = balances.length > 0 || positions.length > 0;

  // Real equity: sum of stable balances + unrealized PnL of positions
  const realEquity = useMemo(() => {
    if (balances.length === 0 && positions.length === 0) return null;
    const stableSum = balances
      .filter((b) => /USDT|USD|USDC|BUSD/.test(b.asset))
      .reduce((a, b) => a + b.total, 0);
    const pnl = positions.reduce((a, p) => a + p.unrealizedPnl, 0);
    return stableSum + pnl;
  }, [balances, positions]);

  const realPnl24h = useMemo(() => {
    if (positions.length === 0) return null;
    return positions.reduce((a, p) => a + p.unrealizedPnl, 0);
  }, [positions]);

  const activeTickers = tickers.filter((t) => t.provider === "binance" || t.provider === "okx");

  const handleSyncAll = async () => {
    const symbols = [...new Set(["BTCUSDT", "ETHUSDT", "SOLUSDT", "LINKUSDT"])];
    await syncMarketData(symbols);
    for (const k of connectedKeys) {
      await syncAccountData(k._id);
    }
    toast.success("Données synchronisées depuis les providers.");
  };

  const displayEquity = realEquity ?? kpis.equity;
  const displayPnl = realPnl24h ?? kpis.pnl24h;

  return (
    <div className="fade-up space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[11px] text-dim">
            session {new Date().toLocaleDateString("fr-FR")} · snapshot
          </p>
          <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
            Vue d&apos;ensemble
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {hasLiveData && (
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5 font-mono"
              onClick={handleSyncAll}
              disabled={isSyncing || connectedKeys.length === 0}
            >
              <RefreshCw className={cn("size-3.5", isSyncing && "animate-spin")} />
              {isSyncing ? "sync..." : "synchroniser"}
            </Button>
          )}
          <Pill tone={hasLiveData ? "ok" : "warn"} pulse={hasLiveData}>
            {hasLiveData ? "données live" : keysLoading ? "chargement..." : "mode démo"}
          </Pill>
        </div>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Stat
          label="Équité"
          value={fmtUsd(displayEquity, 0)}
          delta={hasLiveData ? undefined : fmtPct(kpis.pnl30dPct)}
          hint={hasLiveData ? "compte exchange" : undefined}
        />
        <Stat
          label="PnL non réalisé"
          value={fmtSigned(displayPnl)}
          delta={fmtSigned(displayPnl)}
          hint={hasLiveData ? "positions ouvertes" : "toutes stratégies"}
        />
        <Stat
          label="Positions"
          value={String(positions.length > 0 ? positions.length : kpis.openPositions)}
          hint={`${fmtUsd(positions.reduce((a, p) => a + p.margin * p.leverage, 0) || kpis.openNotional, 0)} exposés`}
        />
        <Stat
          label="Actifs suivis"
          value={String(activeTickers.length > 0 ? activeTickers.length : 4)}
          hint={hasLiveData ? "tickers providers" : "BTC/ETH/SOL/LINK"}
        />
        <Stat
          label="Connecteurs"
          value={String(connectedKeys.length)}
          hint={`${keys.length} clés configurées`}
        />
        <Stat
          label="Drawdown max"
          value={fmtPct(kpis.maxDrawdown)}
          deltaGoodWhenPositive={false}
          hint="60 derniers jours"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Equity curve */}
        <TermWindow
          title="equity://courbe — 60j"
          className="lg:col-span-2"
          right={
            <span className="text-[10px] uppercase tracking-widest text-dim">
              BTC/ETH/ALT
            </span>
          }
        >
          <div className="p-3">
            <div className="flex items-baseline gap-3 px-1 pb-2">
              <span className="text-xl font-bold tabular-nums text-ink">
                {fmtUsd(displayEquity, 0)}
              </span>
              <span className="text-[11px] font-semibold text-ok">
                {hasLiveData ? `${positions.length} positions live` : `${fmtPct(kpis.pnl30dPct)} 30 j`}
              </span>
            </div>
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={EQUITY_SERIES}
                  margin={{ top: 6, right: 4, bottom: 0, left: 4 }}
                >
                  <defs>
                    <linearGradient id="eq" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="0%"
                        stopColor="var(--term-green)"
                        stopOpacity={0.22}
                      />
                      <stop
                        offset="100%"
                        stopColor="var(--term-green)"
                        stopOpacity={0.02}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    stroke="var(--border)"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="t"
                    tick={{ fontSize: 10, fill: "var(--term-dim)" }}
                    tickLine={false}
                    axisLine={{ stroke: "var(--border)" }}
                  />
                  <YAxis
                    domain={["dataMin - 500", "dataMax + 500"]}
                    tick={{ fontSize: 10, fill: "var(--term-dim)" }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
                    width={44}
                  />
                  <Tooltip content={<ChartTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="equity"
                    stroke="var(--term-green)"
                    strokeWidth={1.8}
                    fill="url(#eq)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </TermWindow>

        {/* Strategy status */}
        <TermWindow title="strategies://etat — live">
          {positions.length > 0 ? (
            <div className="divide-y divide-border/60">
              {positions.map((p) => (
                <div
                  key={`${p.provider}-${p.symbol}`}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[12px] font-semibold text-ink">
                      {p.symbol}
                    </p>
                    <p className="text-[10.5px] text-dim">
                      {p.provider.toUpperCase()} · {p.side} · ×{p.leverage}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span
                      className={cn(
                        "tabular-nums text-[12px] font-semibold",
                        p.unrealizedPnl >= 0 ? "text-ok" : "text-danger",
                      )}
                    >
                      {fmtSigned(p.unrealizedPnl)}
                    </span>
                    <Pill tone={p.side === "LONG" ? "ok" : "danger"}>
                      {p.side.toLowerCase()}
                    </Pill>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="divide-y divide-border/60">
              {STRATEGIES.filter((s) => s.status !== "paper").map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[12px] font-semibold text-ink">
                      {s.name}
                    </p>
                    <p className="text-[10.5px] text-dim">
                      {s.provider.toUpperCase()} · {s.pair} · {s.timeframe}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span
                      className={cn(
                        "tabular-nums text-[12px] font-semibold",
                        s.pnl24h >= 0 ? "text-ok" : "text-danger",
                      )}
                    >
                      {fmtSigned(s.pnl24h)}
                    </span>
                    {statusPill(s)}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="border-t bg-muted/40 px-3.5 py-2 text-[10.5px] text-dim">
            {hasLiveData
              ? `${positions.length} positions live · ${connectedKeys.length} connecteur(s)`
              : `${STRATEGIES.filter((s) => s.status === "running").length} / ${STRATEGIES.length} stratégies actives (démo)`}
          </div>
        </TermWindow>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Latest signals */}
        <div className="space-y-3">
          <SectionHeading
            marker="##"
            title="Derniers signaux"
            right={
              <span className="text-[10px] uppercase tracking-widest text-dim">
                journal d&apos;exécution
              </span>
            }
          />
          <TermWindow title="tail -f logs/signaux" accent="green">
            <ul className="max-h-[280px] space-y-0 overflow-y-auto py-1">
              {signals.map((l, i) => (
                <li
                  key={i}
                  className="flex gap-2.5 px-3.5 py-1.5 text-[11.5px] leading-relaxed hover:bg-accent/40"
                >
                  <span className="shrink-0 text-[10px] text-dim">
                    {l.ts.slice(11)}
                  </span>
                  <span
                    className={cn(
                      "shrink-0 font-bold",
                      l.level === "SIGNAL" ? "text-ok" : "text-warn",
                    )}
                  >
                    {l.level}
                  </span>
                  <span className="min-w-0 text-dim">{l.source}:</span>
                  <span className="text-ink">{l.message}</span>
                </li>
              ))}
            </ul>
          </TermWindow>
        </div>

        {/* Alerts */}
        <div className="space-y-3">
          <SectionHeading
            marker="##"
            title="Alertes risque"
            right={
              <span className="text-[10px] uppercase tracking-widest text-dim">
                risk-engine
              </span>
            }
          />
          <TermWindow title="tail -f logs/risk" accent="amber">
            <ul className="max-h-[280px] space-y-0 overflow-y-auto py-1">
              {alerts.map((l, i) => (
                <li
                  key={i}
                  className="flex gap-2.5 px-3.5 py-1.5 text-[11.5px] leading-relaxed hover:bg-accent/40"
                >
                  <span className="shrink-0 text-[10px] text-dim">
                    {l.ts.slice(11)}
                  </span>
                  <span
                    className={cn(
                      "shrink-0 font-bold",
                      l.level === "ERROR" ? "text-danger" : "text-warn",
                    )}
                  >
                    {l.level}
                  </span>
                  <span className="min-w-0 text-dim">{l.source}:</span>
                  <span className="text-ink">{l.message}</span>
                </li>
              ))}
            </ul>
          </TermWindow>
        </div>
      </div>

      {/* Exposure reference line */}
      <TermTable
        head={
          <>
            <TermHead>Exposition par stratégie</TermHead>
            <TermHead className="text-right">Capital alloué</TermHead>
            <TermHead className="text-right">Exposition live</TermHead>
            <TermHead className="text-right">PnL 30 j</TermHead>
          </>
        }
      >
        {STRATEGIES.filter((s) => s.status !== "paper").map((s) => {
          const alloc = s.capital;
          const live = alloc * (1 + 0.18);
          return (
            <TermRow key={s.id}>
              <TermCell>
                <span className="font-semibold text-ink">{s.name}</span>
              </TermCell>
              <TermCell className="text-right text-dim">
                {fmtUsd(alloc, 0)}
              </TermCell>
              <TermCell className="text-right">
                <span className="flex items-center justify-end gap-2">
                  <span className="h-1.5 w-24 overflow-hidden rounded bg-muted">
                    <span
                      className="block h-full rounded bg-ok"
                      style={{ width: `${(alloc / 40000) * 100}%` }}
                    />
                  </span>
                  {fmtUsd(live, 0)}
                </span>
              </TermCell>
              <TermCell
                className={cn(
                  "text-right font-semibold",
                  s.pnl30d >= 0 ? "text-ok" : "text-danger",
                )}
              >
                {fmtSigned(s.pnl30d)}
              </TermCell>
            </TermRow>
          );
        })}
        <TermRow className="bg-muted/40 font-semibold">
          <TermCell className="font-semibold text-ink">Total</TermCell>
          <TermCell className="text-right text-ink">
            {fmtUsd(
              STRATEGIES.reduce((a, s) => a + s.capital, 0),
              0,
            )}
          </TermCell>
          <TermCell className="text-right text-ink">—</TermCell>
          <TermCell
            className={cn(
              "text-right",
              STRATEGIES.reduce((a, s) => a + s.pnl30d, 0) >= 0
                ? "text-ok"
                : "text-danger",
            )}
          >
            {fmtSigned(STRATEGIES.reduce((a, s) => a + s.pnl30d, 0))}
          </TermCell>
        </TermRow>
      </TermTable>

    </div>
  );
}
