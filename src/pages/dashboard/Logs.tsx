import { Pill, type PillTone } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Stat } from "@/components/terminal/Stat";
import { TermWindow } from "@/components/terminal/TermWindow";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLogs, useDeleteLogsBySession, useSignals } from "@/hooks/use-business";
import { useSession } from "@/hooks/use-session";
import { SEED_LOGS, type LogLevel } from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  AlertTriangle,
  Clock,
  ExternalLink,
  History,
  Layers,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

const LEVELS: string[] = ["INFO", "SIGNAL", "ORDER", "RISK", "ERROR"];

const LEVEL_STYLE: Record<string, { text: string; tone: PillTone }> = {
  INFO: { text: "text-dim", tone: "muted" },
  SIGNAL: { text: "text-ok", tone: "ok" },
  ORDER: { text: "text-ink", tone: "ink" },
  RISK: { text: "text-warn", tone: "warn" },
  ERROR: { text: "text-danger", tone: "danger" },
};

const EVENT_CATEGORY_LABEL: Record<string, string> = {
  order_sent: "Ordre envoyé",
  order_filled: "Ordre rempli",
  order_rejected: "Ordre rejeté",
  order_canceled: "Ordre annulé",
  api_error: "Erreur API",
  api_latency: "Latence API",
  risk_check: "Check risque",
  risk_violation: "Violation risque",
  signal_generated: "Signal généré",
  provider_disconnect: "Provider déconnecté",
  system_event: "Événement système",
};

