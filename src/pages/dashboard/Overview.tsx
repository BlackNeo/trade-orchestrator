/* ============================================================
   STRATOS — Overview Module (Cockpit Principal)
   
   Vue synthétique et fiable de l'état du système.
   KPI calculés à partir de l'état métier réel Convex.
   ============================================================ */

import { Pill, type PillTone } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Stat } from "@/components/terminal/Stat";
import { TermCell, TermHead, TermRow, TermTable } from "@/components/terminal/TermTable";
import { TermWindow } from "@/components/terminal/TermWindow";
import { useOverview, type OverviewKPIs } from "@/hooks/use-overview";
import { useSyncExchangeData } from "@/hooks/use-exchange";
import { useDemoAccount } from "@/hooks/use-demo";
import { DemoLauncher } from "@/components/demo/DemoLauncher";
import { useAuth } from "@/hooks/use-auth";
import { useLiveTickers } from "@/hooks/use-live-tickers";
import { DETAILED_ACCESS, SENSITIVE_ACCESS } from "@/lib/access";
import { STRATEGIES, fmtUsd, fmtSigned, type Strategy } from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import { useCallback, useEffect, useRef, useState } from "react";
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
import {
  RefreshCw,
  AlertTriangle,
  AlertOctagon,
  Info,
  Wifi,
  WifiOff,
  Activity,
  Shield,
  TrendingUp,
  TrendingDown,
  Clock,
  TestTube,
} from "lucide-react";
import { toast } from "sonner";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";

// ---- Constants ----

const REFRESH_INTERVAL_MS = 30_000; // 30s auto-refresh

const RISK_LEVEL_CONFIG: Record<string, { color: string; icon: typeof Shield; label: string }> = {
  low: { color: "text-ok", icon: Shield, label: "Faible" },
  medium: { color: "text-warn", icon: AlertTriangle, label: "Modéré" },
  high: { color: "text-danger", icon: AlertOctagon, label: "Élevé" },
  critical: { color: "text-danger", icon: AlertOctagon, label: "Critique" },
};

// ---- Sub-components ----

function ProviderStatusCard({ provider, label, status, env }: {
  provider: string;
  label: string;
  status: "active" | "inactive";
  env: string;
}) {
  const Icon = status === "active" ? Wifi : WifiOff;
  return (
    <div className={cn(
      "flex items-center gap-2.5 rounded-md border px-3 py-2 text-[11.5px] transition-colors",
      status === "active" ? "border-ok/20 bg-ok/5" : "border-border bg-card",
    )}>
      <Icon className={cn("size-3.5", status === "active" ? "text-ok" : "text-dim")} />
      <div className="min-w-0 flex-1">
        <span className="font-semibold text-ink">{provider.toUpperCase()}</span>
        <span className="ml-1 text-dim">· {env}</span>
      </div>
      <Pill tone={status === "active" ? "ok" : "muted"}>{status}</Pill>
    </div>
  );
}

function StrategyRow({ name, status, pnl24h, provider, pair }: {
  name: string;
  status: string;
  pnl24h: number;
  provider: string;
  pair: string;
}) {
  const statusTone: Record<string, PillTone> = {
    running: "ok",
    paused: "warn",
    stopped: "danger",
    paper: "muted",
  };
  return (
    <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
      <div className="min-w-0">
        <p className="truncate text-[12px] font-semibold text-ink">{name}</p>
        <p className="text-[10.5px] text-dim">
          {provider.toUpperCase()} · {pair}
        </p>
      </div>
      <div className="flex items-center gap-2.5">
        <span
          className={cn(
            "tabular-nums text-[12px] font-semibold",
            pnl24h >= 0 ? "text-ok" : "text-danger",
          )}
        >
          {pnl24h >= 0 ? "+" : ""}{pnl24h.toFixed(2)}
        </span>
        <Pill tone={statusTone[status] ?? "muted"} pulse={status === "running"}>
          {status === "running" ? "run" : status === "paused" ? "pause" : status}
        </Pill>
      </div>
    </div>
  );
}

