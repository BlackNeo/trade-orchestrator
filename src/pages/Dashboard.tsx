import { Pill, type PillTone } from "@/components/terminal/Pill";
import { useAuth } from "@/hooks/use-auth";
import { useOverview } from "@/hooks/use-overview";
import { cn } from "@/lib/utils";
import { CONNECTORS } from "@/lib/trading-data";
import {
  BarChart3,
  Bell,
  Bot,
  Cog,
  Gauge,
  Hash,
  Layers,
  LogOut,
  PieChart,
  Plug,
  Receipt,
  ScrollText,
  Settings,
  HelpCircle,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  TestTube2,
  Thermometer,
  Wrench,
  Workflow,
} from "lucide-react";
import { useEffect, useLayoutEffect, useState, lazy, Suspense } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { useSession } from "@/hooks/use-session";
import { useEmergencyStop, useSettings } from "@/hooks/use-business";
import { toast } from "sonner";

// Lazy-load all 19 dashboard modules for optimal code splitting
// Named exports → wrapped as default for React.lazy
const Admin = lazy(() => import("./dashboard/Admin").then(m => ({ default: m.Admin })));
const Analytics = lazy(() => import("./dashboard/Analytics").then(m => ({ default: m.Analytics })));
const Readme = lazy(() => import("./dashboard/Readme").then(m => ({ default: m.Readme })));
const Backtests = lazy(() => import("./dashboard/Backtests").then(m => ({ default: m.Backtests })));
const ConstantsEngine = lazy(() => import("./dashboard/ConstantsEngine").then(m => ({ default: m.ConstantsEngine })));
const Logs = lazy(() => import("./dashboard/Logs").then(m => ({ default: m.Logs })));
const MaintenanceJob = lazy(() => import("./dashboard/MaintenanceJob").then(m => ({ default: m.MaintenanceJob })));
const Notifications = lazy(() => import("./dashboard/Notifications").then(m => ({ default: m.Notifications })));
const Orders = lazy(() => import("./dashboard/Orders").then(m => ({ default: m.Orders })));
const Overview = lazy(() => import("./dashboard/Overview").then(m => ({ default: m.Overview })));
const Portfolio = lazy(() => import("./dashboard/Portfolio").then(m => ({ default: m.Portfolio })));
const Positions = lazy(() => import("./dashboard/Positions").then(m => ({ default: m.Positions })));
const Providers = lazy(() => import("./dashboard/Providers").then(m => ({ default: m.Providers })));
const RegimeDetector = lazy(() => import("./dashboard/RegimeDetector").then(m => ({ default: m.RegimeDetector })));
const Risk = lazy(() => import("./dashboard/Risk").then(m => ({ default: m.Risk })));
const SettingsModule = lazy(() => import("./dashboard/SettingsModule").then(m => ({ default: m.SettingsModule })));
const SignalJournal = lazy(() => import("./dashboard/SignalJournal").then(m => ({ default: m.SignalJournal })));
const Strategies = lazy(() => import("./dashboard/Strategies").then(m => ({ default: m.Strategies })));
const StrategyCopilot = lazy(() => import("./dashboard/StrategyCopilot").then(m => ({ default: m.StrategyCopilot })));

function ModuleFallback() {
  return (
    <div className="flex items-center justify-center py-16">
      <div className="text-center">
        <div className="mx-auto mb-3 size-2 rounded-full bg-ok animate-pulse" />
        <p className="text-[11px] text-dim animate-pulse">chargement du module…</p>
      </div>
    </div>
  );
}

