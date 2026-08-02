import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Pill } from "@/components/terminal/Pill";
import { EmptyState } from "@/components/terminal/EmptyState";
import { useSignals } from "@/hooks/use-business";
import { SEED_LOGS, type LogEntry } from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import { Hash, Search, Filter, ArrowDown, ArrowUp } from "lucide-react";
import { useMemo, useState } from "react";

function parseDirection(msg: string): "LONG" | "SHORT" | "all" {
  if (/\bLONG\b/.test(msg)) return "LONG";
  if (/\bSHORT\b/.test(msg)) return "SHORT";
  return "all";
}

function parsePair(msg: string): string {
  const m = msg.match(/([A-Z]+\/USDT)/);
  return m ? m[1] : "—";
}

function parsePrice(msg: string): string {
  const m = msg.match(/@\s*([\d,\.]+)/);
  return m ? m[1] : "—";
}

interface SignalEntry {
  id: string;
  ts: string;
  source: string;
  message: string;
  direction?: string;
  price?: number;
  confidence?: number;
}

export function SignalJournal() {
  const { signals: dbSignals, isLoading } = useSignals(100);
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [directionFilter, setDirectionFilter] = useState<"LONG" | "SHORT" | "all">("all");

  // Use DB signals when available, fallback to seed
  const entries = useMemo((): SignalEntry[] => {
    if (dbSignals.length > 0) {
      return dbSignals.map((s: any) => ({
        id: s._id,
        ts: new Date(s.timestamp).toLocaleTimeString("fr-FR", { hour12: false }),
        source: s.strategyId,
        message: `${s.direction} ${s.price} — ${s.reason}`,
        direction: s.direction,
        price: s.price,
        confidence: s.confidence,
      }));
    }
    return SEED_LOGS
      .filter((l) => l.level === "SIGNAL")
      .map((l, i) => ({ id: `seed-${i}`, ...l }));
  }, [dbSignals]);

  const sources = useMemo(() => {
    const set = new Set(entries.map((e) => e.source));
    return ["all", ...Array.from(set)];
  }, [entries]);

  const filtered = useMemo(() => {
    return entries.filter((e) => {
      if (sourceFilter !== "all" && e.source !== sourceFilter) return false;
      const dir = e.direction ?? parseDirection(e.message);
      if (directionFilter !== "all" && dir !== directionFilter) return false;
      if (search && !e.message.toLowerCase().includes(search.toLowerCase()) && !e.source.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [entries, search, sourceFilter, directionFilter]);

  const dataSource = dbSignals.length > 0 ? "live" : "seed";

  if (entries.length === 0 && !isLoading) {
    return (
      <EmptyState
        icon={<Hash className="size-6" />}
        title="Aucun signal"
        description="Les signaux de trading générés par vos stratégies apparaîtront ici. Connectez une clé API et activez des stratégies."
      />
    );
  }

  return (
    <div className="space-y-6">
      <SectionHeading
        marker="##"
        title="Signal journal"
        right={
          <span className="text-[10px] text-dim">
            {dataSource === "live" ? "données live" : "simulation"} · {entries.length} signaux · {filtered.length} affiché{filtered.length > 1 ? "s" : ""}
          </span>
        }
      />

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <Search className="size-3.5 text-dim" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher un signal…"
          className="w-48 rounded-md border bg-card px-2.5 py-1.5 text-[11.5px] text-ink placeholder:text-dim/50 focus:border-ok focus:outline-none"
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
                  ? d === "LONG"
                    ? "border-ok/30 bg-ok/10 text-ok"
                    : d === "SHORT"
                      ? "border-danger/30 bg-danger/10 text-danger"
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

        {/* Source */}
        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="rounded-md border bg-card px-2 py-1.5 text-[11px] text-ink focus:border-ok focus:outline-none"
        >
          {sources.map((s) => (
            <option key={s} value={s}>
              {s === "all" ? "Toutes les sources" : s}
            </option>
          ))}
        </select>
      </div>

      {/* Signal timeline */}
      <div className="relative">
        <div className="absolute left-[15px] top-0 bottom-0 w-px bg-border" />

        <div className="space-y-0">
          {filtered.map((entry) => {
            const dir = (entry.direction ?? parseDirection(entry.message)) as "LONG" | "SHORT" | "all";
            const pair = parsePair(entry.message);
            const price = entry.price?.toFixed(2) ?? parsePrice(entry.message);
            const isLong = dir === "LONG";

            return (
              <div key={entry.id} className="relative flex gap-4 py-3">
                <div
                  className={cn(
                    "relative z-10 mt-1 flex size-[11px] shrink-0 items-center justify-center rounded-full border-2",
                    isLong ? "border-ok bg-ok/20" : "border-danger bg-danger/20",
                  )}
                />

                <div className="min-w-0 flex-1 rounded-md border bg-card px-3.5 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {dir !== "all" && (
                      <Pill tone={isLong ? "ok" : "danger"}>
                        {isLong ? "▲ LONG" : "▼ SHORT"}
                      </Pill>
                    )}
                    <span className="font-mono text-[12px] font-bold text-ink">{pair}</span>
                    <span className="text-[11px] text-dim">@ {price}</span>
                    {entry.confidence !== undefined && entry.confidence > 0 && (
                      <span className="text-[10px] text-dim/60">
                        confiance: {(entry.confidence * 100).toFixed(0)}%
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 font-mono text-[11px] leading-relaxed text-dim">
                    {entry.message}
                  </p>
                  <div className="mt-1.5 flex items-center gap-2 text-[10px] text-dim/60">
                    <Pill>{entry.source}</Pill>
                    <span>{entry.ts}</span>
                  </div>
                </div>
              </div>
            );
          })}

          {filtered.length === 0 && (
            <div className="py-12 text-center text-[12px] text-dim">
              {isLoading ? "Chargement..." : "Aucun signal ne correspond aux filtres."}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
