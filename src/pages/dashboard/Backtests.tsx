import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Stat } from "@/components/terminal/Stat";
import { TermCell, TermHead, TermRow, TermTable } from "@/components/terminal/TermTable";
import { TermWindow } from "@/components/terminal/TermWindow";
import { Pill } from "@/components/terminal/Pill";
import { EmptyState } from "@/components/terminal/EmptyState";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { validateStrategyParams } from "@/convex/strategy/params";
import { useBacktests, useRunBacktest } from "@/hooks/use-business";
import {
  BACKTESTS,
  STRATEGY_TYPE_LABEL,
  defaultParamsFor,
  fmtNum,
  fmtPct,
  fmtUsd,
  getBacktestGuardrails,
  type StrategyParam,
  type StrategyType,
} from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import {
  TestTube2,
  Play,
  ArrowUpDown,
  Trophy,
  ShieldCheck,
  ShieldX,
  Recycle,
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

/** Vue unifiée : runs réels Convex + démo. */
interface BacktestView {
  id: string;
  name: string;
  type: StrategyType;
  pair: string;
  period: string;
  returnPct: number;
  sharpe: number;
  sortino: number;
  calmar: number;
  maxDD: number;
  winRate: number;
  trades: number;
  profitFactor: number;
  avgWinLoss: number;
  maxConsecLosses: number;
  timeInMarket: number;
  oobReturnPct: number;
  timeframe?: string;
  params?: StrategyParam[];
  feesBps?: number;
  slippageBps?: number;
  initialCapital?: number;
  netProfit?: number;
  grossReturnPct?: number;
  feeImpactPct?: number;
  avgExposurePct?: number;
  avgDurationBars?: number;
  equityCurve?: number[];
  drawdownSeries?: number[];
  isReal?: boolean;
}

function toView(b: any): BacktestView {
  return {
    id: b._id ?? b.id,
    name: b.name,
    type: b.type,
    pair: b.pair,
    period: b.period,
    returnPct: b.returnPct,
    sharpe: b.sharpe,
    sortino: b.sortino,
    calmar: b.calmar,
    maxDD: b.maxDD,
    winRate: b.winRate,
    trades: b.trades,
    profitFactor: b.profitFactor,
    avgWinLoss: b.avgWinLoss,
    maxConsecLosses: b.maxConsecLosses,
    timeInMarket: b.timeInMarket,
    oobReturnPct: b.oobReturnPct,
    timeframe: b.timeframe,
    params: b.params,
    feesBps: b.feesBps,
    slippageBps: b.slippageBps,
    initialCapital: b.initialCapital,
    netProfit: b.netProfit,
    grossReturnPct: b.grossReturnPct,
    feeImpactPct: b.feeImpactPct,
    avgExposurePct: b.avgExposurePct,
    avgDurationBars: b.avgDurationBars,
    equityCurve: b.equityCurve,
    drawdownSeries: b.drawdownSeries,
    isReal: Boolean(b._id),
  };
}

function ScoreBar({ value, max }: { value: number; max: number }) {
  const pct = Math.min(100, (Math.abs(value) / max) * 100);
  const positive = value > 0;
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-border">
        <div className={cn("h-full rounded-full transition-all", positive ? "bg-ok" : "bg-danger")} style={{ width: `${pct}%` }} />
      </div>
      <span className="tabular-nums text-[11px] text-dim">{fmtNum(value, 1)}</span>
    </div>
  );
}

function WinnerBadge({ bt, maxReturn }: { bt: BacktestView; maxReturn: number }) {
  if (bt.returnPct === maxReturn) {
    return (
      <span className="ml-1.5 inline-flex items-center gap-0.5 text-[10px] text-warn">
        <Trophy className="size-3" /> BEST
      </span>
    );
  }
  return null;
}

