import { Pill } from "@/components/terminal/Pill";
import { Stat } from "@/components/terminal/Stat";
import { TermCell, TermHead, TermRow, TermTable } from "@/components/terminal/TermTable";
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
  const totals = useMemo(() => {
    const notional = POSITIONS.reduce((a, p) => a + p.notional, 0);
    const pnl = POSITIONS.reduce((a, p) => a + p.pnl, 0);
    const margin = POSITIONS.reduce((a, p) => a + p.margin, 0);
    const longs = POSITIONS.filter((p) => p.side === "LONG").length;
    const shorts = POSITIONS.filter((p) => p.side === "SHORT").length;
    return { notional, pnl, margin, longs, shorts };
  }, []);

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
          value={String(POSITIONS.length)}
          hint="2 stratégies actives"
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
        {POSITIONS.map((p) => (
          <TermRow key={p.id}>
            <TermCell className="text-dim">{p.id}</TermCell>
            <TermCell>
              <span className="font-semibold text-ink">{p.strategy}</span>
            </TermCell>
            <TermCell className="text-ink">{p.pair}</TermCell>
            <TermCell className="text-right">
              <Pill tone={p.side === "LONG" ? "ok" : "warn"}>
                {p.side}
              </Pill>
            </TermCell>
            <TermCell className="text-right">{fmtNum(p.size, 2)}</TermCell>
            <TermCell className="text-right text-dim">
              {fmtPrice(p.entry)}
            </TermCell>
            <TermCell className="text-right text-dim">
              {fmtPrice(p.mark)}
            </TermCell>
            <TermCell className="text-right">
              <span
                className={cn(
                  "font-semibold tabular-nums",
                  p.pnl >= 0 ? "text-ok" : "text-danger",
                )}
              >
                {fmtSigned(p.pnl)}
                <span className="ml-1 text-[10.5px]">
                  ({fmtPct(p.pnlPct)})
                </span>
              </span>
            </TermCell>
            <TermCell className="text-right">{p.leverage}×</TermCell>
            <TermCell className="text-right text-dim">
              {fmtPrice(p.liquidation)}
            </TermCell>
          </TermRow>
        ))}
      </TermTable>

      <p className="text-[11px] text-dim">
        La colonne liquidation correspond au prix de déclenchement de la
        liquidation croisée. Les stops de protection sont armés par le
        risk-engine à l&apos;ouverture de chaque position.
      </p>
    </div>
  );
}
