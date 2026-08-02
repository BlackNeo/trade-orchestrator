import { Pill } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { TermCell, TermHead, TermRow, TermTable } from "@/components/terminal/TermTable";
import { TermWindow } from "@/components/terminal/TermWindow";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { BACKTESTS, STRATEGY_TYPE_LABEL, fmtPct, fmtSigned } from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import { Play, TerminalSquare } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";

/** Deterministic normalized equity curves for 3 strategies. */
const OVERLAY = buildOverlaySeries();

function buildOverlaySeries() {
  const seeds = [
    [0.4, 0.9, 1.5, 0.6, 1.1, 2.2, 0.3, 1.8, 0.9, 1.4, 2.6, 0.5, 1.2, 1.9, 0.7, 1.6, 2.1, 1.0],
    [0.3, 0.7, 0.5, 1.4, 0.8, 1.1, 0.4, 0.9, 1.7, 0.6, 1.0, 0.8, 1.3, 0.5, 1.1, 0.7, 1.2, 0.9],
    [1.1, 0.6, 0.4, 0.9, 1.5, 0.3, 0.7, 1.2, 0.5, 1.3, 0.8, 0.4, 1.6, 0.9, 0.6, 1.1, 0.7, 1.0],
  ];
  const pts: { t: string; momentum: number; trend: number; breakout: number }[] = [];
  const vals = [100, 100, 100];
  for (let i = 0; i < 18; i++) {
    seeds.forEach((seed, s) => {
      vals[s] *= 1 + seed[i] / 100;
    });
    pts.push({
      t: `M${(i + 1) * 4}`,
      momentum: Math.round(vals[0] * 10) / 10,
      trend: Math.round(vals[1] * 10) / 10,
      breakout: Math.round(vals[2] * 10) / 10,
    });
  }
  return pts;
}

