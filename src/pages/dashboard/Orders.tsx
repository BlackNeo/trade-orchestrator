import { Pill, type PillTone } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Stat } from "@/components/terminal/Stat";
import { TermCell, TermHead, TermRow, TermTable } from "@/components/terminal/TermTable";
import { TermWindow } from "@/components/terminal/TermWindow";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useOrdersEnriched, useLogs } from "@/hooks/use-business";
import { useAccountOrders } from "@/hooks/use-exchange";
import { useDemoOrders } from "@/hooks/use-demo";
import { useLiveTickers } from "@/hooks/use-live-tickers";
import { useIrcGodOverview } from "@/hooks/use-irc";
import { useAuth } from "@/hooks/use-auth";
import { ORDERS, fmtNum, fmtPrice, type OrderStatus } from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  Filter,
  RefreshCw,
  Search,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { useMemo, useState } from "react";

const STATUS_TONE: Record<string, PillTone> = {
  FILLED: "ok",
  NEW: "warn",
  PENDING: "warn",
  PARTIALLY_FILLED: "warn",
  CANCELED: "muted",
  EXPIRED: "muted",
  REJECTED: "danger",
};

const STATUS_LABEL: Record<string, string> = {
  FILLED: "Rempli",
  NEW: "En attente",
  PENDING: "En attente",
  PARTIALLY_FILLED: "Partiel",
  CANCELED: "Annulé",
  EXPIRED: "Expiré",
  REJECTED: "Rejeté",
};

const FILTERS = [
  { key: "all", label: "Tous" },
  { key: "PENDING", label: "En attente" },
  { key: "FILLED", label: "Remplis" },
  { key: "PARTIALLY_FILLED", label: "Partiels" },
  { key: "CANCELED", label: "Annulés" },
  { key: "REJECTED", label: "Rejetés" },
];

