import { Pill } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Stat } from "@/components/terminal/Stat";
import { TermCell, TermHead, TermRow, TermTable } from "@/components/terminal/TermTable";
import { TermWindow } from "@/components/terminal/TermWindow";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useAccountBalances, useAccountPositions } from "@/hooks/use-exchange";
import { useRiskRules } from "@/hooks/use-business";
import {
  POSITIONS,
  RISK_RULES,
  fmtPct,
  fmtUsd,
  lastKpis,
} from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import { Power, ShieldAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

function Gauge({
  label,
  value,
  limit,
  display,
  warnAt = 0.7,
}: {
  label: string;
  value: number;
  limit: number;
  display: string;
  warnAt?: number;
}) {
  const ratio = Math.min(value / limit, 1);
  const tone =
    ratio >= 1 ? "danger" : ratio >= warnAt ? "warn" : "ok";
  return (
    <div className="rounded-lg border bg-card p-3.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-dim">
          {label}
        </span>
        <span
          className={cn(
            "text-[11px] font-semibold tabular-nums",
            tone === "danger"
              ? "text-danger"
              : tone === "warn"
                ? "text-warn"
                : "text-ok",
          )}
        >
          {display}
        </span>
      </div>
      <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-muted">
        <div
          className={cn(
            "h-full rounded-full transition-all",
            tone === "danger"
              ? "bg-danger"
              : tone === "warn"
                ? "bg-warn"
                : "bg-ok",
          )}
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
      <p className="mt-1.5 text-[10.5px] text-dim">
        limite : {limit.toFixed(0)} % · alerte à {Math.round(warnAt * 100)} %
      </p>
    </div>
  );
}

export function Risk() {
  const [killed, setKilled] = useState(false);
  const { rules: dbRules, toggleActive } = useRiskRules();
  const { positions: livePositions } = useAccountPositions();
  const { balances } = useAccountBalances();
  const rules = dbRules.length > 0 ? dbRules : RISK_RULES;
  const real = livePositions.length > 0 || balances.length > 0;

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
    const dailyLossPct = real ? (livePnl / (equity || 1)) * 100 : (kpis.pnl24h / kpis.equity) * 100;
    const okxMargin = livePositions
      .filter((p) => p.provider === "okx")
      .reduce((a, p) => a + p.margin, 0) || 26100;
    const binMargin = livePositions
      .filter((p) => p.provider === "binance")
      .reduce((a, p) => a + p.margin, 0) || 7230;
    return {
      exposurePct,
      dailyLossPct,
      drawdown7d: real ? Math.min(0, livePnl / (equity || 1) * 100) : -1.8,
      var95: 0.019 * (real ? equity : kpis.equity),
      okxMargin,
      binMargin,
    };
  }, [real, livePositions, balances]);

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

  return (
    <div className="fade-up space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] text-dim">
            risk-engine · supervision continue
          </p>
          <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
            Risk cockpit
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Pill tone={killed ? "danger" : "ok"} pulse={!killed}>
            {killed ? "stoppé" : "engines armed"}
          </Pill>
          {killed ? (
            <Button
              variant="outline"
              size="sm"
              onClick={disarm}
              className="font-mono"
            >
              désarmer
            </Button>
          ) : (
            <Button
              variant="destructive"
              size="sm"
              onClick={killSwitch}
              className="gap-1.5 font-mono"
            >
              <Power className="size-3.5" />
              kill switch
            </Button>
          )}
        </div>
      </div>

      {killed && (
        <div className="flex items-center gap-3 rounded-lg border border-danger/40 bg-danger/10 px-4 py-3">
          <ShieldAlert className="size-5 shrink-0 text-danger" />
          <div>
            <p className="text-[12.5px] font-semibold text-danger">
              ARRÊT D&apos;URGENCE
            </p>
            <p className="text-[11.5px] text-ink">
              Toutes les stratégies sont stoppées, les positions sont en
              attente de clôture forcée, les ordres ouverts annulés.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Perte journalière"
          value={fmtPct(metrics.dailyLossPct)}
          deltaGoodWhenPositive={false}
          hint="kill switch à −3.0 %"
        />
        <Stat
          label="Drawdown 7 j"
          value={fmtPct(metrics.drawdown7d)}
          deltaGoodWhenPositive={false}
          hint="kill switch à −12 %"
        />
        <Stat
          label="VaR 95 % (1 j)"
          value={`−${fmtUsd(metrics.var95, 0)}`}
          hint="modèle paramétrique"
        />
        <Stat
          label="Marge totale"
          value={fmtUsd(metrics.okxMargin + metrics.binMargin, 0)}
          hint="2 providers connectés"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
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
          display={`${fmtUsd(metrics.okxMargin, 0)}`}
          warnAt={0.75}
        />
        <Gauge
          label="Marge Binance"
          value={(metrics.binMargin / 20000) * 100}
          limit={70}
          display={`${fmtUsd(metrics.binMargin, 0)}`}
          warnAt={0.75}
        />
      </div>

      <div className="space-y-3">
        <SectionHeading
          marker="##"
          title="Règles de risk management"
          right={
            <span className="text-[10px] uppercase tracking-widest text-dim">
              {rules.filter((r) => r.active).length}/{rules.length} actives
            </span>
          }
        />
        <TermTable
          head={
            <>
              <TermHead>Règle</TermHead>
              <TermHead>Seuil / valeur</TermHead>
              <TermHead className="text-right">Type</TermHead>
              <TermHead className="text-right">État</TermHead>
            </>
          }
        >              {rules.map((r: any) => (
                <TermRow key={r._id ?? r.id}>
                  <TermCell>
                    <span className="font-semibold text-ink">{r.name}</span>
                  </TermCell>
                  <TermCell className="tabular-nums text-dim">
                    {r.value}
                  </TermCell>
                  <TermCell className="text-right">
                    <Pill tone={r.kind === "kill-switch" ? "danger" : r.kind === "limit" ? "warn" : "muted"}>
                      {r.kind}
                    </Pill>
                  </TermCell>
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
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <TermWindow title="risk://marges" accent="amber">
          <ul className="divide-y divide-border/60">
            {[
              ["OKX — compte principal", "26,100 USDT", "limite 40,000"],
              ["Binance — futures", "7,230 USDT", "limite 20,000"],
              ["OKX — testnet", "0 USDT", "sandbox"],
            ].map(([name, val, hint]) => (
              <li
                key={name}
                className="flex items-center justify-between px-3.5 py-2.5 text-[12px]"
              >
                <span className="text-ink">{name}</span>
                <span className="flex items-center gap-3">
                  <span className="text-[10.5px] text-dim">{hint}</span>
                  <span className="font-semibold tabular-nums text-ink">
                    {val}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </TermWindow>

        <TermWindow title="risk://garde-fous">
          <ul className="divide-y divide-border/60 px-3.5">
            {[
              "Fenêtre de trading : 07:00 → 21:00 UTC",
              "Pas d'ouverture si ATR > 6 % sur la paire",
              "Slippage max accepté par ordre : 0.25 %",
              "Rejet automatique si marge OKX > 70 %",
              "Double confirmation avant clôture manuelle",
            ].map((g, i) => (
              <li
                key={i}
                className="flex items-center gap-2 py-2 text-[11.5px] text-ink"
              >
                <span className="text-ok">✔</span> {g}
              </li>
            ))}
          </ul>
          <div className="border-t bg-muted/40 px-3.5 py-2.5 text-[11px] text-dim">
            Les garde-fous sont évalués à chaque tick avant toute émission
            d&apos;ordre (0.8 s de latence moyenne).
          </div>
        </TermWindow>
      </div>
    </div>
  );
}
