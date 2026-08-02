import { Pill, type PillTone } from "@/components/terminal/Pill";
import { TermWindow } from "@/components/terminal/TermWindow";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SEED_LOGS, type LogLevel } from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import { Pause, Play, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

const LEVELS: LogLevel[] = ["INFO", "SIGNAL", "ORDER", "RISK", "ERROR"];

const LEVEL_STYLE: Record<LogLevel, { text: string; tone: PillTone }> = {
  INFO: { text: "text-dim", tone: "muted" },
  SIGNAL: { text: "text-ok", tone: "ok" },
  ORDER: { text: "text-ink", tone: "ink" },
  RISK: { text: "text-warn", tone: "warn" },
  ERROR: { text: "text-danger", tone: "danger" },
};

interface LiveEntry {
  id: number;
  ts: string;
  level: LogLevel;
  source: string;
  message: string;
}

const LIVE_POOL: Array<[LogLevel, string, string]> = [
  ["INFO", "scheduler", "Candle close — mise à jour des indicateurs (EMA, ATR, RSI)"],
  ["SIGNAL", "momentum-ethusdt-1h", "BUY LONG ETH/USDT @ 3,414.2 — momentum 1.05 %, confirmation volume"],
  ["ORDER", "okx-gw", "Ordre MARKET envoyé — id OKX-9f31d2 · rempli en 38 ms"],
  ["RISK", "risk-engine", "Exposition totale : 31.2 % — OK (limite 40 %)"],
  ["INFO", "trend-btcusdt-4h", "Scan ADX : 26.8 — filtre de tendance validé"],
  ["ORDER", "binance-gw", "Ping passerelle : 118 ms — latence nominale"],
  ["SIGNAL", "ema-atr-arbusdt-30m", "SELL SHORT ARB/USDT @ 1.0902 — bande ATR supérieure touchée"],
  ["RISK", "risk-engine", "Marge OKX 62 % de la limite — marge de manœuvre 8 %"],
  ["INFO", "system", "Heartbeat : moteurs OK · 6 stratégies surveillées"],
  ["ERROR", "okx-gw", "Timeout WebSocket (2 004 ms) — reconnexion automatique"],
  ["ORDER", "okx-gw", "STOP armé — id OKX-9f31d2 · +2.0 × ATR(14)"],
  ["INFO", "breakout-solusdt-15m", "Stratégie en pause — reprise programmée à 14:00 UTC"],
];

function nowStamp() {
  return new Date().toLocaleTimeString("fr-FR", { hour12: false });
}

export function Logs() {
  const [entries, setEntries] = useState<LiveEntry[]>(() =>
    SEED_LOGS.map((l, i) => ({ ...l, id: i })),
  );
  const [paused, setPaused] = useState(false);
  const [level, setLevel] = useState<"ALL" | LogLevel>("ALL");
  const [q, setQ] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const counter = useRef(SEED_LOGS.length);

  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => {
      const [lv, src, msg] =
        LIVE_POOL[counter.current % LIVE_POOL.length];
      counter.current += 1;
      setEntries((prev) => [
        ...prev.slice(-299),
        { id: counter.current, ts: nowStamp(), level: lv, source: src, message: msg },
      ]);
    }, 2600);
    return () => clearInterval(id);
  }, [paused]);

  useEffect(() => {
    const box = boxRef.current;
    if (box && !paused) box.scrollTop = box.scrollHeight;
  }, [entries, paused]);

  const filtered = useMemo(() => {
    return entries.filter((e) => {
      const okLevel = level === "ALL" || e.level === level;
      const okQuery =
        q.trim() === "" ||
        e.source.toLowerCase().includes(q.toLowerCase()) ||
        e.message.toLowerCase().includes(q.toLowerCase());
      return okLevel && okQuery;
    });
  }, [entries, level, q]);

  return (
    <div className="fade-up space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] text-dim">
            journal d&apos;exécution · flux temps réel
          </p>
          <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
            Journal
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Pill tone={paused ? "warn" : "ok"} pulse={!paused}>
            {paused ? "flux en pause" : `${filtered.length} événements`}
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
          <Button
            variant="outline"
            size="sm"
            onClick={() => setEntries([])}
            className="font-mono"
          >
            <Trash2 className="size-3.5 text-danger" />
            vider
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(["ALL", ...LEVELS] as const).map((l) => (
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

      <TermWindow title="tail -f logs/execution.log" accent="green">
        <div
          ref={boxRef}
          className="max-h-[560px] overflow-y-auto bg-card"
        >
          {filtered.map((e) => (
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
                  LEVEL_STYLE[e.level].text,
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
              Aucun événement ne correspond au filtre.
            </div>
          )}
          {!paused && (
            <div className="flex items-center gap-1.5 px-3.5 py-2">
              <span className="term-cursor" />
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
