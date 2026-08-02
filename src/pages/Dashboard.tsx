import { Pill } from "@/components/terminal/Pill";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { CONNECTORS } from "@/lib/trading-data";
import {
  BarChart3,
  Gauge,
  Layers,
  LogOut,
  Receipt,
  ScrollText,
  Settings,
  Shield,
  Workflow,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { Analytics } from "./dashboard/Analytics";
import { Logs } from "./dashboard/Logs";
import { Orders } from "./dashboard/Orders";
import { Overview } from "./dashboard/Overview";
import { Positions } from "./dashboard/Positions";
import { Risk } from "./dashboard/Risk";
import { SettingsModule } from "./dashboard/SettingsModule";
import { Strategies } from "./dashboard/Strategies";

const NAV = [
  { path: "", label: "Vue d'ensemble", icon: Gauge },
  { path: "strategies", label: "Stratégies", icon: Workflow },
  { path: "positions", label: "Positions", icon: Layers },
  { path: "orders", label: "Ordres", icon: Receipt },
  { path: "risk", label: "Risk cockpit", icon: Shield },
  { path: "analytics", label: "Analytics", icon: BarChart3 },
  { path: "logs", label: "Journal", icon: ScrollText },
  { path: "settings", label: "Paramètres", icon: Settings },
] as const;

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

  const handleSignOut = async () => {
    await signOut();
    navigate("/");
  };

  const connectors = CONNECTORS.filter((c) => c.status === "connected");
  const active = NAV.find((n) => n.path === section) ?? NAV[0];

  const module = (() => {
    switch (section) {
      case "strategies":
        return <Strategies />;
      case "positions":
        return <Positions />;
      case "orders":
        return <Orders />;
      case "risk":
        return <Risk />;
      case "analytics":
        return <Analytics />;
      case "logs":
        return <Logs />;
      case "settings":
        return <SettingsModule />;
      default:
        return <Overview />;
    }
  })();

  if (section !== "" && !NAV.some((n) => n.path === section)) {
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
          <p className="px-4 pb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-dim">
            Console
          </p>
          <ul className="space-y-0.5 px-2">
            {NAV.map((item) => {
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
                    {item.path === "" && section === "" && (
                      <span className="ml-auto size-1 rounded-full bg-ok" />
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>

          <p className="px-4 pb-2 pt-6 text-[10px] font-semibold uppercase tracking-[0.16em] text-dim">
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
                  user?.role === "super_admin" ? "text-ok" : "text-dim",
                )}
              >
                rôle: {user?.role ?? "user"}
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
          </div>

          {/* Mobile nav */}
          <nav className="flex flex-1 items-center gap-1 overflow-x-auto md:hidden">
            {NAV.map((item) => {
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
                  <Icon
                    className={cn("size-3.5", isActive && "text-ok")}
                  />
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
