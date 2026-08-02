import { Pill, type PillTone } from "@/components/terminal/Pill";
import { TermCell, TermHead, TermRow, TermTable } from "@/components/terminal/TermTable";
import { Input } from "@/components/ui/input";
import { useAccountOrders } from "@/hooks/use-exchange";
import {
  ORDERS,
  fmtNum,
  fmtPrice,
  type OrderStatus,
} from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import { Search } from "lucide-react";
import { useMemo, useState } from "react";

const FILTERS: string[] = [
  "all",
  "filled",
  "open",
  "canceled",
  "rejected",
  "NEW",
  "PARTIALLY_FILLED",
];

const STATUS_TONE: Record<string, PillTone> = {
  filled: "ok",
  FILLED: "ok",
  open: "warn",
  NEW: "warn",
  PARTIALLY_FILLED: "warn",
  canceled: "muted",
  CANCELED: "muted",
  rejected: "danger",
  REJECTED: "danger",
};

export function Orders() {
  const { orders: liveOrders, isLoading } = useAccountOrders();
  const real = liveOrders.length > 0;
  const [filter, setFilter] = useState<string>("all");
  const [q, setQ] = useState("");
  const source = real ? liveOrders : ORDERS;

  const rows = useMemo(() => {
    return source.filter((o: any) => {
      const status = (o.status ?? "").toUpperCase();
      const okStatus =
        filter === "all" ||
        status === filter.toUpperCase() ||
        (o.status ?? "").toLowerCase() === filter;
      const id = (o.id ?? o.orderId ?? "").toLowerCase();
      const strategy = (o.strategy ?? o.symbol ?? o.provider ?? "").toLowerCase();
      const pair = (o.pair ?? o.symbol ?? "").toLowerCase();
      const okQuery =
        q.trim() === "" ||
        id.includes(q.toLowerCase()) ||
        strategy.includes(q.toLowerCase()) ||
        pair.includes(q.toLowerCase());
      return okStatus && okQuery;
    });
  }, [source, filter, q]);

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
        {rows.map((o: any, i: number) => {
          const id = o.id ?? o.orderId ?? `live-${i}`;
          const time =
            o.time ??
            (o.timestamp
              ? new Date(o.timestamp).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
              : "—");
          const strategy = o.strategy ?? `${o.provider ?? ""}-${o.symbol ?? ""}`.toUpperCase();
          const pair = o.pair ?? o.symbol ?? "—";
          const side = o.side ?? "—";
          const type = o.type ?? "—";
          const price = o.price ?? 0;
          const qty = o.qty ?? 0;
          const status = (o.status ?? "open").toUpperCase();
          return (
            <TermRow key={id}>
              <TermCell className="text-dim">{id}</TermCell>
              <TermCell className="text-dim">{time}</TermCell>
              <TermCell>
                <span className="font-semibold text-ink">{strategy}</span>
              </TermCell>
              <TermCell className="text-ink">{pair}</TermCell>
              <TermCell className="text-right">
                <span
                  className={cn(
                    "font-semibold",
                    side === "BUY" || side === "LONG" ? "text-ok" : "text-warn",
                  )}
                >
                  {side}
                </span>
              </TermCell>
              <TermCell className="text-right text-dim">{type}</TermCell>
              <TermCell className="text-right">{fmtPrice(price)}</TermCell>
              <TermCell className="text-right">{fmtNum(qty)}</TermCell>
              <TermCell className="text-right">
                <Pill tone={STATUS_TONE[status] ?? "muted"}>{status}</Pill>
              </TermCell>
            </TermRow>
          );
        })}
        {rows.length === 0 && (
          <TermRow className="hover:bg-transparent">
            <TermCell
              colSpan={9}
              className="py-8 text-center text-dim"
            >
              {isLoading
                ? "Chargement des ordres..."
                : real
                  ? "Aucun ordre ouvert sur vos comptes."
                  : "Aucun ordre ne correspond au filtre."}
            </TermCell>
          </TermRow>
        )}
      </TermTable>
    </div>
  );
}
