import { Pill } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Stat } from "@/components/terminal/Stat";
import { TermCell, TermHead, TermRow, TermTable } from "@/components/terminal/TermTable";
import { TermWindow } from "@/components/terminal/TermWindow";
import { useAccountBalances, useAccountPositions } from "@/hooks/use-exchange";
import { useAllocation } from "@/hooks/use-business";
import { useAuth } from "@/hooks/use-auth";
import { DETAILED_ACCESS, SENSITIVE_ACCESS } from "@/lib/access";
import {
  getPortfolioAllocations,
  STRATEGIES,
  POSITIONS,
  fmtNum,
  fmtPct,
  fmtSigned,
  fmtUsd,
  lastKpis,
} from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import { AlertTriangle, TrendingDown, TrendingUp } from "lucide-react";
import { useMemo } from "react";

export function Portfolio() {
  const { canAccess, isViewer } = useAuth();
  // Masquage fin (Phase 5) : expositions/concentration → 55, structure d'allocation → 85
  const showDetailedPerf = canAccess(DETAILED_ACCESS);
  const showAllocation = canAccess(SENSITIVE_ACCESS);

  const { allocation: liveAllocation, isLoading: allocLoading } = useAllocation();
  const { balances, isLoading: balancesLoading } = useAccountBalances();
  const { positions: livePositions } = useAccountPositions();
  const kpis = useMemo(() => lastKpis(), []);
  const demoAllocs = useMemo(() => getPortfolioAllocations(), []);

  const real = liveAllocation !== undefined && (liveAllocation.positionCount > 0 || liveAllocation.balanceCount > 0);
  const alloc = liveAllocation;

  // Les replis démo/seeds ne sont visibles que par l'invité (viewer).
  // GOD observe le testnet IRC, les autres rôles le live — jamais de fake data.
  const demo = !real && isViewer;

  // Derived metrics from live allocation
  const equity = real ? alloc!.equity : demo ? kpis.equity : 0;
  const totalMargin = real ? alloc!.totalMargin : demo ? POSITIONS.reduce((a, p) => a + p.margin, 0) : 0;
  const availableCapital = real ? alloc!.availableCapital : demo ? kpis.equity - POSITIONS.reduce((a, p) => a + p.margin, 0) : 0;
  const reservedCapital = real ? alloc!.reservedCapital : demo ? POSITIONS.reduce((a, p) => a + p.margin, 0) : 0;
  const netExposure = real ? alloc!.netExposure : demo ? kpis.openNotional : 0;
  const grossExposure = real ? alloc!.grossExposure : demo ? POSITIONS.reduce((a, p) => a + p.notional, 0) : 0;
  const longExposure = real ? alloc!.longExposure : demo ? POSITIONS.filter((p) => p.side === "LONG").reduce((a, p) => a + p.notional, 0) : 0;
  const shortExposure = real ? alloc!.shortExposure : demo ? POSITIONS.filter((p) => p.side === "SHORT").reduce((a, p) => a + p.notional, 0) : 0;

  // Strategy allocation
  const stratAlloc = real
    ? alloc!.strategies
    : demo
      ? demoAllocs.map((a) => ({
          strategyId: a.strategyId,
          name: a.strategyName,
          type: "—",
          provider: a.provider,
          pair: a.pair,
          capital: a.capital,
          margin: (a.capital * 0.3),
          pnl: (a.pnlPct * a.capital) / 100,
          leverage: 3,
          status: "running",
          allocationPct: 0,
          unrealizedPnlPct: a.pnlPct,
        }))
      : [];

  // Asset allocation
  const assetAlloc = real
    ? alloc!.assets
    : demo
      ? (() => {
          const map: Record<string, { asset: string; notional: number; pnl: number; margin: number; count: number; allocationPct: number; isLong: boolean }> = {};
          for (const p of POSITIONS) {
            const asset = p.pair.split("/")[0];
            if (!map[asset]) map[asset] = { asset, notional: 0, pnl: 0, margin: 0, count: 0, allocationPct: 0, isLong: true };
            map[asset].notional += p.notional;
            map[asset].pnl += p.pnl;
            map[asset].margin += p.margin;
            map[asset].count += 1;
          }
          const totalN = Object.values(map).reduce((a, m) => a + m.notional, 0);
          return Object.values(map).map((m) => ({
            ...m,
            allocationPct: totalN > 0 ? (m.notional / totalN) * 100 : 0,
            isLong:
              POSITIONS.filter((p) => p.pair.startsWith(m.asset) && p.side === "LONG").reduce((a, p) => a + p.margin, 0) >
              POSITIONS.filter((p) => p.pair.startsWith(m.asset) && p.side === "SHORT").reduce((a, p) => a + p.margin, 0),
          }));
        })()
      : [];

  // Concentration
  const concentration = real
    ? alloc!.concentration
    : demo
      ? (() => {
          const maxStratPct = stratAlloc.length > 0 ? Math.max(...stratAlloc.map((s) => (s.capital / stratAlloc.reduce((a, x) => a + x.capital, 0)) * 100)) : 0;
          const maxAssetPct = assetAlloc.length > 0 ? Math.max(...assetAlloc.map((a) => a.allocationPct)) : 0;
          const hhi = stratAlloc.reduce((a, s) => {
            const pct = (s.capital / stratAlloc.reduce((x, y) => x + y.capital, 0)) * 100;
            return a + Math.pow(pct / 100, 2);
          }, 0);
          return { maxStrategyPct: maxStratPct, maxAssetPct: maxAssetPct, maxProviderPct: 0, hhi, isConcentrated: hhi > 0.25 || maxStratPct > 40 || maxAssetPct > 50, warningLevel: hhi > 0.25 ? ("concentrated" as const) : ("safe" as const) };
        })()
      : { maxStrategyPct: 0, maxAssetPct: 0, maxProviderPct: 0, hhi: 0, isConcentrated: false, warningLevel: "safe" as const };

  // Provider allocation (demo fallback — invité uniquement)
  const providerAlloc = real
    ? alloc!.providers
    : demo
      ? [
          { provider: "okx", margin: 14230, notional: 43238, pnl: -81.85, positionCount: 3, allocationPct: 55.2 },
          { provider: "binance", margin: 7310, notional: 36400, pnl: -14.7, positionCount: 3, allocationPct: 44.8 },
        ]
      : [];

  return (
    <div className="fade-up space-y-6">
      <div>
        <p className="text-[11px] text-dim">
          allocation &amp; répartition du capital · stratégie / actif / provider
        </p>
        <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
          Portefeuille / Allocation
        </h1>
      </div>

      {/* Top KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Stat
          label="Capital total"
          value={fmtUsd(equity, 0)}
          hint={real ? `${alloc!.strategyCount} stratégies` : `${stratAlloc.length} stratégies`}
        />
        <Stat
          label="Disponible"
          value={fmtUsd(Math.max(0, availableCapital), 0)}
          hint="non engagé"
        />
        <Stat
          label="Réservé (marge)"
          value={fmtUsd(reservedCapital, 0)}
          hint="positions ouvertes"
        />
        {showDetailedPerf && (
          <Stat
            label="Exposition nette"
            value={fmtUsd(Math.abs(netExposure), 0)}
            hint={netExposure >= 0 ? "net long" : "net short"}
          />
        )}
        {showDetailedPerf && (
          <Stat
            label="Exposition brute"
            value={fmtUsd(grossExposure, 0)}
            hint={equity > 0 ? `${fmtPct((totalMargin / equity) * 100)} du capital` : "aucune donnée live"}
          />
        )}
        {showDetailedPerf && (
          <Stat
            label="Concentration"
            value={`${(concentration.hhi * 1000).toFixed(0)}`}
            hint={`HHI · ${concentration.warningLevel}`}
            delta={concentration.isConcentrated ? "⚠" : undefined}
          />
        )}
      </div>

      {/* Long / Short Breakdown (55+) */}
      {showDetailedPerf && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-lg border bg-card p-3.5">
          <div className="flex items-center gap-2">
            <TrendingUp className="size-4 text-ok" />
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-dim">Long</span>
          </div>
          <p className="mt-1.5 text-[14px] font-bold tabular-nums text-ok">{fmtUsd(longExposure, 0)}</p>
        </div>
        <div className="rounded-lg border bg-card p-3.5">
          <div className="flex items-center gap-2">
            <TrendingDown className="size-4 text-warn" />
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-dim">Short</span>
          </div>
          <p className="mt-1.5 text-[14px] font-bold tabular-nums text-warn">{fmtUsd(shortExposure, 0)}</p>
        </div>
        <div className="rounded-lg border bg-card p-3.5">
          <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-dim">Net / Brute</span>
          <p className="mt-1.5 text-[14px] font-bold tabular-nums text-ink">
            {grossExposure > 0 ? `${(Math.abs(netExposure) / grossExposure * 100).toFixed(0)}%` : "—"}
          </p>
          <p className="text-[10px] text-dim">ratio net/brute</p>
        </div>
        <div className="rounded-lg border bg-card p-3.5">
          <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-dim">Nb positions</span>
          <p className="mt-1.5 text-[14px] font-bold tabular-nums text-ink">
            {real ? alloc!.positionCount : demo ? POSITIONS.length : 0}
          </p>
          <p className="text-[10px] text-dim">
            {real ? `${alloc!.balanceCount} balances` : demo ? "mode démo" : "aucune donnée live"}
          </p>
        </div>
      </div>}

      {/* Concentration Alert (55+) */}
      {showDetailedPerf && concentration.isConcentrated && (
        <div className="flex items-center gap-3 rounded-lg border border-warn/40 bg-warn/10 px-4 py-3">
          <AlertTriangle className="size-5 shrink-0 text-warn" />
          <div>
            <p className="text-[12.5px] font-semibold text-warn">Concentration élevée détectée</p>
            <p className="text-[11.5px] text-ink">
              {concentration.maxStrategyPct > 40 && `Stratégie dominante à ${concentration.maxStrategyPct.toFixed(1)}% · `}
              {concentration.maxAssetPct > 50 && `Actif surchargé à ${concentration.maxAssetPct.toFixed(1)}% · `}
              HHI = {(concentration.hhi * 1000).toFixed(0)} (seuil 250)
            </p>
          </div>
        </div>
      )}

      {showAllocation && <div className="grid gap-6 lg:grid-cols-2">
        {/* Allocation par stratégie (85+) */}
        <TermWindow title="allocation://strategies" className="lg:col-span-1">
          <div className="space-y-3 p-4">
            {stratAlloc.map((a) => {
              const pct = real ? a.allocationPct : stratAlloc.reduce((x, y) => x + y.capital, 0) > 0 ? (a.capital / stratAlloc.reduce((x, y) => x + y.capital, 0)) * 100 : 0;
              const tone =
                a.unrealizedPnlPct >= 5 ? "ok" :
                a.unrealizedPnlPct <= -5 ? "danger" : "warn";
              return (
                <div key={a.strategyId}>
                  <div className="mb-1 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-[12px] font-semibold text-ink">{a.name}</span>
                      <Pill tone={a.status === "running" ? "ok" : a.status === "paused" ? "warn" : "muted"} className="text-[9px]">
                        {a.status}
                      </Pill>
                    </div>
                    <div className="flex items-center gap-3 text-[11px]">
                      <span className={cn("font-semibold tabular-nums", a.pnl >= 0 ? "text-ok" : "text-danger")}>
                        {fmtSigned(a.pnl, 0)}
                      </span>
                      <span className="tabular-nums text-dim">{pct.toFixed(1)}%</span>
                    </div>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn("h-full rounded-full transition-all", tone === "danger" ? "bg-danger" : tone === "warn" ? "bg-warn" : "bg-ok")}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <p className="mt-0.5 text-[10px] text-dim">
                    {a.pair} · {a.provider.toUpperCase()} · marge {fmtUsd(a.margin, 0)} · levier {a.leverage}x
                  </p>
                </div>
              );
            })}
            {stratAlloc.length === 0 && (
              <p className="py-4 text-center text-[11px] text-dim">Aucune allocation — connectez un provider ou lancez des sessions IRC.</p>
            )}
          </div>
        </TermWindow>

        {/* Allocation par asset */}
        <TermWindow title="allocation://assets" accent="amber">
          <div className="divide-y divide-border/60">
            {assetAlloc.map((a) => (
              <div key={a.asset} className="flex items-center justify-between px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-[12px] font-semibold text-ink">{a.asset}</span>
                  <Pill tone={a.isLong ? "ok" : "warn"} className="text-[8px]">
                    {a.isLong ? "LONG" : "SHORT"}
                  </Pill>
                  <span className="text-[10px] text-dim">{a.count} pos.</span>
                </div>
                <div className="flex items-center gap-3 text-[11px]">
                  <span className={cn("font-semibold tabular-nums", a.pnl >= 0 ? "text-ok" : "text-danger")}>
                    {fmtSigned(a.pnl, 0)}
                  </span>
                  <span className="tabular-nums text-dim">{a.allocationPct.toFixed(1)}%</span>
                </div>
              </div>
            ))}
            {assetAlloc.length === 0 && (
              <div className="px-3.5 py-4 text-center text-[11px] text-dim">Aucun actif — synchronisez votre compte.</div>
            )}
          </div>
          <div className="border-t bg-muted/40 px-3.5 py-2.5 text-[10.5px] text-dim">
            Répartition de l&apos;exposition brute par actif. Alerte si &gt; 50%.
          </div>
        </TermWindow>
      </div>}

      {/* Provider Allocation (85+) */}
      {showAllocation && <TermWindow title="allocation://providers" accent="amber">
        <div className="divide-y divide-border/60">
          {providerAlloc.map((p) => (
            <div key={p.provider} className="flex items-center justify-between px-3.5 py-2.5">
              <div className="flex items-center gap-3">
                <span className="text-[12px] font-semibold text-ink uppercase">{p.provider}</span>
                <span className="text-[10px] text-dim">{p.positionCount} positions</span>
              </div>
              <div className="flex items-center gap-4 text-[11px]">
                <span className="tabular-nums text-dim">marge {fmtUsd(p.margin, 0)}</span>
                <span className="tabular-nums text-dim">{p.allocationPct.toFixed(1)}%</span>
                <span className={cn("font-semibold tabular-nums", p.pnl >= 0 ? "text-ok" : "text-danger")}>
                  PnL {fmtSigned(p.pnl, 0)}
                </span>
              </div>
            </div>
          ))}
          {providerAlloc.length === 0 && (
            <div className="px-3.5 py-4 text-center text-[11px] text-dim">Aucun provider synchronisé.</div>
          )}
        </div>
      </TermWindow>}

      {/* Balances (live only) */}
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
                <TermHead className="text-right">Valeur USD</TermHead>
              </>
            }
          >
            {balances.slice(0, 15).map((b) => (
              <TermRow key={`${b.provider}-${b.asset}`}>
                <TermCell className="text-dim uppercase text-[11px]">{b.provider}</TermCell>
                <TermCell className="font-semibold text-ink text-[11px]">{b.asset}</TermCell>
                <TermCell className="text-right text-dim text-[11px]">{fmtNum(b.free, 4)}</TermCell>
                <TermCell className="text-right text-dim text-[11px]">{fmtNum(b.locked, 4)}</TermCell>
                <TermCell className="text-right text-[11px]">{fmtNum(b.total, 4)}</TermCell>
                <TermCell className="text-right text-[11px]">{fmtUsd(b.usdValue, 2)}</TermCell>
              </TermRow>
            ))}
            {balances.length === 0 && (
              <TermRow className="hover:bg-transparent">
                <TermCell colSpan={6} className="py-6 text-center text-dim">
                  Aucune balance — synchronisez votre compte.
                </TermCell>
              </TermRow>
            )}
          </TermTable>
        </div>
      )}

      {/* PnL par stratégie (85+) */}
      {showAllocation && <>
      <SectionHeading
        marker="##"
        title={real ? "PnL par stratégie — live" : demo ? "PnL par stratégie (30 jours) — démo" : "PnL par stratégie"}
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
            <TermHead className="text-right">PnL</TermHead>
            <TermHead className="text-right">%</TermHead>
          </>
        }
      >
        {stratAlloc.map((a) => {
          const pct = real ? a.allocationPct : stratAlloc.reduce((x, y) => x + y.capital, 0) > 0 ? (a.capital / stratAlloc.reduce((x, y) => x + y.capital, 0)) * 100 : 0;
          return (
            <TermRow key={a.strategyId}>
              <TermCell>
                <span className="font-semibold text-ink text-[11px]">{a.name}</span>
              </TermCell>
              <TermCell className="text-dim text-[11px]">{a.pair}</TermCell>
              <TermCell className="text-dim uppercase text-[11px]">{a.provider}</TermCell>
              <TermCell className="text-right text-[11px]">{fmtUsd(a.capital, 0)}</TermCell>
              <TermCell className={cn("text-right font-semibold text-[11px]", a.pnl >= 0 ? "text-ok" : "text-danger")}>
                {fmtSigned(a.pnl, 0)}
              </TermCell>
              <TermCell className="text-right text-dim text-[11px]">{pct.toFixed(1)}%</TermCell>
            </TermRow>
          );
        })}
        {stratAlloc.length === 0 && (
          <TermRow className="hover:bg-transparent">
            <TermCell colSpan={6} className="py-6 text-center text-dim">Aucune donnée — connectez un provider ou lancez des sessions IRC.</TermCell>
          </TermRow>
        )}
        <TermRow className="bg-muted/40 font-semibold">
          <TermCell className="font-semibold text-ink text-[11px]">Total</TermCell>
          <TermCell className="text-dim text-[11px]">—</TermCell>
          <TermCell className="text-dim text-[11px]">—</TermCell>
          <TermCell className="text-right text-ink text-[11px]">{fmtUsd(stratAlloc.reduce((a, s) => a + s.capital, 0), 0)}</TermCell>
          <TermCell className={cn("text-right text-ink text-[11px]", stratAlloc.reduce((a, s) => a + s.pnl, 0) >= 0 ? "text-ok" : "text-danger")}>
            {fmtSigned(stratAlloc.reduce((a, s) => a + s.pnl, 0), 0)}
          </TermCell>
          <TermCell className="text-right text-ink text-[11px]">100%</TermCell>
        </TermRow>
      </TermTable>
      </>}
    </div>
  );
}
