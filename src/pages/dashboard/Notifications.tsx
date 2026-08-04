import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Pill } from "@/components/terminal/Pill";
import { Stat } from "@/components/terminal/Stat";
import { EmptyState } from "@/components/terminal/EmptyState";
import { useNotifications } from "@/hooks/use-business";
import {
  NOTIFICATIONS,
  type AlertSeverity,
  type AlertCategory,
} from "@/lib/trading-data";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  AlertOctagon,
  Bell,
  CheckCheck,
  CheckCircle,
  Clock,
  Filter,
  Info,
  Link,
  Wifi,
  WifiOff,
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

// Extended event types for the notification engine
const EVENT_TYPES = [
  { key: "provider_disconnect", label: "Provider déconnecté", severity: "critical" as const, category: "system" as const },
  { key: "order_rejected", label: "Ordre rejeté", severity: "critical" as const, category: "execution" as const },
  { key: "daily_loss", label: "Perte journalière atteinte", severity: "critical" as const, category: "risk" as const },
  { key: "drawdown", label: "Drawdown excessif", severity: "critical" as const, category: "risk" as const },
  { key: "exposure", label: "Dépassement d'exposition", severity: "warning" as const, category: "risk" as const },
  { key: "strategy_stopped", label: "Stratégie arrêtée", severity: "warning" as const, category: "performance" as const },
  { key: "data_anomaly", label: "Anomalie de données", severity: "warning" as const, category: "system" as const },
  { key: "latency", label: "Latence anormale", severity: "warning" as const, category: "system" as const },
  { key: "paper_end", label: "Paper trading terminé", severity: "info" as const, category: "execution" as const },
  { key: "action_success", label: "Action critique réussie", severity: "info" as const, category: "execution" as const },
];

interface NotificationItem {
  id: string;
  ts: string;
  timestamp: number;
  severity: AlertSeverity;
  category: AlertCategory;
  title: string;
  message: string;
  source: string;
  read: boolean;
  actionable?: boolean;
}

