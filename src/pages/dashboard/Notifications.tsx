import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Pill } from "@/components/terminal/Pill";
import { EmptyState } from "@/components/terminal/EmptyState";
import { useNotifications } from "@/hooks/use-business";
import {
  NOTIFICATIONS,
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

interface NotificationItem {
  id: string;
  ts: string;
  severity: AlertSeverity;
  category: AlertCategory;
  title: string;
  message: string;
  source: string;
  read: boolean;
}

export function Notifications() {
  const { notifications: dbNotifications, unreadCount: dbUnread, isLoading, markRead } = useNotifications(50);
  const [severityFilter, setSeverityFilter] = useState<AlertSeverity | "all">("all");
  const [categoryFilter, setCategoryFilter] = useState<AlertCategory | "all">("all");
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);

  // Use DB notifications when available, fallback to seed
  const items = useMemo((): NotificationItem[] => {
    if (dbNotifications.length > 0) {
      return dbNotifications.map((n: any) => ({
        id: n._id,
        ts: new Date(n.timestamp).toLocaleTimeString("fr-FR", { hour12: false }),
        severity: n.severity,
        category: n.category,
        title: n.title,
        message: n.message,
        source: n.source,
        read: n.read,
      }));
    }
    return NOTIFICATIONS.map((n) => ({ ...n }));
  }, [dbNotifications]);

  const filtered = useMemo(() => {
    return items.filter((n) => {
      if (severityFilter !== "all" && n.severity !== severityFilter) return false;
      if (categoryFilter !== "all" && n.category !== categoryFilter) return false;
      if (showUnreadOnly && n.read) return false;
      return true;
    });
  }, [items, severityFilter, categoryFilter, showUnreadOnly]);

  const unreadCount = dbNotifications.length > 0 ? dbUnread : items.filter((n) => !n.read).length;
  const criticalCount = items.filter((n) => n.severity === "critical" && !n.read).length;
  const dataSource = dbNotifications.length > 0 ? "live" : "seed";

  const handleMarkRead = async (id: string) => {
    if (dbNotifications.length > 0) {
      try {
        await markRead(id as any);
      } catch {}
    }
  };

  const handleMarkAllRead = async () => {
    if (dbNotifications.length > 0) {
      for (const n of items.filter((n) => !n.read)) {
        try {
          await markRead(n.id as any);
        } catch {}
      }
    }
  };

  if (items.length === 0 && !isLoading) {
    return (
      <EmptyState
        icon={<Bell className="size-6" />}
        title="Aucune notification"
        description="Les alertes de risque, d'exécution et de système apparaîtront ici. Connectez une clé API pour recevoir des alertes."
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
              {dataSource === "live" ? "données live" : "simulation"} · {unreadCount} non lue{unreadCount > 1 ? "s" : ""}{criticalCount > 0 ? ` · ${criticalCount} critique${criticalCount > 1 ? "s" : ""}` : ""}
            </span>
          }
        />
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={handleMarkAllRead}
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
              onClick={() => handleMarkRead(n.id)}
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
            {isLoading ? "Chargement..." : "Aucune notification ne correspond aux filtres sélectionnés."}
          </div>
        )}
      </div>
    </div>
  );
}