function RiskGauge({ level, score }: { level: string; score: number }) {
  const cfg = RISK_LEVEL_CONFIG[level] ?? RISK_LEVEL_CONFIG.low;
  const Icon = cfg.icon;
  return (
    <div className="flex items-center gap-3">
      <Icon className={cn("size-5", cfg.color)} />
      <div>
        <p className={cn("text-[14px] font-bold", cfg.color)}>
          Risque {cfg.label}
        </p>
        <p className="text-[11px] text-dim">
          Score : {score}/10 · {level === "critical" ? "Action requise" : "Sous surveillance"}
        </p>
      </div>
    </div>
  );
}

function AlertItem({ severity, title, message, ts }: {
  severity: string;
  title: string;
  message: string;
  ts: string;
}) {
  const Icon = severity === "critical" ? AlertOctagon : severity === "warning" ? AlertTriangle : Info;
  const color = severity === "critical" ? "text-danger" : severity === "warning" ? "text-warn" : "text-ok";
  return (
    <div className="flex gap-2.5 px-3.5 py-2 text-[11.5px] hover:bg-accent/40">
      <Icon className={cn("mt-0.5 size-3.5 shrink-0", color)} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-ink">{title}</span>
          <span className="text-[10px] text-dim">{ts}</span>
        </div>
        <p className="mt-0.5 text-dim">{message}</p>
      </div>
    </div>
  );
}

