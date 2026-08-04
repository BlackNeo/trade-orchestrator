import { Pill, type PillTone } from "@/components/terminal/Pill";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { LiveMarketProvider, useLiveTickers } from "@/hooks/use-live-tickers";
import { useOverview } from "@/hooks/use-overview";
import { cn } from "@/lib/utils";
import { CONNECTORS } from "@/lib/trading-data";
import {
  BarChart3,
  Bell,
  Bot,
  Gauge,
  Hash,
  Layers,
  LogOut,
  Map,
  Menu,
  PieChart,
  Plug,
  Receipt,
  ScrollText,
  Settings,
  Settings2,
  HelpCircle,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  TestTube2,
  Thermometer,
  Wrench,
  Workflow,
  X,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useState, lazy, Suspense, Component, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { useSession } from "@/hooks/use-session";
import { useIdleTimeout } from "@/hooks/use-idle-timeout";
import { useEmergencyStop, useSettings } from "@/hooks/use-business";
import { PAGE_MIN_ACCESS, canAccess, userMethodAccess } from "@/lib/access";

// Lazy-load all 19 dashboard modules for optimal code splitting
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
const IrcAdmin = lazy(() => import("./dashboard/IrcAdmin").then(m => ({ default: m.IrcAdmin })));
const Roadmap = lazy(() => import("./dashboard/Roadmap").then(m => ({ default: m.Roadmap })));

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

/**
 * Barrière d'erreur par module : un incident dans un module ne fait
 * jamais disparaître la console (menu + layout restent opérationnels).
 */
class ModuleErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.error("[STRATOS] Module crash:", error.message);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fade-up flex items-center justify-center py-16">
          <div className="max-w-md rounded-lg border border-danger/30 bg-danger/[0.04] p-8 text-center">
            <ShieldAlert className="mx-auto size-8 text-danger/60" />
            <p className="mt-3 text-[13px] font-semibold text-ink">Module indisponible</p>
            <p className="mt-1.5 text-[12px] leading-relaxed text-dim">
              Un incident d&apos;exécution a interrompu ce module. Le reste de la
              console reste opérationnel.
            </p>
            <Button
              size="sm"
              variant="outline"
              className="mt-4 font-mono"
              onClick={() => this.setState({ hasError: false })}
            >
              Réessayer
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/** Panneau affiché quand l'utilisateur n'a pas le niveau de méthode requis. */
function AccessDenied({ required }: { required: number }) {
  return (
    <div className="fade-up flex items-center justify-center py-16">
      <div className="max-w-md rounded-lg border border-warn/30 bg-warn/[0.04] p-8 text-center">
        <ShieldAlert className="mx-auto size-8 text-warn/50" />
        <p className="mt-3 text-[13px] font-semibold text-ink">Module verrouillé</p>
        <p className="mt-1.5 text-[12px] leading-relaxed text-dim">
          Ce module nécessite un niveau de méthode supérieur ou égal à{" "}
          <span className="font-mono font-semibold text-warn">{required}%</span>.
          Contactez un administrateur pour étendre votre accès.
        </p>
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
      { path: "roadmap", label: "Roadmap", icon: Map },
      { path: "readme", label: "Read.Me", icon: HelpCircle },
      { path: "settings", label: "Paramètres", icon: Settings },
      { path: "irc-admin", label: "Tests IRC (admin)", icon: Settings2 },
      { path: "admin", label: "Administration", icon: ShieldAlert },
    ],
  },
];

const ALL_NAV = NAV_GROUPS.flatMap((g) => g.items);

function useSection(): string {
  const location = useLocation();
  // Strip i18n prefix (en|es|fr) AND /dashboard prefix
  const rest = location.pathname
    .replace(/^\/(en|es|fr)\/dashboard\/?/, "")
    .replace(/^\/dashboard\/?/, "");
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
        TradeYogi
        <span className="text-dim font-medium">://v1.0</span>
      </span>
    </Link>
  );
}

export default function Dashboard() {
  // Le provider doit ENCADRER le composant qui consomme useLiveTickers :
  // un composant ne peut pas fournir son propre contexte.
  return (
    <LiveMarketProvider>
      <DashboardInner />
    </LiveMarketProvider>
  );
}