export function Analytics() {
  const [selectedId, setSelectedId] = useState(BACKTESTS[0].id);
  const selected = BACKTESTS.find((b) => b.id === selectedId) ?? BACKTESTS[0];
  const overlay = OVERLAY;

  const bars = useMemo(
    () =>
      BACKTESTS.map((b) => ({
        name: b.name.split("-")[0],
        retour: b.returnPct,
      })),
    [],
  );

  const [launching, setLaunching] = useState(false);

  const launch = () => {
    setLaunching(true);
    toast.loading(`Backtest « ${selected.name} » en cours…`, { id: "bt" });
    setTimeout(() => {
      setLaunching(false);
      toast.success(`Backtest « ${selected.name} » terminé — résultats mis à jour.`, { id: "bt" });
    }, 2000);
  };

  return (
    <div className="fade-up space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] text-dim">
            backtests historiques · 2025-01 → 2026-07 · frais inclus
          </p>
          <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
            Analytics &amp; backtest
          </h1>
        </div>
        <Dialog>
          <DialogTrigger asChild>
            <Button size="sm" className="gap-1.5 font-mono">
              <Play className="size-3.5" />
              lancer un backtest
            </Button>
          </DialogTrigger>
          <DialogContent className="font-mono">
            <DialogHeader>
              <DialogTitle className="text-[15px]">backtest::run</DialogTitle>
              <DialogDescription>
                Le moteur de backtest rejoue la stratégie sur l&apos;historique
                OHLCV avec frais, slippage et latence simulés.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-3 py-2">
              <label className="grid gap-1.5 text-[11px] text-dim">
                stratégie
                <Select
                  value={selectedId}
                  onValueChange={setSelectedId}
                >
                  <SelectTrigger className="font-mono">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="font-mono">
                    {BACKTESTS.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
              <label className="grid gap-1.5 text-[11px] text-dim">
                période
                <Select defaultValue="18m">
                  <SelectTrigger className="font-mono">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="font-mono">
                    <SelectItem value="3m">3 mois</SelectItem>
                    <SelectItem value="6m">6 mois</SelectItem>
                    <SelectItem value="12m">12 mois</SelectItem>
                    <SelectItem value="18m">18 mois (recommandé)</SelectItem>
                  </SelectContent>
                </Select>
              </label>
            </div>
            <DialogFooter>
              <Button onClick={launch} className="font-mono" disabled={launching}>
                <TerminalSquare className="size-4" />
                {launching ? "exécution…" : "exécuter"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Returns bars */}
        <TermWindow
          title="retours://strategies — 18 mois"
          right={
            <span className="text-[10px] uppercase tracking-widest text-dim">
              % capital
            </span>
          }
        >
          <div className="h-[250px] p-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bars} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10, fill: "var(--term-dim)" }}
                  tickLine={false}
                  axisLine={{ stroke: "var(--border)" }}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: "var(--term-dim)" }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v: number) => `${v}%`}
                  width={40}
                />
                <Tooltip
                  cursor={{ fill: "var(--term-green-soft)" }}
                  contentStyle={{
                    background: "var(--card)",
                    border: "1px solid var(--border)",
                    borderRadius: 6,
                    fontSize: 11,
                    fontFamily: "inherit",
                  }}
                />
                <Bar
                  dataKey="retour"
                  fill="var(--term-green)"
                  radius={[2, 2, 0, 0]}
                  maxBarSize={44}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </TermWindow>

        {/* Equity overlay */}
        <TermWindow
          title="equity://comparaison — normalisé"
          right={
            <span className="flex items-center gap-2 text-[10px] uppercase tracking-widest text-dim">
              <span className="inline-block size-2 rounded-sm bg-ok" /> momentum
              <span className="inline-block size-2 rounded-sm bg-warn" /> trend
              <span className="inline-block size-2 rounded-sm bg-ink" /> breakout
            </span>
          }
        >
          <div className="h-[250px] p-3">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={overlay} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="t"
                  tick={{ fontSize: 10, fill: "var(--term-dim)" }}
                  tickLine={false}
                  axisLine={{ stroke: "var(--border)" }}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: "var(--term-dim)" }}
                  tickLine={false}
                  axisLine={false}
                  domain={[90, "dataMax + 5"]}
                  width={40}
                />
                <Tooltip
                  contentStyle={{
                    background: "var(--card)",
                    border: "1px solid var(--border)",
                    borderRadius: 6,
                    fontSize: 11,
                    fontFamily: "inherit",
                  }}
                />
                <Line type="monotone" dataKey="momentum" stroke="var(--term-green)" strokeWidth={1.8} dot={false} />
                <Line type="monotone" dataKey="trend" stroke="var(--term-amber)" strokeWidth={1.8} dot={false} />
                <Line type="monotone" dataKey="breakout" stroke="var(--term-ink)" strokeWidth={1.6} strokeDasharray="5 3" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </TermWindow>
      </div>

      <div className="space-y-3">
        <SectionHeading
          marker="##"
          title="Table de comparaison"
          right={
            <span className="text-[10px] uppercase tracking-widest text-dim">
              {BACKTESTS.length} runs
            </span>
          }
        />
        <TermTable
          head={
            <>
              <TermHead>Stratégie</TermHead>
              <TermHead>Type</TermHead>
              <TermHead className="text-right">Rendement</TermHead>
              <TermHead className="text-right">Sharpe</TermHead>
              <TermHead className="text-right">Max DD</TermHead>
              <TermHead className="text-right">Win rate</TermHead>
              <TermHead className="text-right">Trades</TermHead>
              <TermHead className="text-right">Profit factor</TermHead>
            </>
          }
        >
          {BACKTESTS.map((b) => (
            <TermRow
              key={b.id}
              onClick={() => setSelectedId(b.id)}
              className={cn(selectedId === b.id && "bg-accent/60 hover:bg-accent/60")}
            >
              <TermCell>
                <span className="font-semibold text-ink">{b.name}</span>
              </TermCell>
              <TermCell className="text-dim">
                {STRATEGY_TYPE_LABEL[b.type]}
              </TermCell>
              <TermCell
                className={cn(
                  "text-right font-semibold",
                  b.returnPct >= 0 ? "text-ok" : "text-danger",
                )}
              >
                {fmtPct(b.returnPct)}
              </TermCell>
              <TermCell className="text-right tabular-nums">
                {b.sharpe.toFixed(2)}
              </TermCell>
              <TermCell className="text-right text-danger">
                {fmtPct(-b.maxDD)}
              </TermCell>
              <TermCell className="text-right text-dim">
                {b.winRate.toFixed(1)} %
              </TermCell>
              <TermCell className="text-right text-dim">
                {b.trades.toLocaleString("fr-FR")}
              </TermCell>
              <TermCell className="text-right">
                <Pill tone={b.profitFactor >= 1 ? "ok" : "danger"}>
                  {b.profitFactor.toFixed(2)}
                </Pill>
              </TermCell>
            </TermRow>
          ))}
        </TermTable>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <TermWindow title={`rapport://${selected.name}`}>
          <dl className="grid grid-cols-2 gap-px bg-border/60">
            {[
              ["Rendement net", fmtPct(selected.returnPct)],
              ["Sharpe (annualisé)", selected.sharpe.toFixed(2)],
              ["Sortino", selected.sortino.toFixed(2)],
              ["Calmar", selected.calmar.toFixed(2)],
              ["Max drawdown", fmtPct(-selected.maxDD)],
              ["Profit factor", selected.profitFactor.toFixed(2)],
              ["Gain / perte moyen", `${selected.avgWinLoss.toFixed(2)} ×`],
              ["Win rate", `${selected.winRate.toFixed(1)} %`],
              ["Perte max consécutive", `${selected.maxConsecLosses} trades`],
              ["Temps en marché", `${selected.timeInMarket.toFixed(1)} %`],
              ["Trades exécutés", selected.trades.toLocaleString("fr-FR")],
              ["Hors-échantillon", fmtPct(selected.oobReturnPct, 1)],
              ["Frais estimés", fmtSigned(-Math.round(selected.trades * 0.9))],
              ["Période", selected.period],
            ].map(([k, v]) => (
              <div key={k} className="bg-card px-3.5 py-2.5">
                <dt className="text-[10px] uppercase tracking-widest text-dim">
                  {k}
                </dt>
                <dd className="mt-0.5 text-[13px] font-semibold tabular-nums text-ink">
                  {v}
                </dd>
              </div>
            ))}
          </dl>
        </TermWindow>
        <TermWindow title="backtest://conclusions" accent="amber">
          <ul className="space-y-2.5 px-3.5 py-3 text-[11.5px] leading-relaxed">
            <li className="flex gap-2">
              <span className="text-ok">›</span>
              <span>
                <strong className="text-ink">momentum-ethusdt-1h</strong>{" "}
                domine sur le rendement ajusté du risque :{" "}
                <span className="text-dim">
                  Sharpe 1.84 pour un drawdown maîtrisé de 6.8 %.
                </span>
              </span>
            </li>
            <li className="flex gap-2">
              <span className="text-warn">›</span>
              <span>
                <strong className="text-ink">breakout-solusdt-15m</strong>{" "}
                génère le volume de trades le plus élevé — sensible aux frais
                et au slippage sur les marchés peu liquides.
              </span>
            </li>
            <li className="flex gap-2">
              <span className="text-ok">›</span>
              <span>
                <strong className="text-ink">ema-atr-arbusdt-30m</strong>{" "}
                présente le meilleur profit factor (1.90) — candidat idéal à
                l&apos;augmentation de capital alloué.
              </span>
            </li>
            <li className="flex gap-2">
              <span className="text-danger">›</span>
              <span>
                <strong className="text-ink">momentum-linkusdt-4h</strong>{" "}
                sous-performe (PF 0.91) — stratégie arrêtée, hypothèse de
                régime de marché invalide.
              </span>
            </li>
          </ul>
        </TermWindow>
      </div>
    </div>
  );
}