export function Logs() {
  const { sessionId, regenerateSessionId } = useSession();
  const [sessionFilter, setSessionFilter] = useState("");
  const { logs: dbLogs, isLoading } = useLogs(undefined, 300, sessionFilter || undefined);
  const { signals } = useSignals(100);
  const deleteLogsBySession = useDeleteLogsBySession();
  const [deleting, setDeleting] = useState(false);
  const [paused, setPaused] = useState(false);
  const [level, setLevel] = useState<string>("ALL");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [q, setQ] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);

  const entries = useMemo(() => {
    if (dbLogs.length > 0) {
      return dbLogs.map((l: any, i: number) => ({
        id: l._id ?? i,
        timestamp: l.timestamp,
        ts: new Date(l.timestamp).toLocaleTimeString("fr-FR", { hour12: false }),
        level: l.level as LogLevel,
        source: l.source,
        message: l.message,
        linkedStrategyId: l.linkedStrategyId,
        linkedOrderId: l.linkedOrderId,
        provider: l.provider,
        latencyMs: l.latencyMs,
        retryCount: l.retryCount,
        errorCode: l.errorCode,
        eventCategory: l.eventCategory,
      }));
    }
    return SEED_LOGS.map((l, i) => ({
      ...l,
      id: i,
      timestamp: Date.now() - i * 60000,
      linkedStrategyId: undefined,
      linkedOrderId: l.source.includes("gw") ? `ORD-${(0x9f2100 + i).toString(16)}` : undefined,
      provider: l.source.includes("okx") ? "okx" : l.source.includes("binance") ? "binance" : undefined,
      latencyMs: l.level === "ORDER" ? 42 + Math.floor(Math.random() * 80) : undefined,
      retryCount: l.level === "ERROR" ? Math.floor(Math.random() * 3) : undefined,
      errorCode: l.level === "ERROR" ? "51008" : undefined,
      eventCategory: l.level === "SIGNAL" ? "signal_generated" : l.level === "ORDER" ? "order_sent" : l.level === "ERROR" ? "api_error" : l.level === "RISK" ? "risk_check" : "system_event",
    }));
  }, [dbLogs]);

  const categories = useMemo(() => ["all", ...Array.from(new Set(entries.map((e) => e.eventCategory).filter(Boolean)))], [entries]);

  const filtered = useMemo(() => {
    return entries.filter((e) => {
      const okLevel = level === "ALL" || e.level === level;
      const okCat = categoryFilter === "all" || e.eventCategory === categoryFilter;
      const okQuery = q.trim() === "" || e.source.toLowerCase().includes(q.toLowerCase()) || e.message.toLowerCase().includes(q.toLowerCase());
      return okLevel && okCat && okQuery;
    });
  }, [entries, level, categoryFilter, q]);

  useEffect(() => {
    if (!paused) {
      const box = boxRef.current;
      if (box) box.scrollTop = box.scrollHeight;
    }
  }, [filtered, paused]);

  // Stats
  // Session trading history — grouper les logs par sessionId pour avoir un résumé
  const sessionSummary = useMemo(() => {
    const sessions = new Map<string, {
      firstSeen: number;
      lastSeen: number;
      total: number;
      errors: number;
      signals: number;
      orders: number;
      riskEvents: number;
    }>();

    for (const e of entries) {
      const sid = (e as any).sessionId ?? "unknown";
      const existing = sessions.get(sid) ?? {
        firstSeen: e.timestamp,
        lastSeen: e.timestamp,
        total: 0, errors: 0, signals: 0, orders: 0, riskEvents: 0,
      };
      existing.total++;
      if (e.level === "ERROR") existing.errors++;
      else if (e.level === "SIGNAL") existing.signals++;
      else if (e.level === "ORDER") existing.orders++;
      else if (e.level === "RISK") existing.riskEvents++;
      existing.lastSeen = Math.max(existing.lastSeen, e.timestamp);
      existing.firstSeen = Math.min(existing.firstSeen, e.timestamp);
      sessions.set(sid, existing);
    }

    return Array.from(sessions.entries())
      .map(([sid, s]) => ({
        sessionId: sid,
        ...s,
        durationMin: Math.round((s.lastSeen - s.firstSeen) / 60000),
      }))
      .sort((a, b) => b.lastSeen - a.lastSeen);
  }, [entries]);

  const stats = useMemo(() => ({
    total: entries.length,
    errors: entries.filter((e) => e.level === "ERROR").length,
    riskEvents: entries.filter((e) => e.level === "RISK").length,
    avgLatency: entries.filter((e) => e.latencyMs).reduce((a, e) => a + (e.latencyMs ?? 0), 0) / Math.max(1, entries.filter((e) => e.latencyMs).length),
    retries: entries.reduce((a, e) => a + (e.retryCount ?? 0), 0),
  }), [entries]);

  const dataSource = dbLogs.length > 0 ? "live" : "seed";

  return (
    <div className="fade-up space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] text-dim">
            journal d&apos;exécution structuré · {dataSource === "live" ? "données live" : "simulation"}
          </p>
          <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
            Execution Logs
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Pill tone={dataSource === "live" ? "ok" : "warn"} pulse={dataSource === "live"}>
            {isLoading ? "chargement..." : `${filtered.length} événements`}
          </Pill>
          <Button variant="outline" size="sm" onClick={() => setPaused((p) => !p)} className="font-mono">
            {paused ? <Play className="size-3.5 text-ok" /> : <Pause className="size-3.5 text-warn" />}
            {paused ? "reprendre" : "pause"}
          </Button>
          <Input
            value={sessionFilter}
            onChange={(e) => setSessionFilter(e.target.value)}
            placeholder="Filtrer par sessionId…"
            className="h-8 w-40 font-mono text-[11px]"
          />
          {sessionFilter && (
            <Button 
              variant="outline" 
              size="sm" 
              className="font-mono text-[11px] text-danger"
              disabled={deleting}
              onClick={async () => {
                if (!confirm(`Supprimer tous les logs de la session "${sessionFilter}" ?`)) return;
                setDeleting(true);
                try {
                  const result = await deleteLogsBySession(sessionFilter);
                  toast.success(`${result.deleted} logs supprimés`);
                } catch (e: any) { toast.error(e.message); }
                finally { setDeleting(false); }
              }}
            >
              <Trash2 className="size-3.5" />
              {deleting ? "..." : "supprimer"}
            </Button>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Total" value={String(stats.total)} />
        <Stat label="Erreurs" value={String(stats.errors)} delta={stats.errors > 0 ? "⚠" : undefined} />
        <Stat label="Événements risque" value={String(stats.riskEvents)} />
        <Stat label="Latence moy." value={`${stats.avgLatency.toFixed(0)} ms`} hint="API gateway" />
        <Stat label="Retries" value={String(stats.retries)} delta={stats.retries > 0 ? "↻" : undefined} />
      </div>

      {/* Session active + historique */}
      {sessionSummary.length > 0 && (
        <div className="rounded-lg border border-border bg-card p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <History className="size-4 text-dim" />
              <span className="text-[12px] font-semibold text-ink">Historique des sessions de trading</span>
              <Pill tone="muted">{sessionSummary.length} session{sessionSummary.length > 1 ? "s" : ""}</Pill>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-dim font-mono">actuelle : {sessionId.slice(0, 12)}...</span>
              <Button 
                variant="outline" 
                size="sm" 
                className="font-mono text-[10px]"
                onClick={() => {
                  regenerateSessionId();
                  toast.success("Nouvelle session de trading créée");
                }}
              >
                <RefreshCw className="size-3" />
                nouvelle session
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-6">
            {sessionSummary.slice(0, 6).map((s) => (
              <button
                key={s.sessionId}
                type="button"
                onClick={() => setSessionFilter(sessionFilter === s.sessionId ? "" : s.sessionId)}
                className={cn(
                  "rounded-md border px-3 py-2 text-left transition-colors",
                  sessionFilter === s.sessionId
                    ? "border-ok/40 bg-accent"
                    : "border-border hover:border-ok/30 hover:bg-accent/50"
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-mono text-dim truncate max-w-[120px]">
                    {s.sessionId === "unknown" ? "(sans session)" : s.sessionId.slice(0, 8)}
                  </span>
                  {s.sessionId === sessionId && (
                    <span className="shrink-0 rounded-full size-1.5 bg-ok" />
                  )}
                </div>
                <div className="mt-1 flex items-center gap-2 text-[11px] text-ink">
                  <span className="font-semibold tabular-nums">{s.total}</span>
                  <span className="text-dim">évts</span>
                  {s.errors > 0 && (
                    <span className="text-danger font-semibold tabular-nums ml-auto">{s.errors} ✕</span>
                  )}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[9.5px] text-dim">
                  <Layers className="size-2.5" />
                  <span>{s.orders} ordres</span>
                  <span>·</span>
                  <span>{s.signals} signaux</span>
                </div>
                <div className="mt-0.5 text-[9px] text-dim">
                  {s.durationMin > 0 ? `${s.durationMin} min` : "< 1 min"}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {["ALL", ...LEVELS].map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setLevel(l)}
              className={cn(
                "rounded-md border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide transition-colors",
                level === l
                  ? "border-ok/40 bg-accent text-ink"
                  : "border-border bg-card text-dim hover:text-ink",
              )}
            >
              {l === "ALL" ? "all" : l.toLowerCase()}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-md border bg-card px-2 py-1.5 text-[11px] text-ink focus:border-ok focus:outline-none"
          >
            <option value="all">Toutes catégories</option>
            {categories.filter(Boolean).map((c) => (
              <option key={c} value={c}>{EVENT_CATEGORY_LABEL[c as string] ?? c}</option>
            ))}
          </select>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-dim" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="grep source ou message…"
              className="h-8 w-64 pl-8 font-mono text-[12px]"
            />
          </div>
        </div>
      </div>

      {/* Log Stream */}
      <TermWindow title="tail -f logs/execution.log" accent={dataSource === "live" ? "green" : "amber"}>
        <div ref={boxRef} className="max-h-[560px] overflow-y-auto bg-card">
          {filtered.map((e: any) => (
            <div
              key={e.id}
              className={cn(
                "flex gap-2.5 border-b border-border/40 px-3.5 py-1 text-[11.5px] leading-relaxed last:border-0 hover:bg-accent/40",
                e.level === "ERROR" && "bg-danger/5",
              )}
            >
              <span className="shrink-0 text-[10px] tabular-nums text-dim">{e.ts}</span>
              <span className={cn("w-[52px] shrink-0 font-bold uppercase", (LEVEL_STYLE[e.level] ?? LEVEL_STYLE["INFO"]).text)}>
                {e.level}
              </span>
              <span className="w-[168px] shrink-0 truncate text-dim">{e.source}</span>
              <span className="min-w-0 flex-1 text-ink">{e.message}</span>
              {/* Enriched columns */}
              {e.latencyMs !== undefined && (
                <span className="shrink-0 text-[10px] tabular-nums text-dim">
                  <Clock className="mr-0.5 inline size-3" />{e.latencyMs}ms
                </span>
              )}
              {e.retryCount !== undefined && e.retryCount > 0 && (
                <span className="shrink-0 text-[10px] tabular-nums text-warn">
                  <RotateCcw className="mr-0.5 inline size-3" />×{e.retryCount}
                </span>
              )}
              {e.errorCode && (
                <span className="shrink-0 text-[10px] tabular-nums text-danger">
                  <Zap className="mr-0.5 inline size-3" />{e.errorCode}
                </span>
              )}
              {e.linkedOrderId && (
                <span className="shrink-0 text-[10px] font-mono text-ok">
                  <ExternalLink className="mr-0.5 inline size-3" />{e.linkedOrderId}
                </span>
              )}
            </div>
          ))}
          {filtered.length === 0 && (
            <div className="px-3.5 py-8 text-center text-[12px] text-dim">
              {isLoading ? "Chargement des logs..." : "Aucun événement — connectez une clé API et synchronisez."}
            </div>
          )}
        </div>
      </TermWindow>

      {/* Diagnostics Summary */}
      {stats.errors > 0 && (
        <div className="flex items-center gap-3 rounded-lg border border-danger/40 bg-danger/10 px-4 py-3">
          <AlertTriangle className="size-5 shrink-0 text-danger" />
          <div>
            <p className="text-[12.5px] font-semibold text-danger">{stats.errors} erreur{stats.errors > 1 ? "s" : ""} détectée{stats.errors > 1 ? "s" : ""}</p>
            <p className="text-[11.5px] text-ink">
              Vérifiez les erreurs API et les rejets d&apos;ordres dans le stream ci-dessus.
              {stats.retries > 0 && ` ${stats.retries} tentative(s) de retry enregistrée(s).`}
            </p>
          </div>
        </div>
      )}

      <p className="text-[11px] text-dim">
        Chaque signal, ordre, alerte risque et erreur de passerelle est horodaté,
        structuré par catégorie d&apos;événement et rattaché à la stratégie source — base de l&apos;audit et de l&apos;amélioration continue.
      </p>
    </div>
  );
}
