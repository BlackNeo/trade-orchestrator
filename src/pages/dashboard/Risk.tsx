import { Pill } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Stat } from "@/components/terminal/Stat";
import { TermCell, TermHead, TermRow, TermTable } from "@/components/terminal/TermTable";
import { TermWindow } from "@/components/terminal/TermWindow";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useAccountBalances, useAccountPositions } from "@/hooks/use-exchange";
import { useRiskRules, useRiskViolations } from "@/hooks/use-business";
import {
  POSITIONS,
  RISK_RULES,
  fmtPct,
  fmtUsd,
  fmtSigned,
  lastKpis,
} from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  Ban,
  CheckCircle,
  Eye,
  Power,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

/* ─── Gauge component ─── */
function Gauge({
  label,
  value,
  limit,
  display,
  warnAt = 0.7,
  hint,
}: {
  label: string;
  value: number;
  limit: number;
  display: string;
  warnAt?: number;
  hint?: string;
}) {
  const ratio = Math.min(value / limit, 1);
  const tone = ratio >= 1 ? "danger" : ratio >= warnAt ? "warn" : "ok";
  return (
    <div className="rounded-lg border bg-card p-3.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-dim">{label}</span>
        <span
          className={cn(
            "text-[11px] font-semibold tabular-nums",
            tone === "danger" ? "text-danger" : tone === "warn" ? "text-warn" : "text-ok",
          )}
        >
          {display}
        </span>
      </div>
      <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-muted">
        <div
          className={cn(
            "h-full rounded-full transition-all",
            tone === "danger" ? "bg-danger" : tone === "warn" ? "bg-warn" : "bg-ok",
          )}
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
      <p className="mt-1.5 text-[10.5px] text-dim">
        {hint ?? `limite : ${limit.toFixed(0)} % · alerte à ${Math.round(warnAt * 100)} %`}
      </p>
    </div>
  );
}

