import { Pill } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Stat } from "@/components/terminal/Stat";
import { TermCell, TermHead, TermRow, TermTable } from "@/components/terminal/TermTable";
import { TermWindow } from "@/components/terminal/TermWindow";
import { useAccountBalances, useAccountPositions } from "@/hooks/use-exchange";
import {
  getPortfolioAllocations,
  STRATEGIES,
  fmtNum,
  fmtPct,
  fmtSigned,
  fmtUsd,
  lastKpis,
} from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import { useMemo } from "react";

export function Portfolio() {
  const allocs = useMemo(() => getPortfolioAllocations(), []);
  const kpis = useMemo(() => lastKpis(), []);
  const totalCapital = allocs.reduce((a, p) => a + p.capital, 0);
  const active = STRATEGIES.filter((s) => s.status === "running");

  const { balances, isLoading: balancesLoading } = useAccountBalances();
  const { positions } = useAccountPositions();
  const real = balances.length > 0;
  const totalUsd = balances.reduce((a, b) => a + b.usdValue, 0);
  const positionPnl = positions.reduce((a, p) => a + p.unrealizedPnl, 0);

  return (
    <div className="fade-up space-y-6">
      <div>
        <p className="text-[11px] text-dim">
          allocation &amp; répartition du capital par stratégie
        </p>
        <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
          Portefeuille / Allocation
        </h1>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Capital total"
          value={fmtUsd(real ? totalUsd : totalCapital, 0)}
          hint={real ? "somme des balances exchange" : `${allocs.length} stratégies actives`}
        />
        <Stat
          label="Équité portfolio"
          value={fmtUsd(real ? totalUsd + positionPnl : kpis.equity, 0)}
          delta={real ? fmtSigned(positionPnl) : fmtPct(kpis.pnl30dPct)}
          hint={real ? "balances + PnL non réalisé" : undefined}
        />
        <Stat
          label="Exposition"
          value={fmtUsd(real ? positions.reduce((a, p) => a + p.margin * p.leverage, 0) : kpis.openNotional, 0)}
          hint={real ? `${positions.length} positions live` : "positions ouvertes"}
        />
        <Stat
          label="Actifs détenus"
          value={String(real ? balances.length : 4)}
          hint={real ? "sur les comptes connectés" : "BTC/ETH/SOL/LINK"}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <TermWindow title="allocation://repartition" className="lg:col-span-2">
          <div className="space-y-3 p-4">
            {allocs.map((a) => {
              const pct = (a.capital / totalCapital) * 100;
              const tone =
                a.riskScore >= 10
                  ? "danger"
                  : a.riskScore >= 7
                    ? "warn"
                    : "ok";
              return (
                <div key={a.strategyId}>
                  <div className="mb-1 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-[12px] font-semibold text-ink">
                        {a.strategyName}
                      </span>
                      <Pill tone={tone} className="text-[9px]">
                        risque {a.riskScore}/10
                      </Pill>
                    </div>
                    <div className="flex items-center gap-3 text-[11px]">
                      <span
                        className={cn(
                          "font-semibold tabular-nums",
                          a.pnlPct >= 0 ? "text-ok" : "text-danger",
                        )}
                      >
                        {fmtPct(a.pnlPct)}
                      </span>
                      <span className="tabular-nums text-dim">
                        {fmtUsd(a.capital, 0)}
                      </span>
                    </div>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all",
                        tone === "danger"
                          ? "bg-danger"
                          : tone === "warn"
                            ? "bg-warn"
                            : "bg-ok",
                      )}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <p className="mt-0.5 text-[10px] text-dim">
                    {a.pair} · {a.provider.toUpperCase()} · {pct.toFixed(1)} %
                  </p>
                </div>
              );
            })}
          </div>
        </TermWindow>

        <TermWindow title="allocation://risque" accent="amber">
          <div className="divide-y divide-border/60">
            {allocs.map((a) => {
              const riskColor =
                a.riskScore >= 10
                  ? "bg-danger"
                  : a.riskScore >= 7
                    ? "bg-warn"
                    : "bg-ok";
              return (
                <div
                  key={a.strategyId}
                  className="flex items-center justify-between px-3.5 py-2.5"
                >
                  <span className="text-[11.5px] font-semibold text-ink">
                    {a.strategyName.split("-")[0]}
                  </span>
                  <div className="flex items-center gap-2">
                    <div className="flex gap-0.5">
                      {Array.from({ length: 10 }, (_, i) => (
                        <span
                          key={i}
                          className={cn(
                            "size-1.5 rounded-sm",
                            i < a.riskScore ? riskColor : "bg-muted",
                          )}
                        />
                      ))}
                    </div>
                    <span className="text-[10px] tabular-nums text-dim">
                      {a.riskScore}/10
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="border-t bg-muted/40 px-3.5 py-2.5 text-[10.5px] text-dim">
            Score de risque = drawdown max × 1.2. Alerte si &ge; 10.
          </div>
        </TermWindow>
      </div>

      {real && (
        <div className="space-y-3">
          <SectionHeading marker="##" title="Balances comptes" />
          <TermTable
            head={
              <>
                <TermHead>Provider</TermHead>
                <TermHead>Actif</TermHead>
                <TermHead className="text-right">Libre</TermHead>
                <TermHead className="text-right">Verrouillé</TermHead>
                <TermHead className="text-right">Total</TermHead>
              </>
            }
          >
            {balances.slice(0, 12).map((b) => (
              <TermRow key={`${b.provider}-${b.asset}`}>
                <TermCell className="text-dim uppercase">{b.provider}</TermCell>
                <TermCell className="font-semibold text-ink">{b.asset}</TermCell>
                <TermCell className="text-right text-dim">{fmtNum(b.free, 4)}</TermCell>
                <TermCell className="text-right text-dim">{fmtNum(b.locked, 4)}</TermCell>
                <TermCell className="text-right">{fmtUsd(b.usdValue, 2)}</TermCell>
              </TermRow>
            ))}
            {balances.length === 0 && (
              <TermRow className="hover:bg-transparent">
                <TermCell colSpan={5} className="py-6 text-center text-dim">
                  Aucune balance — synchronisez votre compte.
                </TermCell>
              </TermRow>
            )}
          </TermTable>
        </div>
      )}

      <SectionHeading
        marker="##"
        title={real ? "PnL par stratégie (30 jours) — démo" : "PnL par stratégie (30 jours)"}
        right={
          <span className="text-[10px] uppercase tracking-widest text-dim">
            contribution au portfolio
          </span>
        }
      />
      <TermTable
        head={
          <>
            <TermHead>Stratégie</TermHead>
            <TermHead>Paire</TermHead>
            <TermHead>Provider</TermHead>
            <TermHead className="text-right">Capital</TermHead>
            <TermHead className="text-right">PnL 30 j</TermHead>
            <TermHead className="text-right">% Portfolio</TermHead>
          </>
        }
      >
        {allocs.map((a) => (
          <TermRow key={a.strategyId}>
            <TermCell>
              <span className="font-semibold text-ink">{a.strategyName}</span>
            </TermCell>
            <TermCell className="text-dim">{a.pair}</TermCell>
            <TermCell className="text-dim uppercase">
              {a.provider}
            </TermCell>
            <TermCell className="text-right">{fmtUsd(a.capital, 0)}</TermCell>
            <TermCell
              className={cn(
                "text-right font-semibold",
                a.pnlPct >= 0 ? "text-ok" : "text-danger",
              )}
            >
              {fmtSigned((a.pnlPct * a.capital) / 100, 0)}
            </TermCell>
            <TermCell className="text-right text-dim">
              {((a.capital / totalCapital) * 100).toFixed(1)} %
            </TermCell>
          </TermRow>
        ))}
        <TermRow className="bg-muted/40 font-semibold">
          <TermCell className="font-semibold text-ink">Total</TermCell>
          <TermCell className="text-dim">—</TermCell>
          <TermCell className="text-dim">—</TermCell>
          <TermCell className="text-right text-ink">
            {fmtUsd(totalCapital, 0)}
          </TermCell>
          <TermCell className="text-right text-ink">—</TermCell>
          <TermCell className="text-right text-ink">100 %</TermCell>
        </TermRow>
      </TermTable>
    </div>
  );
}