/* ---- Navigation data ---- */
const NAV_GROUPS = [
  {
    title: "PRINCIPAL",
    items: [
      { path: "", label: "Vue d'ensemble", icon: Gauge },
      { path: "providers", label: "Providers", icon: Plug },
      { path: "strategies", label: "Stratégies", icon: Workflow },
      { path: "positions", label: "Positions", icon: Layers },
      { path: "orders", label: "Ordres", icon: Receipt },
      { path: "portfolio", label: "Portefeuille", icon: PieChart },
    ],
  },
  {
    title: "ANALYSE",
    items: [
      { path: "backtests", label: "Backtests", icon: TestTube2 },
      { path: "analytics", label: "Analytics", icon: BarChart3 },
      { path: "regime", label: "Regime Detector", icon: Thermometer },
    ],
  },
  {
    title: "MOTEURS",
    items: [
      { path: "constants", label: "Constants Engine", icon: SlidersHorizontal },
      { path: "maintenance", label: "Maintenance Job", icon: Wrench },
      { path: "copilot", label: "Strategy Copilot", icon: Bot },
    ],
  },
  {
    title: "MONITORING",
    items: [
      { path: "risk", label: "Risk management", icon: Shield },
      { path: "signals", label: "Signal journal", icon: Hash },
      { path: "logs", label: "Execution logs", icon: ScrollText },
      { path: "notifications", label: "Notifications", icon: Bell },
    ],
  },
  {
    title: "SYSTÈME",
    items: [
      { path: "readme", label: "Read.Me", icon: HelpCircle },
      { path: "settings", label: "Paramètres", icon: Settings },
      { path: "admin", label: "Administration", icon: ShieldAlert },
    ],
  },
];

const ALL_NAV = NAV_GROUPS.flatMap((g) => g.items);

