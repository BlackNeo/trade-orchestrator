import { Pill, type PillTone } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Stat } from "@/components/terminal/Stat";
import { TermCell, TermHead, TermRow, TermTable } from "@/components/terminal/TermTable";
import { TermWindow } from "@/components/terminal/TermWindow";
import { EmptyState } from "@/components/terminal/EmptyState";
import { Input } from "@/components/ui/input";
import { useSignals } from "@/hooks/use-business";
import { SEED_LOGS } from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle,
  ExternalLink,
  Filter,
  Hash,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useMemo, useState } from "react";

const STATUS_TONE: Record<string, PillTone> = {
  pending: "warn",
  confirmed: "ok",
  rejected: "danger",
  executed: "ok",
  expired: "muted",
};

const STATUS_LABEL: Record<string, string> = {
  pending: "En attente",
  confirmed: "Confirmé",
  rejected: "Rejeté",
  executed: "Exécuté",
  expired: "Expiré",
};

const PERIODS = [
  { key: "all", label: "Tout" },
  { key: "1h", label: "1h" },
  { key: "4h", label: "4h" },
  { key: "24h", label: "24h" },
  { key: "7d", label: "7j" },
];

export function SignalJournal() {
  const { signals: dbSignals, isLoading } = useSignals(100);
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [directionFilter, setDirectionFilter] = useState<"LONG" | "SHORT" | "all">("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [periodFilter, setPeriodFilter] = useState("all");

  const entries = useMemo(() => {
    if (dbSignals.length > 0) {
      return dbSignals.map((s: any) => ({
        id: s._id,
        timestamp: s.timestamp,
        ts: new Date(s.timestamp).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
        date: new Date(s.timestamp).toLocaleDateString("fr-FR"),
        source: s.strategyId,
        direction: s.direction,
        price: s.price,
        confidence: s.confidence,
        reason: s.reason,
        confirmed: s.confirmed,
        validated: s.validated,
        executionStatus: s.executionStatus ?? "pending",
        linkedOrderId: s.linkedOrderId,
        linkedPositionId: s.linkedPositionId,
        rejectionReason: s.rejectionReason,
      }));
    }
    // Fallback to seed
    return SEED_LOGS.filter((l) => l.level === "SIGNAL").map((l, i) => {
      const dir = /\bLONG\b/.test(l.message) ? "LONG" : /\bSHORT\b/.test(l.message) ? "SHORT" : "NONE";
      const priceMatch = l.message.match(/@\s*([\d,.]+)/);
      return {
        id: `seed-${i}`,
        timestamp: Date.now() - i * 300000,
        ts: l.ts.split(" ")[1] ?? l.ts,
        date: l.ts.split(" ")[0] ?? "",
        source: l.source,
        direction: dir,
        price: priceMatch ? parseFloat(priceMatch[1].replace(",", "")) : 0,
        confidence: 0.6 + Math.random() * 0.3,
        reason: l.message,
        confirmed: i % 3 !== 0,
        validated: i % 3 !== 0,
        executionStatus: i % 5 === 0 ? "rejected" : i % 3 === 0 ? "pending" : "executed",
        linkedOrderId: i % 3 !== 0 ? `ORD-${(0x9f2100 + i).toString(16)}` : undefined,
        linkedPositionId: undefined,
        rejectionReason: i % 5 === 0 ? "Marge insuffisante" : undefined,
      };
    });
  }, [dbSignals]);

  const sources = useMemo(() => ["all", ...Array.from(new Set(entries.map((e) => e.source)))], [entries]);

  // Period filter
  const now = Date.now();
  const periodMs: Record<string, number> = { "1h": 3600000, "4h": 14400000, "24h": 86400000, "7d": 604800000 };

  const filtered = useMemo(() => {
    return entries.filter((e) => {
      if (sourceFilter !== "all" && e.source !== sourceFilter) return false;
      if (directionFilter !== "all" && e.direction !== directionFilter) return false;
      if (statusFilter !== "all" && e.executionStatus !== statusFilter) return false;
      if (periodFilter !== "all" && e.timestamp < now - (periodMs[periodFilter] ?? 0)) return false;
      if (search && !e.reason.toLowerCase().includes(search.toLowerCase()) && !e.source.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [entries, sourceFilter, directionFilter, statusFilter, periodFilter, search, now]);

  // Stats
  const stats = useMemo(() => ({
    total: entries.length,
    confirmed: entries.filter((e) => e.confirmed).length,
    rejected: entries.filter((e) => e.executionStatus === "rejected").length,
    pending: entries.filter((e) => e.executionStatus === "pending").length,
    executed: entries.filter((e) => e.executionStatus === "executed").length,
  }), [entries]);

  if (entries.length === 0 && !isLoading) {
    return (
      <EmptyState
        icon={<Hash className="size-6" />}
        title="Aucun signal"
        description="Les signaux de trading générés par vos stratégies apparaîtront ici."
      />
    );
  }

  return (
    <div className="fade-up space-y-6">
      <div>
        <p className="text-[11px] text-dim">
          signaux bruts &amp; validés · piste d&apos;audit complète
        </p>
        <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
          Signal Journal
        </h1>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Total signaux" value={String(stats.total)} />
        <Stat label="Confirmés" value={String(stats.confirmed)} hint={`${entries.length > 0 ? ((stats.confirmed / entries.length) * 100).toFixed(0) : 0}%`} />
        <Stat label="Exécutés" value={String(stats.executed)} />
        <Stat label="Rejetés" value={String(stats.rejected)} delta={stats.rejected > 0 ? "⚠" : undefined} />
        <Stat label="En attente" value={String(stats.pending)} />
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <Search className="size-3.5 text-dim" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher un signal…"
          className="h-8 w-56 font-mono text-[11px]"
        />
        <span className="text-border">·</span>
        <Filter className="size-3.5 text-dim" />

        {/* Direction */}
        <div className="flex gap-1">
          {(["all", "LONG", "SHORT"] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDirectionFilter(d)}
              className={cn(
                "flex items-center gap-1 rounded border px-2 py-1 text-[10.5px] font-medium transition-colors",
                directionFilter === d
                  ? d === "LONG" ? "border-ok/30 bg-ok/10 text-ok"
                    : d === "SHORT" ? "border-danger/30 bg-danger/10 text-danger"
                    : "border-ok/30 bg-accent text-ink"
                  : "border-border text-dim hover:bg-muted",
              )}
            >
              {d === "LONG" && <ArrowUp className="size-3" />}
              {d === "SHORT" && <ArrowDown className="size-3" />}
              {d === "all" ? "Tous" : d}
            </button>
          ))}
        </div>

        <span className="text-border">·</span>

        {/* Status */}
        <div className="flex gap-1">
          {["all", "pending", "confirmed", "rejected", "executed"].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={cn(
                "rounded border px-2 py-1 text-[10.5px] font-medium transition-colors",
                statusFilter === s ? "border-ok/30 bg-accent text-ink" : "border-border text-dim hover:bg-muted",
              )}
            >
              {s === "all" ? "Tous" : STATUS_LABEL[s] ?? s}
            </button>
          ))}
        </div>

        <span className="text-border">·</span>

        {/* Period */}
        <div className="flex gap-1">
          {PERIODS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setPeriodFilter(p.key)}
              className={cn(
                "rounded border px-2 py-1 text-[10.5px] font-medium transition-colors",
                periodFilter === p.key ? "border-ok/30 bg-accent text-ink" : "border-border text-dim hover:bg-muted",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>

        <span className="text-border">·</span>

        {/* Source */}
        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="rounded-md border bg-card px-2 py-1.5 text-[11px] text-ink focus:border-ok focus:outline-none"
        >
          {sources.map((s) => (
            <option key={s} value={s}>{s === "all" ? "Toutes les sources" : s}</option>
          ))}
        </select>
      </div>

      {/* Signals Table */}
      <TermTable
        head={
          <>
            <TermHead>Heure</TermHead>
            <TermHead>Source</TermHead>
            <TermHead>Direction</TermHead>
            <TermHead>Paire</TermHead>
            <TermHead className="text-right">Prix</TermHead>
            <TermHead className="text-right">Confiance</TermHead>
            <TermHead>Statut</TermHead>
            <TermHead>Raison</TermHead>
            <TermHead className="text-right">Ordre</TermHead>
          </>
        }
      >
        {filtered.map((e) => {
          const isLong = e.direction === "LONG";
          const pairMatch = e.reason.match(/([A-Z]+\/USDT)/);
          const pair = pairMatch ? pairMatch[1] : "—";
          return (
            <TermRow key={e.id}>
              <TermCell className="text-dim text-[11px]">{e.ts}</TermCell>
              <TermCell>
                <Pill className="text-[9px]">{e.source}</Pill>
              </TermCell>
              <TermCell>
                <span className={cn("flex items-center gap-1 text-[11px] font-semibold", isLong ? "text-ok" : "text-danger")}>
                  {isLong ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}
                  {e.direction}
                </span>
              </TermCell>
              <TermCell className="font-mono text-[11px] text-ink">{pair}</TermCell>
              <TermCell className="text-right font-mono text-[11px]">
                {e.price > 0 ? e.price.toLocaleString("fr-FR", { minimumFractionDigits: 2 }) : "—"}
              </TermCell>
              <TermCell className="text-right text-[11px]">
                {e.confidence > 0 ? (
                  <span className={cn("font-semibold", e.confidence >= 0.7 ? "text-ok" : e.confidence >= 0.5 ? "text-warn" : "text-danger")}>
                    {(e.confidence * 100).toFixed(0)}%
                  </span>
                ) : "—"}
              </TermCell>
              <TermCell>
                <div className="flex items-center gap-1">
                  {e.executionStatus === "confirmed" || e.executionStatus === "executed" ? (
                    <ShieldCheck className="size-3 text-ok" />
                  ) : e.executionStatus === "rejected" ? (
                    <ShieldAlert className="size-3 text-danger" />
                  ) : (
                    <span className="size-3" />
                  )}
                  <Pill tone={STATUS_TONE[e.executionStatus] ?? "muted"} className="text-[9px]">
                    {STATUS_LABEL[e.executionStatus] ?? e.executionStatus}
                  </Pill>
                </div>
              </TermCell>
              <TermCell className="max-w-[200px] truncate text-[10.5px] text-dim">
                {e.rejectionReason ? (
                  <span className="text-danger">{e.rejectionReason}</span>
                ) : (
                  e.reason
                )}
              </TermCell>
              <TermCell className="text-right text-[11px]">
                {e.linkedOrderId ? (
                  <span className="flex items-center justify-end gap-1 font-mono text-ok">
                    <ExternalLink className="size-3" />
                    {e.linkedOrderId}
                  </span>
                ) : (
                  <span className="text-dim">—</span>
                )}
              </TermCell>
            </TermRow>
          );
        })}
        {filtered.length === 0 && (
          <TermRow className="hover:bg-transparent">
            <TermCell colSpan={9} className="py-8 text-center text-dim">
              {isLoading ? "Chargement..." : "Aucun signal ne correspond aux filtres."}
            </TermCell>
          </TermRow>
        )}
      </TermTable>

      {/* Raw vs Validated Summary */}
      <div className="grid gap-6 lg:grid-cols-2">
        <TermWindow title="signals://brut vs validé">
          <div className="divide-y divide-border/60">
            <div className="flex items-center justify-between px-3.5 py-2.5">
              <span className="text-[11.5px] font-semibold text-ink">Signaux bruts générés</span>
              <span className="text-[13px] font-bold tabular-nums text-ink">{stats.total}</span>
            </div>
            <div className="flex items-center justify-between px-3.5 py-2.5">
              <span className="text-[11.5px] font-semibold text-ink">Validés (passed risk gate)</span>
              <span className="text-[13px] font-bold tabular-nums text-ok">{stats.confirmed}</span>
            </div>
            <div className="flex items-center justify-between px-3.5 py-2.5">
              <span className="text-[11.5px] font-semibold text-ink">Rejetés (risk violation)</span>
              <span className="text-[13px] font-bold tabular-nums text-danger">{stats.rejected}</span>
            </div>
            <div className="flex items-center justify-between px-3.5 py-2.5">
              <span className="text-[11.5px] font-semibold text-ink">En attente d&apos;exécution</span>
              <span className="text-[13px] font-bold tabular-nums text-warn">{stats.pending}</span>
            </div>
          </div>
          <div className="border-t bg-muted/40 px-3.5 py-2.5 text-[10.5px] text-dim">
            Tous les signaux sont journalisés avant et après validation pour traçabilité complète.
          </div>
        </TermWindow>

        <TermWindow title="signals://méthode" accent="amber">
          <ul className="space-y-2.5 px-3.5 py-3 text-[11.5px] leading-relaxed">
            <li className="flex gap-2">
              <span className="text-ok">1.</span>
              <span>Le moteur de stratégie génère un signal brut (direction, prix, raison, confiance).</span>
            </li>
            <li className="flex gap-2">
              <span className="text-ok">2.</span>
              <span>Le risk engine valide : exposition, taille, levier, fenêtre, volatilité.</span>
            </li>
            <li className="flex gap-2">
              <span className="text-ok">3.</span>
              <span>Si validé → l&apos;ordre est envoyé à l&apos;exchange et le signal est confirmé.</span>
            </li>
            <li className="flex gap-2">
              <span className="text-danger">4.</span>
              <span>Si rejeté → le signal est marqué rejeté avec la raison (ex: marge insuffisante).</span>
            </li>
            <li className="flex gap-2">
              <span className="text-warn">5.</span>
              <span>L&apos;ordre et la position liée sont référencés pour audit complet.</span>
            </li>
          </ul>
        </TermWindow>
      </div>
    </div>
  );
}
