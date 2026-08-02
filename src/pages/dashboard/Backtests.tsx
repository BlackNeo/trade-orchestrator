import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Stat } from "@/components/terminal/Stat";
import { TermCell, TermHead, TermRow, TermTable } from "@/components/terminal/TermTable";
import { TermWindow } from "@/components/terminal/TermWindow";
import { Pill } from "@/components/terminal/Pill";
import { EmptyState } from "@/components/terminal/EmptyState";
import {
  BACKTESTS,
  STRATEGY_TYPE_LABEL,
  fmtPct,
  fmtNum,
  getBacktestGuardrails,
  type Backtest,
} from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import {
  TestTube2,
  Play,
  ArrowUpDown,
  Trophy,
  ShieldCheck,
  ShieldX,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

type SortKey =
  | "returnPct"
  | "sharpe"
  | "sortino"
  | "calmar"
  | "maxDD"
  | "winRate"
  | "avgWinLoss"
  | "trades"
  | "profitFactor";

const SORT_LABELS: Record<SortKey, string> = {
  returnPct: "Rendement",
  sharpe: "Sharpe",
  sortino: "Sortino",
  calmar: "Calmar",
  maxDD: "Max DD",
  winRate: "Win rate",
  avgWinLoss: "Gain/Perte",
  trades: "Trades",
  profitFactor: "Profit factor",
};

function ScoreBar({ value, max }: { value: number; max: number }) {
  const pct = Math.min(100, (Math.abs(value) / max) * 100);
  const positive = value > 0;
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-border">
        <div
          className={cn("h-full rounded-full transition-all", positive ? "bg-ok" : "bg-danger")}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="tabular-nums text-[11px] text-dim">{fmtNum(value, 1)}</span>
    </div>
  );
}

function WinnerBadge({ bt, maxReturn }: { bt: Backtest; maxReturn: number }) {
  if (bt.returnPct === maxReturn) {
    return (
      <span className="ml-1.5 inline-flex items-center gap-0.5 text-[10px] text-warn">
        <Trophy className="size-3" /> BEST
      </span>
    );
  }
  return null;
}

