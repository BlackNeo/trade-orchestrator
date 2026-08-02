import { Pill } from "@/components/terminal/Pill";
import { Stat } from "@/components/terminal/Stat";
import { TermCell, TermHead, TermRow, TermTable } from "@/components/terminal/TermTable";
import { useAccountPositions } from "@/hooks/use-exchange";
import {
  POSITIONS,
  fmtNum,
  fmtPct,
  fmtPrice,
  fmtSigned,
  fmtUsd,
} from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import { useMemo } from "react";

export function Positions() {
  const { positions: livePositions, isLoading } = useAccountPositions();
  const real = livePositions.length > 0;
  const rows = real ? livePositions : POSITIONS;

  const totals = useMemo(() => {
    const notional = rows.reduce((a, p: any) => a + p.size * (p.mark ?? p.markPrice ?? 0), 0);
    const pnl = rows.reduce((a, p: any) => a + (p.pnl ?? p.unrealizedPnl ?? 0), 0);
    const margin = rows.reduce((a, p: any) => a + (p.margin ?? 0), 0);
    const longs = rows.filter((p: any) => p.side === "LONG").length;
    const shorts = rows.filter((p: any) => p.side === "SHORT").length;
    return { notional, pnl, margin, longs, shorts };
  }, [rows]);

  return (
    <div className="fade-up space-y-6">
      <div>
        <p className="text-[11px] text-dim">
          positions ouvertes · snapshot 09:20 UTC
        </p>
        <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
          Positions
        </h1>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="PnL positions"
          value={fmtSigned(totals.pnl)}
          delta={fmtSigned(totals.pnl)}
          hint={real ? "données live" : "démo"}
        />
        <Stat
          label="Exposition"
          value={fmtUsd(totals.notional, 0)}
          hint="notionnel brut"
        />
        <Stat
          label="Marge utilisée"
          value={fmtUsd(totals.margin, 0)}
          hint={`${totals.longs} long · ${totals.shorts} short`}
        />
        <Stat
          label="Positions"
          value={String(rows.length)}
          hint={real ? `${livePositions.length} depuis l'exchange` : "démo"}
        />
      </div>

      <TermTable
        head={
          <>
            <TermHead>ID</TermHead>
            <TermHead>Stratégie</TermHead>
            <TermHead>Paire</TermHead>
            <TermHead className="text-right">Côté</TermHead>
            <TermHead className="text-right">Taille</TermHead>
            <TermHead className="text-right">Entrée</TermHead>
            <TermHead className="text-right">Mark</TermHead>
            <TermHead className="text-right">PnL</TermHead>
            <TermHead className="text-right">Lev.</TermHead>
            <TermHead className="text-right">Liquidation</TermHead>
          </>
        }
      >
        {rows.map((p: any, i: number) => {
          const id = p.id ?? `live-${i}`;
          const strategy = p.strategy ?? `${p.provider ?? ""}-${p.symbol ?? ""}`.toUpperCase();
          const pair = p.pair ?? p.symbol ?? "—";
          const size = p.size ?? 0;
          const entry = p.entry ?? p.entryPrice ?? 0;
          const mark = p.mark ?? p.markPrice ?? 0;
          const pnl = p.pnl ?? p.unrealizedPnl ?? 0;
          const pnlPct = p.pnlPct ?? (entry > 0 ? (mark - entry) / entry * 100 : 0);
          const leverage = p.leverage ?? 1;
          const liquidation = p.liquidation ?? p.liquidationPrice ?? 0;
          return (
            <TermRow key={id}>
              <TermCell className="text-dim">{id}</TermCell>
              <TermCell>
                <span className="font-semibold text-ink">{strategy}</span>
              </TermCell>
              <TermCell className="text-ink">{pair}</TermCell>
              <TermCell className="text-right">
                <Pill tone={p.side === "LONG" ? "ok" : "warn"}>
                  {p.side}
                </Pill>
              </TermCell>
              <TermCell className="text-right">{fmtNum(size, 2)}</TermCell>
              <TermCell className="text-right text-dim">
                {fmtPrice(entry)}
              </TermCell>
              <TermCell className="text-right text-dim">
                {fmtPrice(mark)}
              </TermCell>
              <TermCell className="text-right">
                <span
                  className={cn(
                    "font-semibold tabular-nums",
                    pnl >= 0 ? "text-ok" : "text-danger",
                  )}
                >
                  {fmtSigned(pnl)}
                  {pnlPct !== 0 && (
                    <span className="ml-1 text-[10.5px]">
                      ({fmtPct(pnlPct)})
                    </span>
                  )}
                </span>
              </TermCell>
              <TermCell className="text-right">{leverage}×</TermCell>
              <TermCell className="text-right text-dim">
                {liquidation ? fmtPrice(liquidation) : "—"}
              </TermCell>
            </TermRow>
          );
        })}
        {rows.length === 0 && (
          <TermRow className="hover:bg-transparent">
            <TermCell colSpan={10} className="py-8 text-center text-dim">
              {isLoading
                ? "Chargement des positions..."
                : "Aucune position ouverte — connectez une clé API et synchronisez."}
            </TermCell>
          </TermRow>
        )}
      </TermTable>

      <p className="text-[11px] text-dim">
        La colonne liquidation correspond au prix de déclenchement de la
        liquidation croisée. Les stops de protection sont armés par le
        risk-engine à l&apos;ouverture de chaque position.
      </p>
    </div>
  );
}