function useSection(): string {
  const location = useLocation();
  const rest = location.pathname.replace(/^\/dashboard\/?/, "");
  return rest.split("/")[0] ?? "";
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <span className="tabular-nums text-[11px] text-dim">
      {now.toLocaleDateString("fr-FR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })}{" "}
      {now.toLocaleTimeString("fr-FR")} UTC+2
    </span>
  );
}

function Logo({ small = false }: { small?: boolean }) {
  return (
    <Link to="/" className="group flex items-center gap-2">
      <span
        className={cn(
          "flex items-center justify-center rounded border border-ink/15 bg-ink font-bold text-paper transition-colors group-hover:bg-ok group-hover:border-ok",
          small ? "size-6 text-[11px]" : "size-7 text-[12px]",
        )}
      >
        S
      </span>
      <span
        className={cn(
          "font-bold tracking-tight text-ink",
          small ? "text-[13px]" : "text-[14px]",
        )}
      >
        STRATOS
        <span className="text-dim font-medium">://v1.0</span>
      </span>
    </Link>
  );
}

export default function Dashboard() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const section = useSection();
  const { session, setActiveModule } = useSession();
  const emergencyStop = useEmergencyStop();
  const { settings } = useSettings();
  const [stopping, setStopping] = useState(false);

  // Persiste le module actif dans la session locale à chaque changement
  useEffect(() => {
    if (section) {
      setActiveModule(section);
    }
  }, [section, setActiveModule]);

  // Restaure le dernier module visité après un refresh si aucun module n'est spécifié
  useLayoutEffect(() => {
    if (!section && session.activeModule) {
      const age = Date.now() - session.lastVisit;
      // Ne restaurer que si la dernière visite date de moins d'1 heure
      if (age < 60 * 60 * 1000) {
        navigate(`/dashboard/${session.activeModule}`, { replace: true });
      }
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSignOut = async () => {
    await signOut();
    navigate("/");
  };

  const { dataSource, isDemo, kpis } = useOverview();
  const connectors = CONNECTORS.filter((c) => c.status === "connected");
  const active = ALL_NAV.find((n: { path: string; label: string }) => n.path === section) ?? ALL_NAV[0];

  const module = (
    <Suspense fallback={<ModuleFallback />}>
      {(() => {
    switch (section) {
      case "providers":
        return <Providers />;
      case "strategies":
        return <Strategies />;
      case "positions":
        return <Positions />;
      case "orders":
        return <Orders />;
      case "portfolio":
        return <Portfolio />;
      case "backtests":
        return <Backtests />;
      case "analytics":
        return <Analytics />;
      case "risk":
        return <Risk />;
      case "signals":
        return <SignalJournal />;
      case "logs":
        return <Logs />;
      case "notifications":
        return <Notifications />;
      case "settings":
        return <SettingsModule />;
      case "admin":
        return <Admin />;
      case "readme":
        return <Readme />;
      case "regime":
        return <RegimeDetector />;
      case "constants":
        return <ConstantsEngine />;
      case "maintenance":
        return <MaintenanceJob />;
      case "copilot":
        return <StrategyCopilot />;
      default:
        return <Overview />;
    }
  })()}
    </Suspense>
  );

  if (section !== "" && !ALL_NAV.some((n) => n.path === section)) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* ---- Sidebar (desktop) ---- */}
      <aside className="sticky top-0 hidden h-screen w-[236px] shrink-0 flex-col border-r bg-sidebar md:flex">
        <div className="flex h-14 items-center border-b px-4">
          <Logo />
        </div>
        <nav className="flex-1 overflow-y-auto py-3">
          {NAV_GROUPS.map((group: { title: string; items: { path: string; label: string; icon: typeof Gauge }[] }) => (
            <div key={group.title} className="mb-3">
              <p className="px-4 pb-1.5 pt-2 text-[9.5px] font-semibold uppercase tracking-[0.18em] text-dim">
                {group.title}
              </p>
              <ul className="space-y-0.5 px-2">
                {group.items.filter((item: { path: string; label: string; icon: typeof Gauge }) => {
                  // Masquer "Administration" pour les non-admins
                  if (item.path === "admin") {
                    const role = user?.role ?? "viewer";
                    return role === "super_admin" || role === "admin";
                  }
                  return true;
                }).map((item: { path: string; label: string; icon: typeof Gauge }) => {
                  const isActive =
                    item.path === section ||
                    (item.path === "" && section === "");
                  const Icon = item.icon;
                  return (
                    <li key={item.path || "overview"}>
                      <Link
                        to={item.path ? `/dashboard/${item.path}` : "/dashboard"}
                        className={cn(
                          "group flex items-center gap-2.5 rounded-md border border-transparent px-2.5 py-[7px] text-[12.5px] font-medium transition-colors",
                          isActive
                            ? "border-ok/25 bg-accent text-ink"
                            : "text-dim hover:bg-muted hover:text-ink",
                        )}
                      >
                        <Icon
                          className={cn(
                            "size-4",
                            isActive ? "text-ok" : "text-dim group-hover:text-ink",
                          )}
                        />
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}

          <div className="mt-2 border-t pt-3">
            <p className="px-4 pb-1.5 text-[9.5px] font-semibold uppercase tracking-[0.18em] text-dim">
              Connecteurs
            </p>
            <div className="space-y-1.5 px-4">
              {connectors.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-md border px-2.5 py-1.5 text-[11px]"
                >
                  <span className="font-semibold uppercase text-ink">
                    {c.provider === "okx" ? "OKX" : "Binance"}
                  </span>
                  <Pill tone="ok" pulse>
                    {c.pingMs} ms
                  </Pill>
                </div>
              ))}
            </div>
          </div>
        </nav>

        <div className="border-t p-3">
          <div className="flex items-center gap-2.5 rounded-md border bg-card px-2.5 py-2">
            <span className="flex size-7 items-center justify-center rounded bg-ink text-[11px] font-bold text-paper">
              {(user?.name ?? "U").slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11.5px] font-semibold text-ink">
                {user?.name ?? "Opérateur"}
              </p>
              <p
                className={cn(
                  "truncate text-[10px]",
                  user?.role === "super_admin" ? "text-ok font-semibold" : "text-dim",
                )}
              >
                <span className={cn(
                  "mr-1 inline-block rounded px-1 py-[1px] text-[9px] font-mono uppercase tracking-[0.08em]",
                  user?.role === "super_admin" && "border border-ok/30 bg-ok/10 text-ok",
                  user?.role === "admin" && "border border-ok/20 bg-ok/5 text-ok",
                  user?.role === "moderator" && "border border-warn/30 bg-warn/5 text-warn",
                  user?.role === "viewer" && "border border-dim/30 bg-muted text-dim",
                )}>
                  {user?.role === "super_admin" ? "SA" : user?.role === "admin" ? "ADM" : user?.role === "moderator" ? "MOD" : "VIEW"}
                </span>
                {user?.role ?? "viewer"}
              </p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              title="Déconnexion"
              className="rounded p-1 text-dim transition-colors hover:bg-danger/10 hover:text-danger"
            >
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* ---- Main ---- */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center gap-4 border-b bg-background/90 px-4 backdrop-blur md:px-6">
          <div className="md:hidden">
            <Logo small />
          </div>
          <div className="hidden items-center gap-1.5 text-[12px] text-dim md:flex">
            <span className="text-ok">~/</span>
            <span>dashboard</span>
            <span className="text-border">/</span>
            <span className="font-semibold text-ink">{active.label}</span>
            {settings?.emergencyStop && (
              <span className="ml-2 rounded bg-danger/15 px-2 py-0.5 text-[10px] font-bold uppercase text-danger animate-pulse">
                STOP URGENCE ACTIF
              </span>
            )}
          </div>

          {/* Mobile nav */}
          <nav className="flex flex-1 items-center gap-1 overflow-x-auto md:hidden">              {ALL_NAV.map((item: { path: string; label: string; icon: typeof Gauge }) => {
              const isActive = item.path === section;
              const Icon = item.icon;
              return (
                <Link
                  key={item.path || "overview"}
                  to={item.path ? `/dashboard/${item.path}` : "/dashboard"}
                  className={cn(
                    "flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-medium",
                    isActive
                      ? "border-ok/30 bg-accent text-ink"
                      : "border-transparent text-dim",
                  )}
                >
                  <Icon className={cn("size-3.5", isActive && "text-ok")} />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto hidden items-center gap-4 md:flex">
            {connectors.map((c) => (
              <span
                key={c.id}
                className="flex items-center gap-1.5 text-[11px] text-dim"
              >
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    c.status === "connected" ? "bg-ok" : "bg-warn",
                  )}
                />
                <span className="font-semibold uppercase text-ink">
                  {c.provider === "okx" ? "OKX" : "Binance"}
                </span>
              </span>
            ))}
            <Clock />
          </div>
        </header>

        {/* Status Bar */}
        <div className="border-b bg-muted/30 px-4 py-1.5 md:px-6">
          <div className="mx-auto flex max-w-[1200px] items-center gap-3 text-[10.5px]">
            {/* Source de données */}
            <span className={cn(
              "flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono font-semibold uppercase tracking-[0.06em]",
              dataSource === "live" && "border-ok/30 bg-ok/10 text-ok",
              dataSource === "demo" && "border-warn/30 bg-warn/5 text-warn",
            )}>
              <span className={cn(
                "size-1.5 rounded-full",
                dataSource === "live" ? "bg-ok" : "bg-warn",
              )} />
              {dataSource === "live" ? "LIVE" : "DEMO"}
            </span>

            {/* Fraîcheur des données */}
            <span className={cn(
              "flex items-center gap-1 text-dim",
              kpis.dataFreshness === "real" && "text-ok",
              kpis.dataFreshness === "stale" && "text-warn",
            )}>
              {kpis.dataFreshness === "real" ? "● données réelles" : "○ données estimées"}
            </span>

            {/* Dernière activité */}
            {kpis.lastSignalTime && (
              <span className="text-dim hidden sm:inline">
                dernier signal: {kpis.lastSignalTime}
              </span>
            )}

            <div className="flex-1" />

            {/* Risque */}
            <span className={cn(
              "hidden items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] lg:flex",
              kpis.riskLevel === "critical" && "border border-danger/30 bg-danger/10 text-danger",
              kpis.riskLevel === "high" && "border border-warn/30 bg-warn/5 text-warn",
              kpis.riskLevel === "medium" && "border border-dim/30 bg-muted text-dim",
              kpis.riskLevel === "low" && "border border-ok/20 bg-ok/5 text-ok",
            )}>
              RISK: {kpis.riskLevel.toUpperCase()}
            </span>

            {/* Positions */}
            <span className="hidden items-center gap-1 text-dim md:flex">
              <span className="text-ok">{kpis.longCount}L</span>
              <span className="text-dim">/</span>
              <span className="text-danger">{kpis.shortCount}S</span>
              {kpis.openPositions > 0 && ` · ${kpis.openPositions} pos.`}
            </span>
          </div>
        </div>

        {/* Content */}
        <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 md:px-6">
          {module}
        </main>

        <footer className="border-t px-6 py-3 text-[10.5px] text-dim">
          STRATOS v1.0.0 — simulation locale · les données affichées sont
          fictives · le trading automatique comporte des risques de perte en
          capital.
        </footer>
      </div>
    </div>
  );
}