export function Orders() {
  const { tickers: liveTickers } = useLiveTickers();
  const { orders: liveOrders, isLoading: liveLoading } = useAccountOrders();
  const { orders: enrichedOrders, isLoading: enrichedLoading } = useOrdersEnriched();
  const { orders: demoOrders, isLoading: demoLoading } = useDemoOrders(50);
  const { logs } = useLogs("ORDER", 20);
  const { isGod, isViewer } = useAuth();
  // GOD : les ordres paper du testnet IRC proviennent des événements IRC
  // (read-model ircSessions/ircEvents), jamais des tables demo.
  const irc = useIrcGodOverview(isGod && !isViewer);
  const ircRows = irc.sessions
    .flatMap((s) =>
      (s.events ?? []).map((e) => ({
        id: e.id,
        time: e.timestamp,
        strategy: `irc · ${s.strategy} · ${s.pair.replace("/", "")}`,
        pair: s.pair,
        side: e.signal === "SELL" ? "SELL" : "BUY",
        type: "MARKET",
        price: e.price ?? 0,
        qty: 0,
        filledQty: 0,
        avgFillPrice: e.price,
        status: e.kind === "paper_order" ? "FILLED" : "PENDING",
        provider: `${s.provider ?? "okx"} · IRC`,
        error: undefined,
        retries: 0,
        cancelable: false,
        positionId: undefined,
      })),
    )
    .filter((o) => o.status === "FILLED")
    .sort((a, b) => b.time - a.time);

  const exchangeSource = enrichedOrders.length > 0 ? enrichedOrders : liveOrders;
  const exchangeRows = exchangeSource.map((o: any) => ({
    id: o.orderId,
    time: o.timestamp,
    strategy: o.linkedStrategyId ?? "—",
    pair: o.symbol,
    side: o.side,
    type: o.type,
    price: o.price,
    qty: o.qty,
    filledQty: o.filledQty ?? (o.status === "FILLED" ? o.qty : 0),
    avgFillPrice: o.avgFillPrice,
    status: o.status,
    provider: o.provider,
    error: o.error,
    retries: o.retries ?? 0,
    cancelable: o.status === "NEW" || o.status === "PARTIALLY_FILLED" || o.status === "PENDING",
    positionId: o.linkedPositionId,
  }));
  // Les ordres démo (paper) ne concernent que l'invité (viewer).
  const demoRows = isViewer
    ? demoOrders.map((o: any) => ({
        id: o.orderId,
        time: o.timestamp,
        strategy: o.linkedStrategyId ?? "paper",
        pair: o.symbol,
        side: o.side,
        type: o.type,
        price: o.price,
        qty: o.qty,
        filledQty: o.filledQty,
        avgFillPrice: o.avgFillPrice,
        status: o.status,
        provider: `${o.provider} · paper`,
        error: undefined,
        retries: 0,
        cancelable: false,
        positionId: o.linkedPositionId,
      }))
    : [];
  const hasData = exchangeRows.length > 0 || demoRows.length > 0 || ircRows.length > 0;
  const real = exchangeRows.length > 0;
  const displayOrders = hasData
    ? [...exchangeRows, ...demoRows, ...ircRows]
    : isViewer
      ? ORDERS.map((o) => ({
          ...o,
          filledQty: o.status === "filled" ? o.qty : 0,
          avgFillPrice: undefined,
          retries: 0,
          cancelable: o.status === "open",
          error: o.status === "rejected" ? "Marge insuffisante" : undefined,
          positionId: undefined,
          strategy: o.strategy,
        }))
      : [];
  const stats = useMemo(() => {
    const list = displayOrders;
    const upper = (status: string) => status.toUpperCase();
    return {
      total: hasData ? list.length : 0,
      pending: hasData ? list.filter((o) => upper(o.status) === "NEW" || upper(o.status) === "PENDING").length : 0,
      partial: hasData ? list.filter((o) => upper(o.status) === "PARTIALLY_FILLED").length : 0,
      filled: hasData ? list.filter((o) => upper(o.status) === "FILLED").length : 0,
      canceled: hasData ? list.filter((o) => upper(o.status) === "CANCELED").length : 0,
      rejected: hasData ? list.filter((o) => upper(o.status) === "REJECTED").length : 0,
      todayCount: hasData ? list.filter((o) => new Date(o.time).toDateString() === new Date().toDateString()).length : 0,
    };
  }, [displayOrders, hasData]);

  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const rows = useMemo(() => {
    return displayOrders.filter((o) => {
      const status = o.status.toUpperCase();
      const okStatus = filter === "all" || status === filter.toUpperCase();
      const id = (o.id ?? "").toLowerCase();
      const strat = (o.strategy ?? "").toLowerCase();
      const pair = (o.pair ?? "").toLowerCase();
      const okQ = q.trim() === "" || id.includes(q.toLowerCase()) || strat.includes(q.toLowerCase()) || pair.includes(q.toLowerCase());
      return okStatus && okQ;
    });
  }, [displayOrders, filter, q]);

  const formatTime = (ts: number | string) => {
    if (typeof ts === "string") return ts;
    return new Date(ts).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  };

  const formatDateTime = (ts: number | string) => {
    if (typeof ts === "string") return ts;
    return new Date(ts).toLocaleString("fr-FR", {
      day: "2-digit", month: "2-digit", year: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
  };

  const isLoading = enrichedLoading || liveLoading || demoLoading || irc.isLoading;

  return (
    <div className="fade-up space-y-6">
      <div>
        <p className="text-[11px] text-dim">
          lifecycle complet · suivi des ordres · OKX / Binance
        </p>
        <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
          Ordres
        </h1>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat
          label="Total"
          value={String(hasData ? stats.total : displayOrders.length)}
          hint={`${hasData ? stats.todayCount : 0} aujourd'hui`}
        />
        <Stat
          label="En attente"
          value={String(hasData ? stats.pending + stats.partial : displayOrders.filter((o) => o.status === "NEW" || o.status === "PENDING" || o.status === "PARTIALLY_FILLED").length)}
          hint={hasData ? `${stats.partial} partiels` : undefined}
        />
        <Stat
          label="Remplis"
          value={String(hasData ? stats.filled : displayOrders.filter((o) => o.status === "FILLED" || o.status === "filled").length)}
        />
        <Stat
          label="Annulés"
          value={String(hasData ? stats.canceled : displayOrders.filter((o) => o.status === "CANCELED" || o.status === "canceled").length)}
        />
        <Stat
          label="Rejetés"
          value={String(hasData ? stats.rejected : displayOrders.filter((o) => o.status === "REJECTED" || o.status === "rejected").length)}
          delta={hasData && stats.rejected > 0 ? "⚠" : undefined}
        />
      </div>

      {/* Filters + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={cn(
                "rounded-md border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide transition-colors",
                filter === f.key
                  ? "border-ok/40 bg-accent text-ink"
                  : "border-border bg-card text-dim hover:text-ink",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-dim" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="rechercher id, stratégie, paire…"
            className="h-10 w-72 pl-9 font-mono text-[12.5px]"
          />
        </div>
      </div>

      {/* Orders Table */}
      <TermTable
        head={
          <>
            <TermHead>ID ordre</TermHead>
            <TermHead>Heure</TermHead>
            <TermHead>Provider</TermHead>
            <TermHead>Stratégie</TermHead>
            <TermHead>Paire</TermHead>
            <TermHead className="text-right">Côté</TermHead>
            <TermHead className="text-right">Type</TermHead>
            <TermHead className="text-right">Prix</TermHead>
            <TermHead className="text-right">Qté</TermHead>
            <TermHead className="text-right">Rempli</TermHead>
            <TermHead className="text-right">Statut</TermHead>
            <TermHead className="text-right">Actions</TermHead>
          </>
        }
      >
        {rows.map((o) => {
          const key = o.id;
          const isExpanded = expandedId === key;
          const statusKey = o.status.toUpperCase();
          return (
            <>
              <TermRow key={key}>
                <TermCell className="font-mono text-dim text-[11px]">{o.id}</TermCell>
                <TermCell className="text-dim text-[11px]">
                  <Clock className="mr-1 inline size-3" />
                  {formatTime(o.time)}
                </TermCell>
                <TermCell className="uppercase text-dim text-[11px]">{o.provider}</TermCell>
                <TermCell className="text-[11px]">
                  <span className="font-semibold text-ink">{o.strategy}</span>
                </TermCell>
                <TermCell className="text-ink text-[11px]">{o.pair}</TermCell>
                <TermCell className="text-right text-[11px]">
                  <span
                    className={cn(
                      "font-semibold",
                      o.side === "BUY" || o.side === "LONG" ? "text-ok" : "text-warn",
                    )}
                  >
                    {o.side}
                  </span>
                </TermCell>
                <TermCell className="text-right text-dim text-[11px]">{o.type}</TermCell>
                <TermCell className="text-right text-[11px]">
                  {fmtPrice(o.price)}
                  {liveTickers.get(o.pair)?.lastPrice != null && o.price !== liveTickers.get(o.pair)!.lastPrice && (
                    <span className="ml-1 text-[8.5px] uppercase text-ok">live</span>
                  )}
                </TermCell>
                <TermCell className="text-right text-[11px]">{fmtNum(o.qty)}</TermCell>
                <TermCell className="text-right text-[11px]">
                  {o.filledQty > 0 ? (
                    <span className="text-ok">
                      {o.filledQty === o.qty ? "100%" : `${((o.filledQty / o.qty) * 100).toFixed(0)}%`}
                    </span>
                  ) : (
                    <span className="text-dim">—</span>
                  )}
                </TermCell>
                <TermCell className="text-right text-[11px]">
                  <Pill tone={STATUS_TONE[statusKey] ?? "muted"} className="text-[9px]">
                    {STATUS_LABEL[statusKey] ?? statusKey}
                  </Pill>
                </TermCell>
                <TermCell className="text-right text-[11px]">
                  <div className="flex items-center justify-end gap-1">
                    {o.cancelable && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 px-1.5 text-[10px] text-danger hover:bg-danger/10"
                      >
                        <XCircle className="mr-0.5 size-3" />
                        annuler
                      </Button>
                    )}
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : key)}
                      className="rounded p-1 hover:bg-muted"
                    >
                      {isExpanded ? (
                        <ChevronDown className="size-3.5 text-dim" />
                      ) : (
                        <ChevronRight className="size-3.5 text-dim" />
                      )}
                    </button>
                  </div>
                </TermCell>
              </TermRow>

              {/* Expanded Detail */}
              {isExpanded && (
                <TermRow key={`${key}-detail`} className="bg-muted/30 hover:bg-muted/30">
                  <TermCell colSpan={12}>
                    <div className="grid grid-cols-2 gap-4 py-2 lg:grid-cols-4">
                      <div>
                        <span className="text-[10px] uppercase tracking-wider text-dim">Créé le</span>
                        <p className="text-[11px] text-ink">{formatDateTime(o.time)}</p>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase tracking-wider text-dim">Prix moyen remplissage</span>
                        <p className="text-[11px] text-ink">
                          {o.avgFillPrice ? fmtPrice(o.avgFillPrice) : "—"}
                        </p>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase tracking-wider text-dim">Retries</span>
                        <p className="text-[11px] text-ink">{o.retries}</p>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase tracking-wider text-dim">Position liée</span>
                        <p className="text-[11px] text-ink">{o.positionId ?? "—"}</p>
                      </div>
                      {o.error && (
                        <div className="col-span-2 lg:col-span-4">
                          <span className="text-[10px] uppercase tracking-wider text-danger">Erreur</span>
                          <p className="flex items-center gap-1.5 text-[11px] text-danger">
                            <ShieldAlert className="size-3" />
                            {o.error}
                          </p>
                        </div>
                      )}
                    </div>
                  </TermCell>
                </TermRow>
              )}
            </>
          );
        })}
        {rows.length === 0 && (
          <TermRow className="hover:bg-transparent">
            <TermCell colSpan={12} className="py-8 text-center text-dim">
              {isLoading
                ? "Chargement des ordres..."
                : real
                  ? "Aucun ordre ne correspond au filtre."
                  : isGod
                    ? "Aucun ordre IRC pour l'instant — le prochain tick de simulation alimentera le journal."
                    : "Aucun ordre — connectez un provider pour voir les données live."}
            </TermCell>
          </TermRow>
        )}
      </TermTable>

      {/* Rejected Orders Alert */}
      {hasData && stats.rejected > 0 && (
        <div className="flex items-center gap-3 rounded-lg border border-danger/40 bg-danger/10 px-4 py-3">
          <AlertTriangle className="size-5 shrink-0 text-danger" />
          <div>
            <p className="text-[12.5px] font-semibold text-danger">
              {stats.rejected} ordre{stats.rejected > 1 ? "s" : ""} rejeté{stats.rejected > 1 ? "s" : ""}
            </p>
            <p className="text-[11.5px] text-ink">
              Vérifiez les erreurs d&apos;exécution dans le détail de chaque ordre rejeté.
            </p>
          </div>
        </div>
      )}

      {/* Execution Journal (order-level logs) */}
      <SectionHeading marker="##" title="Journal d'exécution" />
      <TermTable
        head={
          <>
            <TermHead>Heure</TermHead>
            <TermHead>Niveau</TermHead>
            <TermHead>Source</TermHead>
            <TermHead>Message</TermHead>
          </>
        }
      >
        {logs.map((l, i) => (
          <TermRow key={l._id ?? i}>
            <TermCell className="text-dim text-[11px]">
              {new Date(l.timestamp).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
            </TermCell>
            <TermCell>
              <Pill
                tone={l.level === "ORDER" ? "ok" : l.level === "ERROR" ? "danger" : l.level === "RISK" ? "warn" : "muted"}
                className="text-[9px]"
              >
                {l.level}
              </Pill>
            </TermCell>
            <TermCell className="font-mono text-dim text-[11px]">{l.source}</TermCell>
            <TermCell className="text-[11px] text-ink">{l.message}</TermCell>
          </TermRow>
        ))}
        {logs.length === 0 && (
          <TermRow className="hover:bg-transparent">
            <TermCell colSpan={4} className="py-6 text-center text-dim">
              Aucun événement d&apos;exécution.
            </TermCell>
          </TermRow>
        )}
      </TermTable>
    </div>
  );
}