function ChartTooltip({ active, payload, label }: {
  active?: boolean;
  payload?: { value: number }[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border bg-card px-3 py-2 text-[11px] shadow-sm">
      <p className="text-dim">{label}</p>
      <p className="tabular-nums font-semibold text-ok">
        {payload[0]?.value?.toLocaleString("fr-FR", { maximumFractionDigits: 0 })} USD
      </p>
    </div>
  );
}

// ---- Loading Skeleton ----

function OverviewSkeleton() {
  return (
    <div className="fade-up space-y-6 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-3 w-40 rounded bg-muted" />
          <div className="h-6 w-48 rounded bg-muted" />
        </div>
        <div className="h-8 w-24 rounded bg-muted" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-24 rounded-lg border bg-card p-3.5">
            <div className="h-2.5 w-16 rounded bg-muted" />
            <div className="mt-3 h-5 w-24 rounded bg-muted" />
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="col-span-2 h-80 rounded-lg border bg-card" />
        <div className="h-80 rounded-lg border bg-card" />
      </div>
    </div>
  );
}

// ---- Empty State ----

function OverviewEmpty({ isGod, onStartIrc, ircStarting }: {
  isGod?: boolean;
  onStartIrc?: () => void;
  ircStarting?: boolean;
}) {
  return (
    <div className="fade-up space-y-6">
      <div>
        <p className="text-[11px] text-dim">cockpit · aucun provider connecté</p>
        <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
          Vue d&apos;ensemble
        </h1>
      </div>
      <DemoLauncher />

      {isGod ? (
        <div className="rounded-lg border border-dashed border-border p-8 text-center">
          <Activity className="mx-auto size-7 text-dim/40" />
          <p className="mt-3 text-[12.5px] font-semibold text-ink">
            Simulation testnet IRC
          </p>
          <p className="mt-1 text-[11.5px] text-dim">
            La simulation de testnet (IRC) démarre automatiquement à la connexion.
            Si la vue reste vide, lancez un tick immédiatement.
          </p>
          <Button
            size="sm"
            variant="outline"
            className="mt-4 gap-1.5 font-mono"
            onClick={onStartIrc}
            disabled={ircStarting}
          >
            <RefreshCw className={cn("size-3.5", ircStarting && "animate-spin")} />
            {ircStarting ? "démarrage..." : "démarrer la simulation"}
          </Button>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-border p-8 text-center">
          <Activity className="mx-auto size-7 text-dim/40" />
          <p className="mt-3 text-[12.5px] font-semibold text-ink">
            Aucun provider connecté
          </p>
          <p className="mt-1 text-[11.5px] text-dim">
            Pour passer en données live (clés API Binance ou OKX), configurez un
            connecteur dans Settings.
          </p>
          <Button
            size="sm"
            variant="outline"
            className="mt-4 gap-1.5 font-mono"
            onClick={() => (window.location.href = "/dashboard/settings")}
          >
            Configurer un provider
          </Button>
        </div>
      )}
    </div>
  );
}

// ---- Main Component ----

export function Overview() {
  const { kpis, isLoading, hasLiveData, isDemo, dataSource } = useOverview();
  const { canAccess, isGod } = useAuth();
  const { list: liveList, wsStatus, dominantSource } = useLiveTickers();
  // Masquage fin (Phase 5) : métriques détaillées → 55, structure de méthode → 85
  const showDetailedPerf = canAccess(DETAILED_ACCESS);
  const showAllocation = canAccess(SENSITIVE_ACCESS);
  const { syncMarketData, syncAccountData, isSyncing } = useSyncExchangeData();
  const { account: demoAccount, isActive: isDemoActive } = useDemoAccount();
  const { isViewer } = useAuth();
  const [lastRefresh, setLastRefresh] = useState(Date.now());
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const forceTick = useMutation(api.strategy.ircActions.forceRunIrcTick);
  const [ircStarting, setIrcStarting] = useState(false);

  const handleStartIrc = useCallback(async () => {
    setIrcStarting(true);
    try {
      await forceTick({ mode: "fullcontrol", capitalPolicyTier: "small" });
      toast.success("Simulation IRC lancée — la vue se remplit au prochain tick.");
      setLastRefresh(Date.now());
    } catch (e: any) {
      toast.error(`Démarrage IRC: ${e.message}`);
    } finally {
      setIrcStarting(false);
    }
  }, [forceTick]);

  // Auto-refresh every 30s
  useEffect(() => {
    intervalRef.current = setInterval(() => {
      setLastRefresh(Date.now());
    }, REFRESH_INTERVAL_MS);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  const handleSync = useCallback(async () => {
    try {
      const symbols = [...new Set(["BTCUSDT", "ETHUSDT", "SOLUSDT", "LINKUSDT"])];
      await syncMarketData(symbols);
      setLastRefresh(Date.now());
      toast.success("Données synchronisées.");
    } catch (e: any) {
      toast.error(`Sync échouée: ${e.message}`);
    }
  }, [syncMarketData]);

  // Loading state
  if (isLoading) return <OverviewSkeleton />;

  // Empty state — no keys and no data
  if (!hasLiveData && kpis.totalKeys === 0 && kpis.totalStrategies === 0) {
    return <OverviewEmpty isGod={isGod} onStartIrc={handleStartIrc} ircStarting={ircStarting} />;
  }

  const statusPillTone: Record<string, PillTone> = {
    live: "ok",
    demo: "warn",
    irc: "ok",
  };

  return (
    <div className="fade-up space-y-6">
      {/* ---- Header ---- */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[11px] text-dim">
            cockpit · {new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
            {lastRefresh && (
              <span className="ml-2 text-dim/50">
                · dernière sync {new Date(lastRefresh).toLocaleTimeString("fr-FR")}
              </span>
            )}
          </p>
          <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
            Vue d&apos;ensemble
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5 font-mono"
            onClick={handleSync}
            disabled={isSyncing || kpis.activeProviders === 0}
          >
            <RefreshCw className={cn("size-3.5", isSyncing && "animate-spin")} />
            {isSyncing ? "sync..." : "synchroniser"}
          </Button>
          <Pill tone={statusPillTone[dataSource]} pulse={hasLiveData || dataSource === "irc"}>
            {hasLiveData ? "données live" : dataSource === "irc" ? "testnet IRC" : "mode démo"}
          </Pill>
          {isViewer && isDemoActive && (
            <div className="flex items-center gap-1.5 rounded-md border border-warn/30 bg-warn/[0.06] px-2.5 py-1">
              <TestTube className="size-3 text-warn" />
              <span className="text-[10.5px] font-semibold text-warn">DEMO</span>
              <span className="text-[10px] text-dim">· {Number(demoAccount?.currentCapital ?? 0).toLocaleString()} USDT</span>
            </div>
          )}
        </div>
      </div>

      {/* ---- Mode démo — réservé aux invités (les autres rôles ne voient rien) ---- */}
      <DemoLauncher />

      {/* ---- Live Market (flux public Binance → DB → démo) ---- */}
      <TermWindow title="market://live" accent="green">
        <div className="grid grid-cols-2 gap-2 p-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {liveList.slice(0, 5).map((t) => (
            <div key={t.symbol} className="rounded border bg-muted/30 px-2.5 py-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold text-ink">{t.symbol}</span>
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    t.source === "ws" && "bg-ok",
                    t.source === "db" && "bg-warn",
                    t.source === "demo" && "bg-dim",
                  )}
                />
              </div>
              <p className="mt-0.5 text-[13px] font-bold tabular-nums text-ink">
                {t.lastPrice > 100
                  ? t.lastPrice.toLocaleString("en-US", { maximumFractionDigits: 2 })
                  : t.lastPrice.toLocaleString("en-US", { maximumFractionDigits: 6 })}
              </p>
              <p
                className={cn(
                  "text-[10px] font-semibold tabular-nums",
                  t.price24hPct >= 0 ? "text-ok" : "text-danger",
                )}
              >
                {t.price24hPct >= 0 ? "+" : ""}{t.price24hPct.toFixed(2)} %
              </p>
            </div>
          ))}
        </div>
        <div className="border-t bg-muted/40 px-3.5 py-1.5 text-[10px] text-dim">
          {wsStatus === "connected" ? "●" : wsStatus === "connecting" ? "◐" : "○"}{" "}
          {wsStatus === "connected"
            ? "flux public connecté"
            : wsStatus === "connecting"
              ? "connexion au flux public..."
              : dominantSource === "db"
                ? "repli sync provider"
                : "repli données démo"}
        </div>
      </TermWindow>

      {/* ---- KPI Strip ---- */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Stat
          label="Équité totale"
          value={kpis.totalBalanceFormatted}
          delta={isDemo ? kpis.pnl30dPct > 0 ? `+${kpis.pnl30dPct.toFixed(1)}%` : `${kpis.pnl30dPct.toFixed(1)}%` : undefined}
          hint={hasLiveData ? "balances exchange" : "estimation 60j"}
        />
        <Stat
          label="PnL du jour"
          value={kpis.pnlDayFormatted}
          delta={kpis.pnlDayPct > 0 ? `+${kpis.pnlDayPct.toFixed(2)}%` : `${kpis.pnlDayPct.toFixed(2)}%`}
          hint="toutes positions"
        />
        <Stat
          label="PnL 30 j"
          value={kpis.pnl30dFormatted}
          hint={`${kpis.pnl30dPct > 0 ? "+" : ""}${kpis.pnl30dPct.toFixed(1)} % sur la période`}
        />
        <Stat
          label="Positions"
          value={String(kpis.openPositions)}
          hint={`${kpis.longCount} long · ${kpis.shortCount} short`}
        />
        {showDetailedPerf && (
          <Stat
            label="Exposition"
            value={kpis.totalExposureFormatted}
            hint={`${kpis.exposurePct.toFixed(1)} % du capital`}
          />
        )}
        {showDetailedPerf && (
          <Stat
            label="Drawdown max"
            value={kpis.maxDrawdownFormatted}
            deltaGoodWhenPositive={false}
            hint="60 derniers jours"
          />
        )}
      </div>

      {/* ---- Second KPI Row ---- */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat
          label="Providers"
          value={`${kpis.activeProviders}/${kpis.totalKeys}`}
          hint={kpis.activeProviders > 0 ? "connectés" : "aucun connecté"}
        />
        <Stat
          label="Stratégies actives"
          value={String(kpis.activeStrategies)}
          hint={`${kpis.totalStrategies} total · ${kpis.paperStrategies} paper`}
        />
        {showDetailedPerf && (
          <Stat
            label="Sharpe moyen"
            value={kpis.sharpe.toFixed(2)}
            hint={kpis.sharpe >= 1.5 ? "performance satisfaisante" : "à améliorer"}
          />
        )}
        {showDetailedPerf && (
          <Stat
            label="Win rate"
            value={`${kpis.winRate.toFixed(1)} %`}
            hint={`${kpis.totalTrades} trades`}
          />
        )}
        <div className="rounded-lg border bg-card p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-dim">
              Risque
            </span>
            <Pill
              tone={kpis.riskLevel === "critical" ? "danger" : kpis.riskLevel === "high" ? "warn" : "ok"}
            >
              {kpis.riskLevel}
            </Pill>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-xl font-bold tabular-nums text-foreground">
              {kpis.riskScore}/10
            </span>
            <span className="text-[11px] text-dim">
              {kpis.activeRules}/{kpis.totalRules} règles
            </span>
          </div>
        </div>
      </div>

      {/* ---- Main Grid ---- */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Equity Curve */}
        <TermWindow
          title={`equity://courbe — ${hasLiveData ? "live" : dataSource === "irc" ? "testnet IRC" : "60j démo"}`}
          className="lg:col-span-2"
          right={
            <span className="text-[10px] uppercase tracking-widest text-dim">
              {hasLiveData ? "données réelles" : dataSource === "irc" ? "sessions IRC" : "simulation"}
            </span>
          }
        >
          <div className="p-3">
            <div className="flex items-baseline gap-3 px-1 pb-2">
              <span className="text-xl font-bold tabular-nums text-ink">
                {kpis.totalBalanceFormatted}
              </span>
              <span className={cn(
                "text-[11px] font-semibold",
                kpis.pnl30dPct >= 0 ? "text-ok" : "text-danger",
              )}>
                {kpis.pnl30dFormatted} 30 j
              </span>
            </div>
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={kpis.equityCurve}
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

        {/* Strategy Status */}
        <TermWindow title="strategies://etat">
          <div className="divide-y divide-border/60">
            {kpis.strategyStatus.length > 0 ? (
              kpis.strategyStatus.map((s, i) => (
                <StrategyRow
                  key={`${s.name}-${i}`}
                  name={s.name}
                  status={s.status}
                  pnl24h={s.pnl24h}
                  provider={s.provider}
                  pair={s.pair}
                />
              ))
            ) : (
              <div className="px-3.5 py-6 text-center text-[12px] text-dim">
                Aucune stratégie active
              </div>
            )}
          </div>
          <div className="border-t bg-muted/40 px-3.5 py-2 text-[10.5px] text-dim">
            {kpis.runningStrategies} / {kpis.totalStrategies} stratégies actives
            {kpis.paperStrategies > 0 && ` · ${kpis.paperStrategies} en paper`}
          </div>
        </TermWindow>
      </div>

      {/* ---- Provider Status ---- */}
      <div className="space-y-3">
        <SectionHeading
          marker="##"
          title="Providers"
          right={
            <span className="text-[10px] uppercase tracking-widest text-dim">
              {kpis.activeProviders} connecté{kpis.activeProviders > 1 ? "s" : ""}
            </span>
          }
        />
        {kpis.providerStatus.length > 0 ? (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {kpis.providerStatus.map((p, i) => (
              <ProviderStatusCard
                key={`${p.provider}-${i}`}
                provider={p.provider}
                label={p.label}
                status={p.status}
                env={p.env}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-border p-6 text-center text-[12px] text-dim">
            Aucun provider configuré — ajoutez une clé API dans Settings.
          </div>
        )}
      </div>

      {/* ---- Alerts & Activity ---- */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Critical Alerts */}
        <div className="space-y-3">
          <SectionHeading
            marker="##"
            title="Alertes critiques"
            right={
              <span className="text-[10px] uppercase tracking-widest text-dim">
                {kpis.criticalAlerts} critique{kpis.criticalAlerts > 1 ? "s" : ""} · {kpis.warningAlerts} alerte{kpis.warningAlerts > 1 ? "s" : ""}
              </span>
            }
          />
          <TermWindow title="alerts://risk" accent={kpis.criticalAlerts > 0 ? "amber" : "green"}>
            {kpis.latestAlerts.length > 0 ? (
              <div className="divide-y divide-border/60">
                {kpis.latestAlerts.map((a, i) => (
                  <AlertItem
                    key={i}
                    severity={a.severity}
                    title={a.title}
                    message={a.message}
                    ts={a.ts}
                  />
                ))}
              </div>
            ) : (
              <div className="px-3.5 py-6 text-center text-[12px] text-dim">
                Aucune alerte en cours
              </div>
            )}
          </TermWindow>
        </div>

        {/* Recent Activity */}
        <div className="space-y-3">
          <SectionHeading
            marker="##"
            title="Activité récente"
            right={
              <span className="text-[10px] uppercase tracking-widest text-dim">
                <Clock className="mr-1 inline size-3" />
                {kpis.recentLogsCount} événements
              </span>
            }
          />
          <TermWindow title="activity://derniers" accent="green">
            <div className="divide-y divide-border/60">
              {kpis.lastSignalTime && (
                <div className="flex items-center justify-between px-3.5 py-2.5 text-[11.5px]">
                  <span className="text-dim">Dernier signal</span>
                  <span className="font-semibold text-ink">{kpis.lastSignalTime}</span>
                </div>
              )}
              {kpis.lastOrderTime && (
                <div className="flex items-center justify-between px-3.5 py-2.5 text-[11.5px]">
                  <span className="text-dim">Dernier ordre</span>
                  <span className="font-semibold text-ink">{kpis.lastOrderTime}</span>
                </div>
              )}
              <div className="flex items-center justify-between px-3.5 py-2.5 text-[11.5px]">
                <span className="text-dim">Stratégies en cours</span>
                <span className="font-semibold text-ink">{kpis.runningStrategies}</span>
              </div>
              <div className="flex items-center justify-between px-3.5 py-2.5 text-[11.5px]">
                <span className="text-dim">Positions ouvertes</span>
                <span className="font-semibold text-ink">{kpis.openPositions}</span>
              </div>
              <div className="flex items-center justify-between px-3.5 py-2.5 text-[11.5px]">
                <span className="text-dim">Règles actives</span>
                <span className="font-semibold text-ink">{kpis.activeRules}/{kpis.totalRules}</span>
              </div>
              <div className="flex items-center justify-between px-3.5 py-2.5 text-[11.5px]">
                <span className="text-dim">Notifications non lues</span>
                <span className={cn(
                  "font-semibold",
                  kpis.unreadNotifications > 0 ? "text-warn" : "text-ok",
                )}>
                  {kpis.unreadNotifications}
                </span>
              </div>
            </div>
          </TermWindow>
        </div>
      </div>

      {/* ---- Risk Summary (55+) ---- */}
      {showDetailedPerf && <div className="space-y-3">
        <SectionHeading marker="##" title="Résumé du risque" />
        <div className="grid gap-4 lg:grid-cols-3">
          <TermWindow title="risk://exposition" accent="amber">
            <div className="p-3.5">
              <RiskGauge level={kpis.riskLevel} score={kpis.riskScore} />
              <div className="mt-3 space-y-2">
                <div className="flex justify-between text-[11.5px]">
                  <span className="text-dim">Exposition totale</span>
                  <span className="font-semibold tabular-nums text-ink">
                    {kpis.exposurePct.toFixed(1)} %
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all",
                      kpis.exposurePct > 25 ? "bg-danger" : kpis.exposurePct > 15 ? "bg-warn" : "bg-ok",
                    )}
                    style={{ width: `${Math.min(kpis.exposurePct, 100)}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11.5px]">
                  <span className="text-dim">Drawdown max</span>
                  <span className="font-semibold tabular-nums text-danger">
                    {kpis.maxDrawdownFormatted}
                  </span>
                </div>
                <div className="flex justify-between text-[11.5px]">
                  <span className="text-dim">PnL du jour</span>
                  <span className={cn(
                    "font-semibold tabular-nums",
                    kpis.pnlDay >= 0 ? "text-ok" : "text-danger",
                  )}>
                    {kpis.pnlDayFormatted}
                  </span>
                </div>
              </div>
            </div>
          </TermWindow>

          <TermWindow title="risk://positions" accent="green">
            <div className="p-3.5 space-y-2">
              <div className="flex justify-between text-[11.5px]">
                <span className="text-dim">Positions ouvertes</span>
                <span className="font-semibold text-ink">{kpis.openPositions}</span>
              </div>
              <div className="flex justify-between text-[11.5px]">
                <span className="text-dim">Long</span>
                <span className="font-semibold text-ok">{kpis.longCount}</span>
              </div>
              <div className="flex justify-between text-[11.5px]">
                <span className="text-dim">Short</span>
                <span className="font-semibold text-danger">{kpis.shortCount}</span>
              </div>
              <div className="flex justify-between text-[11.5px]">
                <span className="text-dim">Exposition totale</span>
                <span className="font-semibold tabular-nums text-ink">
                  {kpis.totalExposureFormatted}
                </span>
              </div>
              <div className="flex justify-between text-[11.5px]">
                <span className="text-dim">Règles risk actives</span>
                <span className="font-semibold text-ink">
                  {kpis.activeRules}/{kpis.totalRules}
                </span>
              </div>
            </div>
          </TermWindow>

          <TermWindow title="risk://performance">
            <div className="p-3.5 space-y-2">
              <div className="flex justify-between text-[11.5px]">
                <span className="text-dim">Sharpe ratio</span>
                <span className={cn(
                  "font-semibold tabular-nums",
                  kpis.sharpe >= 1.5 ? "text-ok" : "text-warn",
                )}>
                  {kpis.sharpe.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between text-[11.5px]">
                <span className="text-dim">Win rate</span>
                <span className="font-semibold tabular-nums text-ink">
                  {kpis.winRate.toFixed(1)} %
                </span>
              </div>
              <div className="flex justify-between text-[11.5px]">
                <span className="text-dim">Total trades</span>
                <span className="font-semibold tabular-nums text-ink">
                  {kpis.totalTrades}
                </span>
              </div>
              <div className="flex justify-between text-[11.5px]">
                <span className="text-dim">PnL 30 jours</span>
                <span className={cn(
                  "font-semibold tabular-nums",
                  kpis.pnl30d >= 0 ? "text-ok" : "text-danger",
                )}>
                  {kpis.pnl30dFormatted}
                </span>
              </div>
              <div className="flex justify-between text-[11.5px]">
                <span className="text-dim">Drawdown 7j</span>
                <span className="font-semibold tabular-nums text-danger">
                  {kpis.drawdown7d.toFixed(1)} %
                </span>
              </div>
            </div>
          </TermWindow>
        </div>
      </div>}

      {/* ---- Exposure by Strategy (85+) ---- */}
      {showAllocation && <div className="space-y-3">
        <SectionHeading
          marker="##"
          title="Exposition par stratégie"
          right={
            <span className="text-[10px] uppercase tracking-widest text-dim">
              {hasLiveData ? "positions réelles" : "alloué"}
            </span>
          }
        />
        <TermTable
          head={
            <>
              <TermHead>Stratégie</TermHead>
              <TermHead>Paire</TermHead>
              <TermHead className="text-right">Capital</TermHead>
              <TermHead className="text-right">Exposition</TermHead>
              <TermHead className="text-right">PnL 30 j</TermHead>
            </>
          }
        >
          {kpis.strategyStatus.map((s, i) => {
            const allStrats = kpis.strategyStatus;
            const strat = STRATEGIES.find((as) => as.name === s.name);
            const capital = (strat as any)?.capital ?? 10000;
            const pnl30d = (strat as any)?.pnl30d ?? 0;
            return (
              <TermRow key={`${s.name}-${i}`}>
                <TermCell>
                  <span className="font-semibold text-ink">{s.name}</span>
                </TermCell>
                <TermCell className="text-dim">{s.pair}</TermCell>
                <TermCell className="text-right">{fmtUsd(capital, 0)}</TermCell>
                <TermCell className="text-right">
                  <span className="flex items-center justify-end gap-2">
                    <span className="h-1.5 w-24 overflow-hidden rounded bg-muted">
                      <span
                        className="block h-full rounded bg-ok"
                        style={{ width: `${Math.min((capital / 40000) * 100, 100)}%` }}
                      />
                    </span>
                    {fmtUsd(capital * 1.18, 0)}
                  </span>
                </TermCell>
                <TermCell
                  className={cn(
                    "text-right font-semibold",
                    pnl30d >= 0 ? "text-ok" : "text-danger",
                  )}
                >
                  {pnl30d >= 0 ? "+" : ""}{pnl30d.toFixed(0)} USD
                </TermCell>
              </TermRow>
            );
          })}
          <TermRow className="bg-muted/40 font-semibold">
            <TermCell className="font-semibold text-ink">Total</TermCell>
            <TermCell className="text-dim">—</TermCell>
            <TermCell className="text-right text-ink">
              {fmtUsd(kpis.strategyStatus.reduce((a, s) => {
                const strat2 = STRATEGIES.find((as) => as.name === s.name);
                return a + (strat2?.capital ?? 0);
              }, 0), 0)}
            </TermCell>
            <TermCell className="text-right text-ink">—</TermCell>
            <TermCell className="text-right text-ink">
              {fmtSigned(kpis.pnl30d)}
            </TermCell>
          </TermRow>
        </TermTable>
      </div>}
    </div>
  );
}