export function Notifications() {
  const { notifications: dbNotifications, unreadCount: dbUnread, isLoading, markRead } = useNotifications(50);
  const markAllNotifications = useMutation(api.strategy.ircActions.markAllNotificationsRead);
  const [severityFilter, setSeverityFilter] = useState<AlertSeverity | "all">("all");
  const [categoryFilter, setCategoryFilter] = useState<AlertCategory | "all">("all");
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);

  const items = useMemo((): NotificationItem[] => {
    if (dbNotifications.length > 0) {
      return dbNotifications.map((n: any) => ({
        id: n._id,
        ts: new Date(n.timestamp).toLocaleTimeString("fr-FR", { hour12: false }),
        timestamp: n.timestamp,
        severity: n.severity,
        category: n.category,
        title: n.title,
        message: n.message,
        source: n.source,
        read: n.read,
      }));
    }
    return NOTIFICATIONS.map((n) => ({
      ...n,
      timestamp: Date.now(),
    }));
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
  const warningCount = items.filter((n) => n.severity === "warning" && !n.read).length;
  const dataSource = dbNotifications.length > 0 ? "live" : "seed";

  const handleMarkRead = async (id: string) => {
    if (dbNotifications.length > 0) {
      try { await markRead(id as any); } catch {}
    }
  };

  const handleMarkAllRead = async () => {
    if (dbNotifications.length > 0) {
      try {
        await markAllNotifications({ category: categoryFilter === "all" ? undefined : categoryFilter });
      } catch {
        // Fallback : appel individuel par notification.
        for (const n of items.filter((n) => !n.read)) {
          try { await markRead(n.id as any); } catch {}
        }
      }
    }
  };

  if (items.length === 0 && !isLoading) {
    return (
      <EmptyState
        icon={<Bell className="size-6" />}
        title="Aucune notification"
        description="Les alertes de risque, d'exécution et de système apparaîtront ici."
      />
    );
  }

  return (
    <div className="fade-up space-y-6">
      <div>
        <p className="text-[11px] text-dim">
          moteur d&apos;alertes · {dataSource === "live" ? "données live" : "simulation"}
        </p>
        <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
          Notifications &amp; Alerts
        </h1>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Total" value={String(items.length)} />
        <Stat label="Non lues" value={String(unreadCount)} delta={unreadCount > 0 ? "●" : undefined} />
        <Stat label="Critiques" value={String(criticalCount)} delta={criticalCount > 0 ? "⚠" : undefined} />
        <Stat label="Alertes" value={String(warningCount)} />
        <Stat label="Catégories" value="4" hint="risque / exec / système / perf" />
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <Filter className="size-3.5 text-dim" />
        <div className="flex gap-1">
          <button type="button" onClick={() => setSeverityFilter("all")} className={cn("rounded border px-2 py-1 text-[10.5px] font-medium transition-colors", severityFilter === "all" ? "border-ok/30 bg-accent text-ink" : "border-border text-dim hover:bg-muted")}>
            Toutes
          </button>
          {(["critical", "warning", "info"] as AlertSeverity[]).map((s) => (
            <button key={s} type="button" onClick={() => setSeverityFilter(s)} className={cn("rounded border px-2 py-1 text-[10.5px] font-medium transition-colors", severityFilter === s ? "border-ok/30 bg-accent text-ink" : "border-border text-dim hover:bg-muted")}>
              {SEVERITY_CONFIG[s].label}
            </button>
          ))}
        </div>
        <span className="text-border">·</span>
        <div className="flex gap-1">
          <button type="button" onClick={() => setCategoryFilter("all")} className={cn("rounded border px-2 py-1 text-[10.5px] font-medium transition-colors", categoryFilter === "all" ? "border-ok/30 bg-accent text-ink" : "border-border text-dim hover:bg-muted")}>
            Tous
          </button>
          {(["risk", "execution", "system", "performance"] as AlertCategory[]).map((c) => (
            <button key={c} type="button" onClick={() => setCategoryFilter(c)} className={cn("rounded border px-2 py-1 text-[10.5px] font-medium transition-colors", categoryFilter === c ? "border-ok/30 bg-accent text-ink" : "border-border text-dim hover:bg-muted")}>
              {CATEGORY_LABELS[c]}
            </button>
          ))}
        </div>
        <span className="text-border">·</span>
        <button type="button" onClick={() => setShowUnreadOnly(!showUnreadOnly)} className={cn("rounded border px-2 py-1 text-[10.5px] font-medium transition-colors", showUnreadOnly ? "border-warn/30 bg-warn/10 text-warn" : "border-border text-dim hover:bg-muted")}>
          Non lues ({unreadCount})
        </button>
        {unreadCount > 0 && (
          <button type="button" onClick={handleMarkAllRead} className="flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[10.5px] font-medium text-dim transition-colors hover:bg-muted hover:text-ink">
            <CheckCheck className="size-3" />
            Tout marquer lu
          </button>
        )}
      </div>

      {/* Alert List */}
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
                n.read ? "border-border bg-card/50 opacity-60" : "border-border bg-card hover:bg-muted",
                !n.read && n.severity === "critical" && "border-danger/30",
                !n.read && n.severity === "warning" && "border-warn/30",
              )}
            >
              <Icon className={cn("mt-0.5 size-4 shrink-0", cfg.color)} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className={cn("text-[12px] font-semibold", n.read ? "text-dim" : "text-ink")}>{n.title}</span>
                  <Pill>{CATEGORY_LABELS[n.category]}</Pill>
                  {!n.read && <span className="size-1.5 rounded-full bg-ok" />}
                </div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-dim">{n.message}</p>
                <div className="mt-1 flex items-center gap-2 text-[10px] text-dim/60">
                  <span>{n.source}</span>
                  <span>·</span>
                  <Clock className="size-3" />
                  <span>{n.ts}</span>
                </div>
              </div>
            </button>
          );
        })}
        {filtered.length === 0 && (
          <div className="py-12 text-center text-[12px] text-dim">
            {isLoading ? "Chargement..." : "Aucune notification ne correspond aux filtres."}
          </div>
        )}
      </div>

      {/* Event Types Reference */}
      <SectionHeading marker="##" title="Types d&apos;événements notifiés" />
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        {EVENT_TYPES.map((et) => (
          <div key={et.key} className="rounded-md border bg-card p-2.5">
            <div className="flex items-center gap-1.5">
              <Pill tone={et.severity === "critical" ? "danger" : et.severity === "warning" ? "warn" : "ok"} className="text-[8px]">
                {et.severity}
              </Pill>
              <span className="text-[10px] font-semibold text-ink">{et.label}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
