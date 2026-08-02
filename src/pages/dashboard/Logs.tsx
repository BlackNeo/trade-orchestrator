import { Pill, type PillTone } from "@/components/terminal/Pill";
import { TermWindow } from "@/components/terminal/TermWindow";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLogs } from "@/hooks/use-business";
import { SEED_LOGS, type LogLevel } from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import { Pause, Play, RefreshCw, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

const LEVELS: string[] = ["INFO", "SIGNAL", "ORDER", "RISK", "ERROR"];

const LEVEL_STYLE: Record<string, { text: string; tone: PillTone }> = {
  INFO: { text: "text-dim", tone: "muted" },
  SIGNAL: { text: "text-ok", tone: "ok" },
  ORDER: { text: "text-ink", tone: "ink" },
  RISK: { text: "text-warn", tone: "warn" },
  ERROR: { text: "text-danger", tone: "danger" },
};

export function Logs() {
  const { logs: dbLogs, isLoading } = useLogs(undefined, 200);
  const [paused, setPaused] = useState(false);
  const [level, setLevel] = useState<string>("ALL");
  const [q, setQ] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);

  // Use DB logs when available, fallback to seed
  const entries = useMemo(() => {
    if (dbLogs.length > 0) {
      return dbLogs.map((l: any, i: number) => ({
        id: l._id ?? i,
        ts: new Date(l.timestamp).toLocaleTimeString("fr-FR", { hour12: false }),
        level: l.level as LogLevel,
        source: l.source,
        message: l.message,
      }));
    }
    return SEED_LOGS.map((l, i) => ({ ...l, id: i }));
  }, [dbLogs]);

  const filtered = useMemo(() => {
    return entries.filter((e: any) => {
      const okLevel = level === "ALL" || e.level === level;
      const okQuery =
        q.trim() === "" ||
        e.source.toLowerCase().includes(q.toLowerCase()) ||
        e.message.toLowerCase().includes(q.toLowerCase());
      return okLevel && okQuery;
    });
  }, [entries, level, q]);

  useEffect(() => {
    const box = boxRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [filtered]);

  const dataSource = dbLogs.length > 0 ? "live" : "seed";

  return (
    <div className="fade-up space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] text-dim">
            journal d&apos;exécution · {dataSource === "live" ? "données live" : "simulation"}
          </p>
          <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
            Journal
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Pill tone={dataSource === "live" ? "ok" : "warn"} pulse={dataSource === "live"}>
            {isLoading ? "chargement..." : `${filtered.length} événements`}
          </Pill>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPaused((p) => !p)}
            className="font-mono"
          >
            {paused ? (
              <Play className="size-3.5 text-ok" />
            ) : (
              <Pause className="size-3.5 text-warn" />
            )}
            {paused ? "reprendre" : "pause"}
          </Button>
        </div>
      </div>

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

      <TermWindow title="tail -f logs/execution.log" accent={dataSource === "live" ? "green" : "amber"}>
        <div
          ref={boxRef}
          className="max-h-[560px] overflow-y-auto bg-card"
        >
          {filtered.map((e: any) => (
            <div
              key={e.id}
              className="flex gap-2.5 border-b border-border/40 px-3.5 py-1 text-[11.5px] leading-relaxed last:border-0 hover:bg-accent/40"
            >
              <span className="shrink-0 text-[10px] tabular-nums text-dim">
                {e.ts}
              </span>
              <span
                className={cn(
                  "w-[52px] shrink-0 font-bold uppercase",
                  (LEVEL_STYLE[e.level] ?? LEVEL_STYLE["INFO"]).text,
                )}
              >
                {e.level}
              </span>
              <span className="w-[168px] shrink-0 truncate text-dim">
                {e.source}
              </span>
              <span className="min-w-0 flex-1 text-ink">{e.message}</span>
            </div>
          ))}
          {filtered.length === 0 && (
            <div className="px-3.5 py-8 text-center text-[12px] text-dim">
              {isLoading
                ? "Chargement des logs..."
                : "Aucun événement — connectez une clé API et synchronisez."}
            </div>
          )}
        </div>
      </TermWindow>

      <p className="text-[11px] text-dim">
        Chaque signal, ordre, alerte risque et erreur de passerelle est
        horodaté et rattaché à la stratégie source — base de l&apos;audit et
        de l&apos;amélioration continue.
      </p>
    </div>
  );
}
