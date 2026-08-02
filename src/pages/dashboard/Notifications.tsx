import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Pill } from "@/components/terminal/Pill";
import { EmptyState } from "@/components/terminal/EmptyState";
import {
  NOTIFICATIONS,
  type Notification,
  type AlertSeverity,
  type AlertCategory,
} from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import {
  Bell,
  AlertTriangle,
  AlertOctagon,
  Info,
  CheckCheck,
  Filter,
} from "lucide-react";
import { useMemo, useState } from "react";

const SEVERITY_CONFIG: Record<AlertSeverity, { icon: typeof Bell; color: string; label: string }> = {
  critical: { icon: AlertOctagon, color: "text-danger", label: "Critique" },
  warning: { icon: AlertTriangle, color: "text-warn", label: "Alerte" },
  info: { icon: Info, color: "text-ok", label: "Info" },
};

const CATEGORY_LABELS: Record<AlertCategory, string> = {
  risk: "Risque",
  execution: "Exécution",
  system: "Système",
  performance: "Performance",
};

export function Notifications() {
  const [severityFilter, setSeverityFilter] = useState<AlertSeverity | "all">("all");
  const [categoryFilter, setCategoryFilter] = useState<AlertCategory | "all">("all");
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);
  const [items, setItems] = useState<Notification[]>(NOTIFICATIONS);

  const filtered = useMemo(() => {
    return items.filter((n) => {
      if (severityFilter !== "all" && n.severity !== severityFilter) return false;
      if (categoryFilter !== "all" && n.category !== categoryFilter) return false;
      if (showUnreadOnly && n.read) return false;
      return true;
    });
  }, [items, severityFilter, categoryFilter, showUnreadOnly]);

  const unreadCount = items.filter((n) => !n.read).length;
  const criticalCount = items.filter((n) => n.severity === "critical" && !n.read).length;

  const markAllRead = () => {
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const markRead = (id: string) => {
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  if (items.length === 0) {
    return (
      <EmptyState
        icon={<Bell className="size-6" />}
        title="Aucune notification"
        description="Les alertes de risque, d'exécution et de système apparaîtront ici."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
      <SectionHeading
        marker="##"
        title="Notifications & alertes"
        right={
          <span className="text-[10px] text-dim">
            {unreadCount} non lue{unreadCount > 1 ? "s" : ""}{criticalCount > 0 ? ` · ${criticalCount} critique${criticalCount > 1 ? "s" : ""}` : ""}
          </span>
        }
      />
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={markAllRead}
            className="flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-[11px] font-medium text-dim transition-colors hover:bg-muted hover:text-ink"
          >
            <CheckCheck className="size-3.5" />
            Tout marquer lu
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <Filter className="size-3.5 text-dim" />

        {/* Severity */}
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setSeverityFilter("all")}
            className={cn(
              "rounded border px-2 py-1 text-[10.5px] font-medium transition-colors",
              severityFilter === "all" ? "border-ok/30 bg-accent text-ink" : "border-border text-dim hover:bg-muted",
            )}
          >
            Toutes
          </button>
          {(["critical", "warning", "info"] as AlertSeverity[]).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSeverityFilter(s)}
              className={cn(
                "rounded border px-2 py-1 text-[10.5px] font-medium transition-colors",
                severityFilter === s ? "border-ok/30 bg-accent text-ink" : "border-border text-dim hover:bg-muted",
              )}
            >
              {SEVERITY_CONFIG[s].label}
            </button>
          ))}
        </div>

        <span className="text-border">·</span>

        {/* Category */}
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setCategoryFilter("all")}
            className={cn(
              "rounded border px-2 py-1 text-[10.5px] font-medium transition-colors",
              categoryFilter === "all" ? "border-ok/30 bg-accent text-ink" : "border-border text-dim hover:bg-muted",
            )}
          >
            Tous
          </button>
          {(["risk", "execution", "system", "performance"] as AlertCategory[]).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategoryFilter(c)}
              className={cn(
                "rounded border px-2 py-1 text-[10.5px] font-medium transition-colors",
                categoryFilter === c ? "border-ok/30 bg-accent text-ink" : "border-border text-dim hover:bg-muted",
              )}
            >
              {CATEGORY_LABELS[c]}
            </button>
          ))}
        </div>

        <span className="text-border">·</span>

        <button
          type="button"
          onClick={() => setShowUnreadOnly(!showUnreadOnly)}
          className={cn(
            "rounded border px-2 py-1 text-[10.5px] font-medium transition-colors",
            showUnreadOnly ? "border-warn/30 bg-warn/10 text-warn" : "border-border text-dim hover:bg-muted",
          )}
        >
          Non lues ({unreadCount})
        </button>
      </div>

      {/* Alert list */}
      <div className="space-y-1">
        {filtered.map((n) => {
          const cfg = SEVERITY_CONFIG[n.severity];
          const Icon = cfg.icon;
          return (
            <button
              key={n.id}
              type="button"
              onClick={() => markRead(n.id)}
              className={cn(
                "flex w-full items-start gap-3 rounded-md border px-4 py-3 text-left transition-colors",
                n.read
                  ? "border-border bg-card/50 opacity-60"
                  : "border-border bg-card hover:bg-muted",
                !n.read && n.severity === "critical" && "border-danger/30",
                !n.read && n.severity === "warning" && "border-warn/30",
              )}
            >
              <Icon className={cn("mt-0.5 size-4 shrink-0", cfg.color)} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className={cn("text-[12px] font-semibold", n.read ? "text-dim" : "text-ink")}>
                    {n.title}
                  </span>
                  <Pill>{CATEGORY_LABELS[n.category]}</Pill>
                  {!n.read && (
                    <span className="size-1.5 rounded-full bg-ok" />
                  )}
                </div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-dim">{n.message}</p>
                <div className="mt-1 flex items-center gap-2 text-[10px] text-dim/60">
                  <span>{n.source}</span>
                  <span>·</span>
                  <span>{n.ts}</span>
                </div>
              </div>
            </button>
          );
        })}

        {filtered.length === 0 && (
          <div className="py-12 text-center text-[12px] text-dim">
            Aucune notification ne correspond aux filtres sélectionnés.
          </div>
        )}
      </div>
    </div>
  );
}