/** Courbe d'équité SVG légère (fini, lisible, pas de dépendance chart). */
function EquityCurve({ curve, drawdown }: { curve: number[]; drawdown: number[] }) {
  const W = 600;
  const H = 140;
  if (!curve || curve.length < 2) {
    return <p className="px-4 py-6 text-center text-[11px] text-dim">Courbe non disponible (run de référence).</p>;
  }
  const min = Math.min(...curve);
  const max = Math.max(...curve);
  const range = max - min || 1;
  const pts = curve.map((v, i) => {
    const x = (i / (curve.length - 1)) * W;
    const y = H - 10 - ((v - min) / range) * (H - 20);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const ddMin = Math.min(...drawdown, -1);
  return (
    <div className="p-4">
      <svg viewBox={`0 0 ${W} ${H + 24}`} className="w-full">
        <polyline points={pts.join(" ")} fill="none" stroke="var(--color-ok, #3f7d4e)" strokeWidth="1.5" />
        {drawdown.slice(1).map((d, i) => {
          if (d >= -0.5) return null;
          const x = ((i + 1) / drawdown.length) * W;
          const h = (Math.min(Math.abs(d), Math.abs(ddMin)) / Math.abs(ddMin)) * 22;
          return <rect key={i} x={x - 1} y={H + 2 + (22 - h)} width={2.5} height={h} fill="var(--color-danger, #b3403a)" opacity={0.55} />;
        })}
      </svg>
      <div className="mt-1 flex justify-between text-[9.5px] text-dim">
        <span>début</span>
        <span>équité vs drawdown (barres rouges)</span>
        <span>fin</span>
      </div>
    </div>
  );
}

function NewBacktestDialog({
  onRun,
  running,
}: {
  onRun: (o: any) => Promise<void>;
  running: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<StrategyType>("momentum");
  const [provider, setProvider] = useState<"okx" | "binance">("okx");
  const [pair, setPair] = useState("BTC/USDT");
  const [timeframe, setTimeframe] = useState("1h");
  const [capital, setCapital] = useState("10000");
  const [feesBps, setFeesBps] = useState("5");
  const [slippageBps, setSlippageBps] = useState("5");
  const [limit, setLimit] = useState("400");
  const [params, setParams] = useState<StrategyParam[]>(() => defaultParamsFor("momentum"));

  const changeType = (t: StrategyType) => {
    setType(t);
    setParams(defaultParamsFor(t));
  };
  const setParam = (key: string, value: string) =>
    setParams((prev) => prev.map((p) => (p.key === key ? { ...p, value } : p)));
  const validation = validateStrategyParams(type, params);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validation.valid) {
      toast.error(validation.errors[0]);
      return;
    }
    await onRun({
      strategyType: type,
      provider,
      pair,
      timeframe,
      params,
      capital: Number(capital) || 10000,
      feesBps: Number(feesBps) || 5,
      slippageBps: Number(slippageBps) || 5,
      limit: Number(limit) || 400,
    });
    if (running) return;
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="gap-1.5 font-mono">
          <Play className="size-3.5" />
          lancer un backtest
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto font-mono">
        <DialogHeader>
          <DialogTitle className="text-[15px]">backtest::run</DialogTitle>
          <DialogDescription>
            Rejeu OHLCV réel (OKX / Binance) — frais taker, slippage, stops ATR,
            validation hors-échantillon. Le run est sauvegardé.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-3 py-2">
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1.5 text-[11px] text-dim">
              type
              <Select value={type} onValueChange={(v) => changeType(v as StrategyType)}>
                <SelectTrigger className="font-mono">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="font-mono">
                  {(Object.keys(STRATEGY_TYPE_LABEL) as StrategyType[]).map((t) => (
                    <SelectItem key={t} value={t}>
                      {STRATEGY_TYPE_LABEL[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="grid gap-1.5 text-[11px] text-dim">
              provider
              <Select value={provider} onValueChange={(v) => setProvider(v as any)}>
                <SelectTrigger className="font-mono">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="font-mono">
                  <SelectItem value="okx">OKX</SelectItem>
                  <SelectItem value="binance">Binance</SelectItem>
                </SelectContent>
              </Select>
            </label>
            <label className="grid gap-1.5 text-[11px] text-dim">
              paire
              <Input value={pair} onChange={(e) => setPair(e.target.value)} className="font-mono" required />
            </label>
            <label className="grid gap-1.5 text-[11px] text-dim">
              timeframe
              <Input value={timeframe} onChange={(e) => setTimeframe(e.target.value)} className="font-mono" required />
            </label>
            <label className="grid gap-1.5 text-[11px] text-dim">
              capital (USDT)
              <Input value={capital} onChange={(e) => setCapital(e.target.value)} className="font-mono" type="number" min="100" />
            </label>
            <label className="grid gap-1.5 text-[11px] text-dim">
              barres (max 500)
              <Input value={limit} onChange={(e) => setLimit(e.target.value)} className="font-mono" type="number" min="80" max="500" />
            </label>
            <label className="grid gap-1.5 text-[11px] text-dim">
              frais (bps)
              <Input value={feesBps} onChange={(e) => setFeesBps(e.target.value)} className="font-mono" type="number" min="0" />
            </label>
            <label className="grid gap-1.5 text-[11px] text-dim">
              slippage (bps)
              <Input value={slippageBps} onChange={(e) => setSlippageBps(e.target.value)} className="font-mono" type="number" min="0" />
            </label>
          </div>

          <fieldset className="rounded-md border border-border bg-card/60 p-3">
            <legend className="px-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ok">
              params::{type}
            </legend>
            <div className="grid grid-cols-2 gap-3">
              {params.map((p) => (
                <label key={p.key} className="grid gap-1 text-[11px] text-dim">
                  <span>{p.key}</span>
                  <Input value={p.value} onChange={(e) => setParam(p.key, e.target.value)} className="h-8 font-mono" type="text" />
                </label>
              ))}
            </div>
          </fieldset>

          {validation.warnings.length > 0 && (
            <div className="rounded border border-warn/30 bg-warn/5 px-3 py-2 text-[10.5px] text-warn">
              {validation.warnings.map((w) => (
                <p key={w}>⚠ {w}</p>
              ))}
            </div>
          )}

          <DialogFooter className="mt-2">
            <Button type="submit" className="font-mono" disabled={running || !validation.valid}>
              {running ? "rejeu en cours..." : "lancer le rejeu"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Backtests() {
  const { backtests: realBacktests, isLoading } = useBacktests();
  const { launch } = useRunBacktest();
  const [sortBy, setSortBy] = useState<SortKey>("returnPct");
  const [sortAsc, setSortAsc] = useState(false);
  const [selectedId, setSelectedId] = useState<string>("");
  const [running, setRunning] = useState(false);

  const rows = useMemo<BacktestView[]>(() => {
    const source = realBacktests.length > 0 ? realBacktests : BACKTESTS;
    return source.map(toView);
  }, [realBacktests]);

  const sorted = useMemo(() => {
    const arr = [...rows];
    arr.sort((a, b) => (sortAsc ? a[sortBy] - b[sortBy] : b[sortBy] - a[sortBy]));
    return arr;
  }, [rows, sortBy, sortAsc]);

  const selected = useMemo(
    () => sorted.find((b) => b.id === selectedId) ?? rows[0] ?? null,
    [sorted, rows, selectedId],
  );

  const guardrails = useMemo(
    () => (selected ? getBacktestGuardrails(selected as any) : []),
    [selected],
  );

  const maxReturn = rows.length ? Math.max(...rows.map((b) => b.returnPct)) : 0;
  const avgSharpe = rows.length ? rows.reduce((a, b) => a + b.sharpe, 0) / rows.length : 0;
  const avgWinRate = rows.length ? rows.reduce((a, b) => a + b.winRate, 0) / rows.length : 0;
  const totalTrades = rows.reduce((a, b) => a + b.trades, 0);

  const toggleSort = (key: SortKey) => {
    if (sortBy === key) setSortAsc(!sortAsc);
    else {
      setSortBy(key);
      setSortAsc(false);
    }
  };

  const handleRun = async (o: any) => {
    setRunning(true);
    toast.loading("Rejeu OHLCV en cours…", { id: "bt-run" });
    try {
      const res: any = await launch(o);
      if (!res?.success) {
        toast.error(`Backtest échoué : ${res?.error ?? "erreur inconnue"}`, { id: "bt-run" });
        return;
      }
      toast.success(
        `Backtest terminé — ${res.metrics.trades} trades · net ${res.metrics.netReturnPct}% · ${res.latencyMs} ms`,
        { id: "bt-run" },
      );
      setSelectedId(res.resultId);
    } catch (err: any) {
      toast.error(`Backtest échoué : ${err.message}`, { id: "bt-run" });
    } finally {
      setRunning(false);
    }
  };

  const handleReplay = async (bt: BacktestView) => {
    if (!bt.isReal) {
      toast.info("Run de référence — lancez un backtest réel pour rejouer.");
      return;
    }
    await handleRun({
      strategyType: bt.type,
      provider: "okx",
      pair: bt.pair,
      timeframe: bt.timeframe ?? "1h",
      params: bt.params ?? defaultParamsFor(bt.type),
      capital: bt.initialCapital ?? 10000,
      feesBps: bt.feesBps ?? 5,
      slippageBps: bt.slippageBps ?? 5,
      limit: 400,
    });
  };

  if (!isLoading && rows.length === 0) {
    return (
      <EmptyState
        icon={<TestTube2 className="size-6" />}
        title="Aucun backtest"
        description="Lancez votre premier backtest pour comparer les performances de vos stratégies sur données historiques."
        action={<NewBacktestDialog onRun={handleRun} running={running} />}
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] text-dim">
            moteur de rejeu OHLCV · {realBacktests.length > 0 ? "runs réels" : "données de référence"}
          </p>
          <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">Backtests</h1>
        </div>
        <NewBacktestDialog onRun={handleRun} running={running} />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Sharpe moyen" value={avgSharpe.toFixed(2)} />
        <Stat label="Win rate moyen" value={`${avgWinRate.toFixed(1)} %`} />
        <Stat label="Total trades" value={fmtNum(totalTrades, 0)} />
        <Stat label="Runs" value={String(rows.length)} hint={realBacktests.length > 0 ? "sauvegardés" : "démo"} />
      </div>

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
                  <button type="button" onClick={() => toggleSort(key)} className="flex items-center gap-1 font-semibold transition-colors hover:text-ink">
                    {SORT_LABELS[key]}
                    <ArrowUpDown className={cn("size-3", sortBy === key ? "text-ok" : "text-border")} />
                  </button>
                </TermHead>
              ))}
              <TermHead className="text-right">OOS</TermHead>
            </>
          }
        >
          {sorted.map((bt) => (
            <TermRow key={bt.id} onClick={() => setSelectedId(bt.id)} className={cn(selected?.id === bt.id && "bg-accent/60 hover:bg-accent/60")}>
              <TermCell>
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-ink">{bt.name}</span>
                  <WinnerBadge bt={bt} maxReturn={maxReturn} />
                  {bt.isReal && <Pill tone="ok">run</Pill>}
                </div>
              </TermCell>
              <TermCell>
                <Pill>{STRATEGY_TYPE_LABEL[bt.type]}</Pill>
              </TermCell>
              <TermCell>{bt.pair}</TermCell>
              <TermCell className="text-dim">{bt.period}</TermCell>
              <TermCell>
                <span className={cn("font-semibold tabular-nums", bt.returnPct > 0 ? "text-ok" : "text-danger")}>{fmtPct(bt.returnPct)}</span>
              </TermCell>
              <TermCell>
                <span className={cn("tabular-nums", bt.sharpe >= 1.5 ? "text-ok" : bt.sharpe >= 1 ? "text-warn" : "text-danger")}>{bt.sharpe.toFixed(2)}</span>
              </TermCell>
              <TermCell>
                <span className={cn("tabular-nums", bt.sortino >= 1.5 ? "text-ok" : bt.sortino >= 1 ? "text-warn" : "text-danger")}>{bt.sortino.toFixed(2)}</span>
              </TermCell>
              <TermCell>
                <span className={cn("tabular-nums", bt.calmar >= 1 ? "text-ok" : bt.calmar >= 0.5 ? "text-warn" : "text-danger")}>{bt.calmar.toFixed(2)}</span>
              </TermCell>
              <TermCell>
                <span className="tabular-nums text-danger">{fmtPct(bt.maxDD)}</span>
              </TermCell>
              <TermCell className="tabular-nums">{fmtPct(bt.winRate, 1)}</TermCell>
              <TermCell>
                <span className={cn("tabular-nums", bt.avgWinLoss >= 1.5 ? "text-ok" : bt.avgWinLoss >= 1 ? "text-warn" : "text-danger")}>{bt.avgWinLoss.toFixed(2)}×</span>
              </TermCell>
              <TermCell className="tabular-nums">{fmtNum(bt.trades, 0)}</TermCell>
              <TermCell>
                <span className={cn("tabular-nums", bt.profitFactor >= 1.5 ? "text-ok" : bt.profitFactor >= 1 ? "text-warn" : "text-danger")}>{bt.profitFactor.toFixed(2)}</span>
              </TermCell>
              <TermCell className="text-right">
                <span className={cn("tabular-nums text-[11.5px]", bt.oobReturnPct > 0 ? "text-ok" : "text-danger")}>{fmtPct(bt.oobReturnPct, 1)}</span>
              </TermCell>
            </TermRow>
          ))}
        </TermTable>
      </TermWindow>

      {/* Détail du run sélectionné */}
      {selected && (
        <div className="space-y-4">
          <SectionHeading
            marker="##"
            title={`Résultats — ${selected.name}`}
            right={
              <span className="flex items-center gap-1.5 text-[10px] uppercase tracking-widest text-dim">
                {selected.period}
              </span>
            }
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            <Stat label="Profit net" value={fmtUsd(selected.netProfit ?? 0, 0)} hint={`${fmtPct(selected.returnPct)} brut`} />
            <Stat label="Frais & slippage" value={`${fmtPct(selected.feeImpactPct ?? 0, 2)}`} hint={`${selected.feesBps ?? 5} bps + ${selected.slippageBps ?? 5} bps`} />
            <Stat label="Exposition moy." value={selected.avgExposurePct != null ? `${selected.avgExposurePct.toFixed(1)} %` : "—"} hint={`${selected.timeInMarket.toFixed(1)} % du temps`} />
            <Stat label="Durée moy. trade" value={selected.avgDurationBars != null ? `${selected.avgDurationBars.toFixed(1)} barres` : "—"} />
            <Stat label="Trades" value={fmtNum(selected.trades, 0)} hint={`${selected.maxConsecLosses} pertes consécutives`} />
            <Stat label="Capital initial" value={fmtUsd(selected.initialCapital ?? 10000, 0)} />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <TermWindow title="equity://courbe" className="lg:col-span-2">
              <EquityCurve curve={selected.equityCurve ?? []} drawdown={selected.drawdownSeries ?? []} />
            </TermWindow>
            <TermWindow title="metrics://trade" accent="amber">
              <div className="grid grid-cols-2 gap-px bg-border/60">
                {[
                  ["Win rate", fmtPct(selected.winRate, 1)],
                  ["Profit factor", selected.profitFactor.toFixed(2)],
                  ["Avg win / loss", `${selected.avgWinLoss.toFixed(2)}×`],
                  ["Max drawdown", fmtPct(selected.maxDD)],
                  ["Sharpe", selected.sharpe.toFixed(2)],
                  ["Sortino", selected.sortino.toFixed(2)],
                  ["Calmar", selected.calmar.toFixed(2)],
                  ["OOS (30 %)", fmtPct(selected.oobReturnPct, 1)],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-2 bg-card px-3 py-2.5">
                    <span className="text-[10.5px] text-dim">{k}</span>
                    <span className="text-[11.5px] font-semibold tabular-nums text-ink">{v}</span>
                  </div>
                ))}
              </div>
              <div className="border-t bg-muted/40 px-3.5 py-2.5">
                <Button size="sm" variant="outline" className="w-full gap-1.5 font-mono text-[11px]" onClick={() => handleReplay(selected)}>
                  <Recycle className="size-3.5" />
                  rejouer ce run
                </Button>
              </div>
            </TermWindow>
          </div>
        </div>
      )}

      {/* Garde-fous anti sur-optimizing */}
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
                      g.passed ? "border-ok/40 bg-ok/10 text-ok" : "border-danger/40 bg-danger/10 text-danger",
                    )}
                  >
                    {g.passed ? "✓" : "✕"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-[12px] font-semibold text-ink">{g.name}</span>
                      <span className="text-[10.5px] text-dim">seuil : {g.threshold}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-dim">{g.description}</p>
                  </div>
                  <span className={cn("shrink-0 text-[12px] font-semibold tabular-nums", g.passed ? "text-ok" : "text-danger")}>{g.value}</span>
                </div>
              ))}
            </div>
          </TermWindow>
        </div>
      )}
    </div>
  );
}
