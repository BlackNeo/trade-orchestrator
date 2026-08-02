import { Pill, type PillTone } from "@/components/terminal/Pill";
import { TermCell, TermHead, TermRow, TermTable } from "@/components/terminal/TermTable";
import { Input } from "@/components/ui/input";
import {
  ORDERS,
  fmtNum,
  fmtPrice,
  type OrderStatus,
} from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import { Search } from "lucide-react";
import { useMemo, useState } from "react";

const FILTERS: ("all" | OrderStatus)[] = [
  "all",
  "filled",
  "open",
  "canceled",
  "rejected",
];

const STATUS_TONE: Record<OrderStatus, PillTone> = {
  filled: "ok",
  open: "warn",
  canceled: "muted",
  rejected: "danger",
};

export function Orders() {
  const [filter, setFilter] = useState<"all" | OrderStatus>("all");
  const [q, setQ] = useState("");

  const rows = useMemo(() => {
    return ORDERS.filter((o) => {
      const okStatus = filter === "all" || o.status === filter;
      const okQuery =
        q.trim() === "" ||
        o.id.toLowerCase().includes(q.toLowerCase()) ||
        o.strategy.toLowerCase().includes(q.toLowerCase()) ||
        o.pair.toLowerCase().includes(q.toLowerCase());
      return okStatus && okQuery;
    });
  }, [filter, q]);

  return (
    <div className="fade-up space-y-6">
      <div>
        <p className="text-[11px] text-dim">
          flux d&apos;ordres · passerelles OKX / Binance
        </p>
        <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
          Ordres
        </h1>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={cn(
                "rounded-md border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide transition-colors",
                filter === f
                  ? "border-ok/40 bg-accent text-ink"
                  : "border-border bg-card text-dim hover:text-ink",
              )}
            >
              {f}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-dim" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="rechercher id, stratégie, paire…"
            className="h-8 w-64 pl-8 font-mono text-[12px]"
          />
        </div>
      </div>

      <TermTable
        head={
          <>
            <TermHead>ID ordre</TermHead>
            <TermHead>Heure</TermHead>
            <TermHead>Stratégie</TermHead>
            <TermHead>Paire</TermHead>
            <TermHead className="text-right">Côté</TermHead>
            <TermHead className="text-right">Type</TermHead>
            <TermHead className="text-right">Prix</TermHead>
            <TermHead className="text-right">Qté</TermHead>
            <TermHead className="text-right">Statut</TermHead>
          </>
        }
      >
        {rows.map((o) => (
          <TermRow key={o.id}>
            <TermCell className="text-dim">{o.id}</TermCell>
            <TermCell className="text-dim">{o.time}</TermCell>
            <TermCell>
              <span className="font-semibold text-ink">{o.strategy}</span>
            </TermCell>
            <TermCell className="text-ink">{o.pair}</TermCell>
            <TermCell className="text-right">
              <span
                className={cn(
                  "font-semibold",
                  o.side === "LONG" ? "text-ok" : "text-warn",
                )}
              >
                {o.side}
              </span>
            </TermCell>
            <TermCell className="text-right text-dim">{o.type}</TermCell>
            <TermCell className="text-right">{fmtPrice(o.price)}</TermCell>
            <TermCell className="text-right">{fmtNum(o.qty)}</TermCell>
            <TermCell className="text-right">
              <Pill tone={STATUS_TONE[o.status]}>{o.status}</Pill>
            </TermCell>
          </TermRow>
        ))}
        {rows.length === 0 && (
          <TermRow className="hover:bg-transparent">
            <TermCell
              colSpan={9}
              className="py-8 text-center text-dim"
            >
              Aucun ordre ne correspond au filtre.
            </TermCell>
          </TermRow>
        )}
      </TermTable>
    </div>
  );
}