function DashboardInner() {
  const { user, signOut, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const section = useSection();
  // Preserve i18n prefix for navigation consistency
  const langPrefix = location.pathname.match(/^\/(en|es|fr)\//)?.[0] ?? "/";
  const { wsStatus, dominantProvider } = useLiveTickers();
  const { session, setActiveModule } = useSession();
  const emergencyStop = useEmergencyStop();
  const { settings } = useSettings();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Masquage UI (Phase 3) — % de méthode exposé pour l'utilisateur courant
  const role = (user?.role ?? "viewer") as string;
  const storedAccess = user?.methodAccess ?? undefined;
  // V3.4 — pendant le chargement de l'auth, on affiche tous les items
  // pour éviter un flash de menus masqués (role fallback "viewer" causait
  // un filtrage incorrect avant la résolution de l'auth).
  const viewSection = (min: number) => authLoading || canAccess(min, role, storedAccess);
  const methodAccessPct = userMethodAccess(role, storedAccess);

  const closeMobileMenu = useCallback(() => setMobileMenuOpen(false), []);

  useEffect(() => {
    if (section) setActiveModule(section);
  }, [section, setActiveModule]);

  useLayoutEffect(() => {
    if (!section && session.activeModule) {
      const age = Date.now() - session.lastVisit;
      if (age < 60 * 60 * 1000) {
        navigate(`${langPrefix}dashboard/${session.activeModule}`, { replace: true });
      }
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSignOut = async () => {
    await signOut();
    navigate("/");
  };

  // CES — session max 30 min sans activité, sinon relog automatique.
  // (30 min pour ne pas déconnecter en plein test pendant les micro-coupures.)
  const SESSION_IDLE_MS = 30 * 60 * 1000;
  const handleSessionTimeout = useCallback(async () => {
    await signOut();
    navigate("/auth?reason=timeout", { replace: true });
  }, [signOut, navigate]);
  const { remainingMs } = useIdleTimeout(SESSION_IDLE_MS, handleSessionTimeout);
  const sessionExpiring = remainingMs > 0 && remainingMs <= 30_000;

  const { dataSource, isDemo, kpis } = useOverview();
  const connectors = CONNECTORS.filter((c) => c.status === "connected");
  const active = ALL_NAV.find((n) => n.path === section) ?? ALL_NAV[0];

  // Route verrouillée ? (accès direct à une URL masquée)
  const sectionRequired = PAGE_MIN_ACCESS[section] ?? 0;
  const sectionLocked = section !== "" && !viewSection(sectionRequired);

  const module = sectionLocked ? (
    <AccessDenied required={sectionRequired} />
  ) : (
    <Suspense fallback={<ModuleFallback />}>          {(() => {
        switch (section) {
          case "providers": return <Providers />;
          case "strategies": return <Strategies />;
          case "positions": return <Positions />;
          case "orders": return <Orders />;
          case "portfolio": return <Portfolio />;
          case "backtests": return <Backtests />;
          case "analytics": return <Analytics />;
          case "risk": return <Risk />;
          case "signals": return <SignalJournal />;
          case "logs": return <Logs />;
          case "notifications": return <Notifications />;
          case "settings": return <SettingsModule />;
          case "irc-admin": return <IrcAdmin />;
          case "admin": return <Admin />;
          case "readme": return <Readme />;
          case "regime": return <RegimeDetector />;
          case "constants": return <ConstantsEngine />;
          case "maintenance": return <MaintenanceJob />;case "roadmap":
        return <Roadmap />;
      case "copilot":
        return <StrategyCopilot />;
      default: return <Overview />;
        }
      })()}
    </Suspense>
  );

  if (section !== "" && !ALL_NAV.some((n) => n.path === section)) {
    return <Navigate to={`${langPrefix}dashboard`} replace />;
  }

  // ---- Shared sidebar nav for both mobile (Sheet) and desktop (aside) ----
  const renderNav = (onItemClick?: () => void) => (
    <>
      <nav className="flex-1 overflow-y-auto py-3">
        {NAV_GROUPS.map((group) => (
          <div key={group.title} className="mb-3">
            <p className="px-4 pb-1.5 pt-2 text-[9.5px] font-semibold uppercase tracking-[0.18em] text-dim">
              {group.title}
            </p>
            <ul className="space-y-0.5 px-2">
              {group.items
                .filter((item) => viewSection(PAGE_MIN_ACCESS[item.path] ?? 20))
                .map((item) => {
                  const isActive = item.path === section || (item.path === "" && section === "");
                  const Icon = item.icon;
                  return (
                    <li key={item.path || "overview"}>
                      <Link
                        to={item.path ? `${langPrefix}dashboard/${item.path}` : `${langPrefix}dashboard`}
                        onClick={onItemClick}
                        className={cn(
                          "group flex items-center gap-2.5 rounded-md border border-transparent px-2.5 py-[9px] text-[12.5px] font-medium transition-colors",
                          isActive
                            ? "border-ok/25 bg-accent text-ink"
                            : "text-dim hover:bg-muted hover:text-ink",
                        )}
                      >
                        <Icon className={cn("size-4", isActive ? "text-ok" : "text-dim group-hover:text-ink")} />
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
              <div key={c.id} className="flex items-center justify-between rounded-md border px-2.5 py-1.5 text-[11px]">
                <span className="font-semibold uppercase text-ink">
                  {c.provider === "okx" ? "OKX" : "Binance"}
                </span>
                <Pill tone="ok" pulse>{c.pingMs} ms</Pill>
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
            <p className="truncate text-[11.5px] font-semibold text-ink">{user?.name ?? "Opérateur"}</p>
            <p className={cn("truncate text-[10px]", role === "god" || role === "super_admin" ? "text-ok font-semibold" : "text-dim")}>
              <span className={cn(
                "mr-1 inline-block rounded px-1 py-[1px] text-[9px] font-mono uppercase tracking-[0.08em]",
                role === "god" && "border border-danger/40 bg-danger/10 text-danger",
                role === "super_admin" && "border border-ok/30 bg-ok/10 text-ok",
                role === "master" && "border border-warn/40 bg-warn/10 text-warn",
                role === "admin" && "border border-ok/20 bg-ok/5 text-ok",
                role === "moderator" && "border border-warn/30 bg-warn/5 text-warn",
                role === "viewer" && "border border-dim/30 bg-muted text-dim",
              )}>
                {role === "god" ? "GOD" : role === "super_admin" ? "SA" : role === "master" ? "MST" : role === "admin" ? "ADM" : role === "moderator" ? "MOD" : "VIEW"}
              </span>
              {role} · {methodAccessPct}%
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
    </>
  );

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* CES — avertissement avant expiration de session (5 min inactivité) */}
      {sessionExpiring && (
        <div className="fixed inset-x-0 top-0 z-[60] border-b border-warn/40 bg-warn/10 px-4 py-2 text-center text-[11.5px] font-semibold text-warn backdrop-blur">
          Session expirera dans {Math.ceil(remainingMs / 1000)} s sans
          activité — utilisez la console pour rester connecté.
        </div>
      )}

      {/* ---- Mobile Sidebar (Sheet) ---- */}
      {mobileMenuOpen && (
        <>
          <div className="fixed inset-0 z-40 bg-black/40 md:hidden" onClick={closeMobileMenu} />
          <aside className="fixed inset-y-0 left-0 z-50 flex h-full w-[272px] flex-col border-r bg-sidebar shadow-xl md:hidden">
            <div className="flex h-14 items-center justify-between border-b px-4">
              <Logo />
              <button
                type="button"
                onClick={closeMobileMenu}
                className="rounded-md p-1.5 text-dim hover:bg-muted hover:text-ink"
                aria-label="Fermer le menu"
              >
                <X className="size-5" />
              </button>
            </div>
            {renderNav(closeMobileMenu)}
          </aside>
        </>
      )}

      {/* ---- Desktop Sidebar ---- */}
      <aside className="sticky top-0 hidden h-screen w-[236px] shrink-0 flex-col border-r bg-sidebar md:flex">
        <div className="flex h-14 items-center border-b px-4">
          <Logo />
        </div>
        {renderNav()}
      </aside>

      {/* ---- Main ---- */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-background/90 px-3 backdrop-blur md:gap-4 md:px-6">
          <button
            type="button"
            className="rounded-md p-1.5 text-dim hover:bg-muted hover:text-ink md:hidden"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Menu"
          >
            <Menu className="size-5" />
          </button>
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
                STOP
              </span>
            )}
          </div>
          <span className="flex-1 truncate text-[12px] font-semibold text-ink md:hidden">{active.label}</span>

          <div className="ml-auto flex items-center gap-2 md:gap-4">
            {connectors.map((c) => (
              <span key={c.id} className="flex items-center gap-1 text-[10px] text-dim md:text-[11px]">
                <span className={cn("size-1.5 rounded-full", c.status === "connected" ? "bg-ok" : "bg-warn")} />
                <span className="hidden font-semibold uppercase text-ink md:inline">
                  {c.provider === "okx" ? "OKX" : "Binance"}
                </span>
              </span>
            ))}
            <Clock />
          </div>
        </header>

        {/* Status Bar */}
        <div className="border-b bg-muted/30 px-3 py-1.5 md:px-6">
          <div className="flex w-full max-w-full items-center gap-2 overflow-x-auto text-[10px] md:gap-3 md:text-[10.5px]">
            <span className={cn(
              "flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono font-semibold uppercase tracking-[0.06em] md:gap-1.5 md:px-2",
              dataSource === "live" && "border-ok/30 bg-ok/10 text-ok",
              dataSource === "demo" && "border-warn/30 bg-warn/5 text-warn",
            )}>
              <span className={cn("size-1.5 rounded-full", dataSource === "live" ? "bg-ok" : "bg-warn")} />
              {dataSource === "live" ? "LIVE" : "PAPER"}
            </span>
            <span className={cn(
              "hidden shrink-0 items-center gap-1 text-dim sm:flex",
              kpis.dataFreshness === "real" && "text-ok",
              kpis.dataFreshness === "stale" && "text-warn",
            )}>
              {kpis.dataFreshness === "real" ? "● live" : "○ estimé"}
            </span>
            {wsStatus === "connected" && dominantProvider && (
              <span className="flex shrink-0 items-center gap-1 rounded-full border border-ok/20 bg-ok/5 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-ok">
                <span className="size-1.5 animate-pulse rounded-full bg-ok" />
                ws·{dominantProvider.toUpperCase()}
              </span>
            )}
            <div className="flex-1" />
            <span className={cn(
              "hidden shrink-0 items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] lg:flex",
              kpis.riskLevel === "critical" && "border border-danger/30 bg-danger/10 text-danger",
              kpis.riskLevel === "high" && "border border-warn/30 bg-warn/5 text-warn",
              kpis.riskLevel === "medium" && "border border-dim/30 bg-muted text-dim",
              kpis.riskLevel === "low" && "border border-ok/20 bg-ok/5 text-ok",
            )}>
              RISK: {kpis.riskLevel.toUpperCase()}
            </span>
            <span className="flex shrink-0 items-center gap-1 text-dim">
              <span className="text-ok">{kpis.longCount}L</span>
              <span className="hidden text-dim sm:inline">/</span>
              <span className="hidden text-danger sm:inline">{kpis.shortCount}S</span>
              {kpis.openPositions > 0 && <span className="hidden sm:inline">· {kpis.openPositions} pos.</span>}
            </span>
          </div>
        </div>

        {/* Content */}
        <main className="w-full max-w-full flex-1 px-3 py-4 md:px-6 md:py-6">
          <ModuleErrorBoundary>{module}</ModuleErrorBoundary>
        </main>

        <footer className="border-t px-3 py-3 text-[10px] text-dim md:px-6 md:text-[10.5px]">
          TradeYogi v1.0.0 — environnement paper · aucune position réelle depuis cet espace · le trading automatique comporte des risques de perte en capital.
        </footer>
      </div>
    </div>
  );
}