export function Backtests() {
  const [sortBy, setSortBy] = useState<SortKey>("returnPct");
  const [sortAsc, setSortAsc] = useState(false);
  const [selectedId, setSelectedId] = useState<string>(BACKTESTS[0]?.id ?? "");

  const sorted = useMemo(() => {
    const arr = [...BACKTESTS];
    arr.sort((a, b) => (sortAsc ? a[sortBy] - b[sortBy] : b[sortBy] - a[sortBy]));
    return arr;
  }, [sortBy, sortAsc]);

  const selected = BACKTESTS.find((b) => b.id === selectedId) ?? BACKTESTS[0];
  const guardrails = useMemo(
    () => (selected ? getBacktestGuardrails(selected) : []),
    [selected],
  );

  const maxReturn = Math.max(...BACKTESTS.map((b) => b.returnPct));
  const avgSharpe = BACKTESTS.reduce((a, b) => a + b.sharpe, 0) / BACKTESTS.length;
  const avgWinRate = BACKTESTS.reduce((a, b) => a + b.winRate, 0) / BACKTESTS.length;
  const totalTrades = BACKTESTS.reduce((a, b) => a + b.trades, 0);

  const toggleSort = (key: SortKey) => {
    if (sortBy === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortBy(key);
      setSortAsc(false);
    }
  };

  if (BACKTESTS.length === 0) {
    return (
      <EmptyState
        icon={<TestTube2 className="size-6" />}
        title="Aucun backtest"
        description="Lancez votre premier backtest pour comparer les performances de vos stratégies sur données historiques."
        action={
          <button className="rounded-md border border-ok/30 bg-ok/10 px-4 py-2 text-[12px] font-semibold text-ok transition-colors hover:bg-ok/20">
            Lancer un backtest
          </button>
        }
      />
    );
  }

  const SORTS: SortKey[] = [
    "returnPct",
    "sharpe",
    "sortino",
    "calmar",
    "maxDD",
    "winRate",
    "avgWinLoss",
    "trades",
    "profitFactor",
  ];

  return (
    <div className="space-y-6">
      <SectionHeading marker="##" title="Backtests & comparaison" />

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Sharpe moyen" value={avgSharpe.toFixed(2)} />
        <Stat label="Win rate moyen" value={`${avgWinRate.toFixed(1)} %`} />
        <Stat label="Total trades" value={fmtNum(totalTrades, 0)} />
        <Stat label="Stratégies testées" value={String(BACKTESTS.length)} />
      </div>

      {/* Comparison table */}
      <TermWindow title="Comparaison des backtests">
        <TermTable
          head={
            <>
              <TermHead>Nom</TermHead>
              <TermHead>Type</TermHead>
              <TermHead>Paire</TermHead>
              <TermHead>Période</TermHead>
              {SORTS.map((key) => (
                <TermHead key={key}>
                  <button
                    type="button"
                    onClick={() => toggleSort(key)}
                    className="flex items-center gap-1 font-semibold transition-colors hover:text-ink"
                  >
                    {SORT_LABELS[key]}
                    <ArrowUpDown
                      className={cn(
                        "size-3",
                        sortBy === key ? "text-ok" : "text-border",
                      )}
                    />
                  </button>
                </TermHead>
              ))}
              <TermHead className="text-right">OOS</TermHead>
            </>
          }
        >
          {sorted.map((bt) => (
            <TermRow
              key={bt.id}
              onClick={() => setSelectedId(bt.id)}
              className={cn(selectedId === bt.id && "bg-accent/60 hover:bg-accent/60")}
            >
              <TermCell>
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-ink">{bt.name}</span>
                  <WinnerBadge bt={bt} maxReturn={maxReturn} />
                </div>
              </TermCell>
              <TermCell>
                <Pill>{STRATEGY_TYPE_LABEL[bt.type]}</Pill>
              </TermCell>
              <TermCell>{bt.pair}</TermCell>
              <TermCell className="text-dim">{bt.period}</TermCell>
              <TermCell>
                <span className={cn("font-semibold tabular-nums", bt.returnPct > 0 ? "text-ok" : "text-danger")}>
                  {fmtPct(bt.returnPct)}
                </span>
              </TermCell>
              <TermCell>
                <span className={cn("tabular-nums", bt.sharpe >= 1.5 ? "text-ok" : bt.sharpe >= 1 ? "text-warn" : "text-danger")}>
                  {bt.sharpe.toFixed(2)}
                </span>
              </TermCell>
              <TermCell>
                <span className={cn("tabular-nums", bt.sortino >= 1.5 ? "text-ok" : bt.sortino >= 1 ? "text-warn" : "text-danger")}>
                  {bt.sortino.toFixed(2)}
                </span>
              </TermCell>
              <TermCell>
                <span className={cn("tabular-nums", bt.calmar >= 1 ? "text-ok" : bt.calmar >= 0.5 ? "text-warn" : "text-danger")}>
                  {bt.calmar.toFixed(2)}
                </span>
              </TermCell>
              <TermCell>
                <span className="tabular-nums text-danger">{fmtPct(bt.maxDD)}</span>
              </TermCell>
              <TermCell className="tabular-nums">{fmtPct(bt.winRate, 1)}</TermCell>
              <TermCell>
                <span className={cn("tabular-nums", bt.avgWinLoss >= 1.5 ? "text-ok" : bt.avgWinLoss >= 1 ? "text-warn" : "text-danger")}>
                  {bt.avgWinLoss.toFixed(2)}×
                </span>
              </TermCell>
              <TermCell className="tabular-nums">{fmtNum(bt.trades, 0)}</TermCell>
              <TermCell>
                <span className={cn("tabular-nums", bt.profitFactor >= 1.5 ? "text-ok" : bt.profitFactor >= 1 ? "text-warn" : "text-danger")}>
                  {bt.profitFactor.toFixed(2)}
                </span>
              </TermCell>
              <TermCell className="text-right">
                <span
                  className={cn(
                    "tabular-nums text-[11.5px]",
                    bt.oobReturnPct > 0 ? "text-ok" : "text-danger",
                  )}
                >
                  {fmtPct(bt.oobReturnPct, 1)}
                </span>
              </TermCell>
            </TermRow>
          ))}
        </TermTable>
      </TermWindow>

      {/* Visual comparison */}
      <TermWindow title="Rendement par stratégie">
        <div className="space-y-3 p-4">
          {sorted.map((bt) => (
            <div key={bt.id} className="flex items-center gap-4">
              <span className="w-40 shrink-0 truncate text-[11.5px] font-medium text-ink">
                {bt.name}
              </span>
              <div className="flex-1">
                <ScoreBar value={bt.returnPct} max={maxReturn} />
              </div>
            </div>
          ))}
        </div>
      </TermWindow>

      {/* Guardrails (anti sur-optimizing) */}
      {selected && (
        <div className="space-y-3">
          <SectionHeading
            marker="##"
            title={`Garde-fous — ${selected.name}`}
            right={
              <span className="flex items-center gap-1.5 text-[10px] uppercase tracking-widest text-dim">
                {guardrails.every((g) => g.passed) ? (
                  <>
                    <ShieldCheck className="size-3.5 text-ok" /> validé
                  </>
                ) : (
                  <>
                    <ShieldX className="size-3.5 text-warn" />
                    {guardrails.filter((g) => g.passed).length}/{guardrails.length} passés
                  </>
                )}
              </span>
            }
          />
          <TermWindow title="guards://anti-overfit" accent={guardrails.every((g) => g.passed) ? "green" : "amber"}>
            <div className="divide-y divide-border/60">
              {guardrails.map((g) => (
                <div key={g.id} className="flex items-start gap-3 px-3.5 py-2.5">
                  <span
                    className={cn(
                      "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border text-[9px] font-bold",
                      g.passed
                        ? "border-ok/40 bg-ok/10 text-ok"
                        : "border-danger/40 bg-danger/10 text-danger",
                    )}
                  >
                    {g.passed ? "✓" : "✕"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-[12px] font-semibold text-ink">
                        {g.name}
                      </span>
                      <span className="text-[10.5px] text-dim">
                        seuil : {g.threshold}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-dim">
                      {g.description}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 text-[12px] font-semibold tabular-nums",
                      g.passed ? "text-ok" : "text-danger",
                    )}
                  >
                    {g.value}
                  </span>
                </div>
              ))}
            </div>
          </TermWindow>
        </div>
      )}

      {/* Run new backtest */}
      <div className="flex justify-end">
        <button
          type="button"
          className="flex items-center gap-2 rounded-md border border-ok/30 bg-ok/10 px-4 py-2 text-[12px] font-semibold text-ok transition-colors hover:bg-ok/20"
          onClick={() => {
            toast.loading("Lancement du backtest…", { id: "bt-new" });
            setTimeout(() => {
              toast.success("Backtest terminé — consultez Analytics pour les résultats.", { id: "bt-new" });
            }, 2000);
          }}
        >
          <Play className="size-3.5" />
          Lancer un nouveau backtest
        </button>
      </div>
    </div>
  );
}