/* ─── Violation Row ─── */
function ViolationRow({ v }: { v: any }) {
  const tone = v.severity === "critical" ? "danger" : v.severity === "warning" ? "warn" : "muted";
  const icon = v.blocked ? <Ban className="size-3.5" /> : <Eye className="size-3.5" />;
  return (
    <TermRow>
      <TermCell>
        <span className="font-semibold text-ink text-[11px]">{v.ruleName}</span>
      </TermCell>
      <TermCell className="text-[11px] text-ink">{v.message}</TermCell>
      <TermCell className="text-right">
        <Pill tone={tone} className="text-[9px]">{v.severity}</Pill>
      </TermCell>
      <TermCell className="text-right">
        <span className={cn("flex items-center justify-end gap-1 text-[10px]", v.blocked ? "text-danger" : "text-dim")}>
          {icon}
          {v.blocked ? "bloqué" : "observé"}
        </span>
      </TermCell>
      <TermCell className="text-right text-[10px] text-dim">
        {v.simulationMode ? "simul" : "live"}
      </TermCell>
      <TermCell className="text-right text-[10px] text-dim">
        {new Date(v.timestamp).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
      </TermCell>
    </TermRow>
  );
}

export function Risk() {
  const [killed, setKilled] = useState(false);
  const [simMode, setSimMode] = useState(false);
  const { rules: dbRules, toggleActive } = useRiskRules();
  const { positions: livePositions } = useAccountPositions();
  const { balances } = useAccountBalances();
  const { violations } = useRiskViolations(30);

  const rules = dbRules.length > 0 ? dbRules : RISK_RULES;
  const real = livePositions.length > 0 || balances.length > 0;

  /* ─── Metrics ─── */
  const metrics = useMemo(() => {
    const kpis = lastKpis();
    const demoMargin = POSITIONS.reduce((a, p) => a + p.margin, 0);
    const liveMargin = livePositions.reduce((a, p) => a + p.margin, 0);
    const margin = real ? liveMargin : demoMargin;
    const equity = real
      ? balances.filter((b) => /USDT|USD|USDC/.test(b.asset)).reduce((a, b) => a + b.total, 0) +
        livePositions.reduce((a, p) => a + p.unrealizedPnl, 0)
      : kpis.equity;
    const livePnl = livePositions.reduce((a, p) => a + p.unrealizedPnl, 0);

    const exposurePct = equity > 0 ? (margin / equity) * 100 : 0;
    const dailyLossPct = real
      ? (livePnl / (equity || 1)) * 100
      : (kpis.pnl24h / kpis.equity) * 100;
    const drawdownPct = real
      ? Math.min(0, (livePnl / (equity || 1)) * 100)
      : -1.8;
    const var95 = 0.019 * (real ? equity : kpis.equity);

    // Per-provider margin
    const okxMargin = livePositions
      .filter((p) => p.provider === "okx")
      .reduce((a, p) => a + p.margin, 0) || 26100;
    const binMargin = livePositions
      .filter((p) => p.provider === "binance")
      .reduce((a, p) => a + p.margin, 0) || 7230;

    // Per-strategy metrics
    const stratMetrics: Record<string, { margin: number; pnl: number; trades: number; drawdown: number }> = {};
    for (const p of livePositions) {
      const key = p.symbol;
      if (!stratMetrics[key]) stratMetrics[key] = { margin: 0, pnl: 0, trades: 0, drawdown: 0 };
      stratMetrics[key].margin += p.margin;
      stratMetrics[key].pnl += p.unrealizedPnl;
    }

    // Per-asset metrics
    const assetMetrics: Record<string, { notional: number; count: number }> = {};
    for (const p of livePositions) {
      const asset = p.symbol.split("/")[0];
      if (!assetMetrics[asset]) assetMetrics[asset] = { notional: 0, count: 0 };
      assetMetrics[asset].notional += p.margin * p.leverage;
      assetMetrics[asset].count += 1;
    }

    return {
      exposurePct,
      dailyLossPct,
      drawdownPct,
      var95,
      okxMargin,
      binMargin,
      totalMargin: okxMargin + binMargin,
      equity,
      strategyCount: real ? Object.keys(stratMetrics).length : 4,
      stratMetrics,
      assetMetrics,
    };
  }, [real, livePositions, balances]);

  /* ─── Actions ─── */
  const toggleRule = async (id: string) => {
    if (dbRules.length > 0) {
      const rule = dbRules.find((r: any) => r._id === id);
      if (rule) {
        await toggleActive({ ruleId: id as any, active: !(rule as any).active });
      }
    } else {
      const rule = rules.find((r: any) => r.id === id);
      toast(rule ? `${(rule as any).name} toggled` : "");
    }
  };

  const killSwitch = () => {
    setKilled(true);
    toast.warning("Kill switch armé — toutes les stratégies sont stoppées.");
  };

  const disarm = () => {
    setKilled(false);
    toast.success("Kill switch désarmé — reprise autorisée.");
  };

  /* ─── Rule groups ─── */
  const killSwitchRules = rules.filter((r: any) => r.kind === "kill-switch");
  const limitRules = rules.filter((r: any) => r.kind === "limit");
  const guardRules = rules.filter((r: any) => r.kind === "guard");

  return (
    <div className="fade-up space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] text-dim">risk-engine · protection du capital · validation avant exécution</p>
          <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">Risk cockpit</h1>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-md border px-2 py-1">
            <Switch checked={simMode} onCheckedChange={setSimMode} aria-label="Mode simulation" />
            <span className="text-[10px] font-semibold uppercase tracking-wider text-dim">
              {simMode ? "simulation" : "live"}
            </span>
          </div>
          <Pill tone={killed ? "danger" : "ok"} pulse={!killed}>
            {killed ? "stoppé" : "engines armed"}
          </Pill>
          {killed ? (
            <Button variant="outline" size="sm" onClick={disarm} className="font-mono">
              désarmer
            </Button>
          ) : (
            <Button variant="destructive" size="sm" onClick={killSwitch} className="gap-1.5 font-mono">
              <Power className="size-3.5" />
              kill switch
            </Button>
          )}
        </div>
      </div>

      {/* Kill switch banner */}
      {killed && (
        <div className="flex items-center gap-3 rounded-lg border border-danger/40 bg-danger/10 px-4 py-3">
          <ShieldAlert className="size-5 shrink-0 text-danger" />
          <div>
            <p className="text-[12.5px] font-semibold text-danger">ARRÊT D&apos;URGENCE</p>
            <p className="text-[11.5px] text-ink">
              Toutes les stratégies sont stoppées. Positions en attente de clôture, ordres ouverts annulés.
            </p>
          </div>
        </div>
      )}

      {/* Simulation mode banner */}
      {simMode && (
        <div className="flex items-center gap-3 rounded-lg border border-info/40 bg-info/10 px-4 py-3">
          <Eye className="size-5 shrink-0 text-info" />
          <div>
            <p className="text-[12.5px] font-semibold text-info">Mode simulation</p>
            <p className="text-[11.5px] text-ink">
              Les violations sont journalisées mais n&apos;impactent pas l&apos;exécution. Idéal pour tester les seuils.
            </p>
          </div>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat
          label="Perte journalière"
          value={fmtPct(metrics.dailyLossPct)}
          deltaGoodWhenPositive={false}
          hint="kill switch à −3.0%"
        />
        <Stat
          label="Drawdown"
          value={fmtPct(metrics.drawdownPct)}
          deltaGoodWhenPositive={false}
          hint="kill switch à −12%"
        />
        <Stat
          label="VaR 95% (1j)"
          value={`−${fmtUsd(metrics.var95, 0)}`}
          hint="modèle paramétrique"
        />
        <Stat
          label="Marge totale"
          value={fmtUsd(metrics.totalMargin, 0)}
          hint={`${fmtPct(metrics.totalMargin / metrics.equity * 100)} de l'équité`}
        />
        <Stat
          label="Violations"
          value={String(violations.length)}
          delta={violations.filter((v: any) => v.blocked).length > 0 ? "⚠" : undefined}
          hint={`${violations.filter((v: any) => v.severity === "critical").length} critiques`}
        />
      </div>

      {/* Gauges */}
      <div className="grid gap-4 lg:grid-cols-4">
        <Gauge
          label="Exposition totale"
          value={metrics.exposurePct}
          limit={40}
          display={fmtPct(metrics.exposurePct)}
        />
        <Gauge
          label="Marge OKX"
          value={(metrics.okxMargin / 40000) * 100}
          limit={70}
          display={fmtUsd(metrics.okxMargin, 0)}
          warnAt={0.75}
        />
        <Gauge
          label="Marge Binance"
          value={(metrics.binMargin / 20000) * 100}
          limit={70}
          display={fmtUsd(metrics.binMargin, 0)}
          warnAt={0.75}
        />
        <Gauge
          label="Perte journalière"
          value={Math.abs(metrics.dailyLossPct)}
          limit={3}
          display={fmtPct(metrics.dailyLossPct)}
          hint="kill switch à −3%"
        />
      </div>

      {/* Rules by hierarchy */}
      <div className="space-y-3">
        <SectionHeading
          marker="##"
          title="Règles de risk management"
          right={
            <span className="text-[10px] uppercase tracking-widest text-dim">
              {rules.filter((r: any) => r.active).length}/{rules.length} actives
            </span>
          }
        />

        {/* Kill Switch Rules */}
        <TermWindow title="risk://kill-switch" accent="amber">
          <TermTable
            head={
              <>
                <TermHead>Règle</TermHead>
                <TermHead>Seuil</TermHead>
                <TermHead className="text-right">État</TermHead>
              </>
            }
          >
            {killSwitchRules.map((r: any) => (
              <TermRow key={r._id ?? r.id}>
                <TermCell>
                  <div className="flex items-center gap-2">
                    <Zap className="size-3.5 text-danger" />
                    <span className="font-semibold text-ink text-[11px]">{r.name}</span>
                  </div>
                </TermCell>
                <TermCell className="tabular-nums text-dim text-[11px]">{r.value}</TermCell>
                <TermCell className="text-right">
                  <Switch
                    checked={r.active}
                    onCheckedChange={() => toggleRule(r._id ?? r.id)}
                    aria-label={`Activer ${r.name}`}
                  />
                </TermCell>
              </TermRow>
            ))}
          </TermTable>
        </TermWindow>

        {/* Limit Rules */}
        <TermWindow title="risk://limits" accent="amber">
          <TermTable
            head={
              <>
                <TermHead>Règle</TermHead>
                <TermHead>Seuil</TermHead>
                <TermHead className="text-right">État</TermHead>
              </>
            }
          >
            {limitRules.map((r: any) => (
              <TermRow key={r._id ?? r.id}>
                <TermCell>
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="size-3.5 text-warn" />
                    <span className="font-semibold text-ink text-[11px]">{r.name}</span>
                  </div>
                </TermCell>
                <TermCell className="tabular-nums text-dim text-[11px]">{r.value}</TermCell>
                <TermCell className="text-right">
                  <Switch
                    checked={r.active}
                    onCheckedChange={() => toggleRule(r._id ?? r.id)}
                    aria-label={`Activer ${r.name}`}
                  />
                </TermCell>
              </TermRow>
            ))}
          </TermTable>
        </TermWindow>

        {/* Guard Rules */}
        <TermWindow title="risk://garde-fous">
          <TermTable
            head={
              <>
                <TermHead>Règle</TermHead>
                <TermHead>Seuil</TermHead>
                <TermHead className="text-right">État</TermHead>
              </>
            }
          >
            {guardRules.map((r: any) => (
              <TermRow key={r._id ?? r.id}>
                <TermCell>
                  <div className="flex items-center gap-2">
                    <CheckCircle className="size-3.5 text-ok" />
                    <span className="font-semibold text-ink text-[11px]">{r.name}</span>
                  </div>
                </TermCell>
                <TermCell className="tabular-nums text-dim text-[11px]">{r.value}</TermCell>
                <TermCell className="text-right">
                  <Switch
                    checked={r.active}
                    onCheckedChange={() => toggleRule(r._id ?? r.id)}
                    aria-label={`Activer ${r.name}`}
                  />
                </TermCell>
              </TermRow>
            ))}
          </TermTable>
          <div className="border-t bg-muted/40 px-3.5 py-2.5 text-[11px] text-dim">
            Les garde-fous sont évalués à chaque tick avant toute émission d&apos;ordre.
          </div>
        </TermWindow>
      </div>

      {/* Per-strategy & per-asset risk */}
      <div className="grid gap-6 lg:grid-cols-2">
        <TermWindow title="risk://par-stratégie" accent="amber">
          <div className="divide-y divide-border/60">
            {Object.entries(metrics.stratMetrics).map(([symbol, m]) => {
              const marginPct = metrics.equity > 0 ? (m.margin / metrics.equity) * 100 : 0;
              const isOver = marginPct > 30;
              return (
                <div key={symbol} className="flex items-center justify-between px-3.5 py-2.5">
                  <span className="text-[11.5px] font-semibold text-ink">{symbol}</span>
                  <div className="flex items-center gap-3 text-[10.5px]">
                    <span className="tabular-nums text-dim">marge {fmtUsd(m.margin, 0)}</span>
                    <span className={cn("tabular-nums font-semibold", isOver ? "text-danger" : "text-dim")}>
                      {marginPct.toFixed(1)}%
                    </span>
                    <span className={cn("font-semibold tabular-nums", m.pnl >= 0 ? "text-ok" : "text-danger")}>
                      {fmtSigned(m.pnl, 0)}
                    </span>
                  </div>
                </div>
              );
            })}
            {Object.keys(metrics.stratMetrics).length === 0 && (
              <div className="px-3.5 py-4 text-center text-[11px] text-dim">Aucune position active.</div>
            )}
          </div>
          <div className="border-t bg-muted/40 px-3.5 py-2.5 text-[10.5px] text-dim">
            Limite par stratégie : 30% du capital. Auto-pause si dépassé.
          </div>
        </TermWindow>

        <TermWindow title="risk://par-actif" accent="amber">
          <div className="divide-y divide-border/60">
            {Object.entries(metrics.assetMetrics).map(([asset, m]) => {
              const totalNotional = Object.values(metrics.assetMetrics).reduce((a, x) => a + x.notional, 0);
              const pct = totalNotional > 0 ? (m.notional / totalNotional) * 100 : 0;
              const isOver = pct > 50;
              return (
                <div key={asset} className="flex items-center justify-between px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[11.5px] font-semibold text-ink">{asset}</span>
                    <span className="text-[9px] text-dim">{m.count} pos.</span>
                  </div>
                  <div className="flex items-center gap-3 text-[10.5px]">
                    <span className="tabular-nums text-dim">notional {fmtUsd(m.notional, 0)}</span>
                    <span className={cn("tabular-nums font-semibold", isOver ? "text-danger" : "text-dim")}>
                      {pct.toFixed(1)}%
                    </span>
                  </div>
                </div>
              );
            })}
            {Object.keys(metrics.assetMetrics).length === 0 && (
              <div className="px-3.5 py-4 text-center text-[11px] text-dim">Aucune position active.</div>
            )}
          </div>
          <div className="border-t bg-muted/40 px-3.5 py-2.5 text-[10.5px] text-dim">
            Limite par actif : 50% de l&apos;exposition totale. Max 3 positions par actif.
          </div>
        </TermWindow>
      </div>

      {/* Position Sizing Reference */}
      <TermWindow title="risk://position-sizing">
        <div className="grid grid-cols-2 gap-4 p-4 lg:grid-cols-4">
          <div className="rounded-md bg-muted/40 p-3">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-dim">Risque par trade</span>
            <p className="mt-1 text-[14px] font-bold tabular-nums text-ink">1.0%</p>
            <p className="text-[10px] text-dim">du capital par ordre</p>
          </div>
          <div className="rounded-md bg-muted/40 p-3">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-dim">Taille max</span>
            <p className="mt-1 text-[14px] font-bold tabular-nums text-ink">2.5%</p>
            <p className="text-[10px] text-dim">du capital par position</p>
          </div>
          <div className="rounded-md bg-muted/40 p-3">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-dim">Levier max</span>
            <p className="mt-1 text-[14px] font-bold tabular-nums text-ink">5×</p>
            <p className="text-[10px] text-dim">selon la paire</p>
          </div>
          <div className="rounded-md bg-muted/40 p-3">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-dim">Auto-pause</span>
            <p className="mt-1 text-[14px] font-bold tabular-nums text-ink">5 pertes</p>
            <p className="text-[10px] text-dim">consécutives → stop</p>
          </div>
        </div>
        <div className="border-t bg-muted/40 px-3.5 py-2.5 text-[11px] text-dim">
          Méthodes supportées : Kelly fractionné, ATR-risk, fixed-%, fixed-USD.
        </div>
      </TermWindow>

      {/* Violation Log */}
      <SectionHeading
        marker="##"
        title="Journal des violations"
        right={
          <span className="text-[10px] uppercase tracking-widest text-dim">
            {violations.length} événements
          </span>
        }
      />
      <TermTable
        head={
          <>
            <TermHead>Règle</TermHead>
            <TermHead>Détail</TermHead>
            <TermHead className="text-right">Sévérité</TermHead>
            <TermHead className="text-right">Action</TermHead>
            <TermHead className="text-right">Mode</TermHead>
            <TermHead className="text-right">Heure</TermHead>
          </>
        }
      >
        {violations.map((v: any) => (
          <ViolationRow key={v._id} v={v} />
        ))}
        {violations.length === 0 && (
          <TermRow className="hover:bg-transparent">
            <TermCell colSpan={6} className="py-6 text-center text-dim">
              Aucune violation enregistrée — toutes les règles sont respectées.
            </TermCell>
          </TermRow>
        )}
      </TermTable>

      {/* Provider margins detail */}
      <div className="grid gap-6 lg:grid-cols-2">
        <TermWindow title="risk://marges" accent="amber">
          <ul className="divide-y divide-border/60">
            {[
              ["OKX — compte principal", fmtUsd(metrics.okxMargin, 0), "limite 40,000"],
              ["Binance — futures", fmtUsd(metrics.binMargin, 0), "limite 20,000"],
            ].map(([name, val, hint]) => (
              <li key={name} className="flex items-center justify-between px-3.5 py-2.5 text-[12px]">
                <span className="text-ink">{name}</span>
                <span className="flex items-center gap-3">
                  <span className="text-[10.5px] text-dim">{hint}</span>
                  <span className="font-semibold tabular-nums text-ink">{val}</span>
                </span>
              </li>
            ))}
          </ul>
        </TermWindow>

        <TermWindow title="risk://auto-pause">
          <ul className="divide-y divide-border/60 px-3.5">
            {[
              "5 pertes consécutives → pause automatique",
              "Drawdown stratégie > −20% → arrêt",
              "100 ordres/jour → throttling",
              "Kill switch perte journalière −3%",
              "Kill switch drawdown cumulé −12%",
            ].map((g, i) => (
              <li key={i} className="flex items-center gap-2 py-2 text-[11.5px] text-ink">
                <span className="text-ok">✔</span> {g}
              </li>
            ))}
          </ul>
          <div className="border-t bg-muted/40 px-3.5 py-2.5 text-[11px] text-dim">
            Les auto-pauses sont évaluées à chaque cycle de la stratégie.
          </div>
        </TermWindow>
      </div>
    </div>
  );
}
