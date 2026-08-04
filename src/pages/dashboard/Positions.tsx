import { Pill } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Stat } from "@/components/terminal/Stat";
import { TermCell, TermHead, TermRow, TermTable } from "@/components/terminal/TermTable";
import { TermWindow } from "@/components/terminal/TermWindow";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccountPositions } from "@/hooks/use-exchange";
import { usePositionActions } from "@/hooks/use-business";
import { useLiveTickers } from "@/hooks/use-live-tickers";
import { useIrcGodOverview, type IrcSessionView } from "@/hooks/use-irc";
import { useAuth } from "@/hooks/use-auth";
import { POSITIONS, fmtNum, fmtPct, fmtPrice, fmtSigned, fmtUsd } from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import { useMemo, useState } from "react";
import { toast } from "sonner";

interface PositionView {
  key: string;
  id: string;
  strategy: string;
  pair: string;
  side: "LONG" | "SHORT";
  size: number;
  entry: number;
  mark: number;
  pnl: number;
  pnlPct: number;
  leverage: number;
  margin: number;
  liquidation: number;
  stopLoss: number;
  takeProfit: number;
  trailingStop: number;
  status: "open" | "closed" | "partial";
  openedAt: string;
  holdingMs: number;
  provider: string;
  isLive: boolean;
}

function holdingMs(openedAt: number | string | undefined, fallback?: string): number {
  if (typeof openedAt === "number" && openedAt > 0) return Math.max(0, Date.now() - openedAt);
  if (typeof openedAt === "string") {
    const t = Date.parse(openedAt);
    if (!Number.isNaN(t)) return Math.max(0, Date.now() - t);
  }
  if (fallback) {
    const t = Date.parse(fallback);
    if (!Number.isNaN(t)) return Math.max(0, Date.now() - t);
  }
  return 0;
}

function fmtDuration(ms: number): string {
  if (ms <= 0) return "—";
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  if (h >= 24) return `${Math.floor(h / 24)}j ${h % 24}h`;
  if (h > 0) return `${h}h ${m}min`;
  return `${m}min`;
}

function toView(p: any, i: number): PositionView {
  const side = p.side === "SHORT" ? "SHORT" : "LONG";
  const entry = p.entry ?? p.entryPrice ?? 0;
  const mark = p.mark ?? p.markPrice ?? 0;
  const pnl = p.pnl ?? p.unrealizedPnl ?? 0;
  const pnlPct = p.pnlPct ?? (entry > 0 ? ((side === "LONG" ? mark - entry : entry - mark) / entry) * 100 : 0);
  const leverage = p.leverage ?? 1;
  const isLive = Boolean(p._id);
  const pair = p.pair ?? p.symbol ?? "—";
  const openedAtTs = p.openedAt ?? p.timestamp;
  const openedAtStr = isLive
    ? new Date(openedAtTs ?? Date.now()).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    : p.openedAt ?? "";
  const multi = side === "LONG" ? 1 : -1;

  return {
    key: isLive ? p._id : `demo-${i}`,
    id: p.id ?? `live-${i}`,
    strategy: p.strategy ?? `${p.provider ?? ""}-${pair}`.toUpperCase(),
    pair,
    side,
    size: p.size ?? 0,
    entry,
    mark,
    pnl,
    pnlPct,
    leverage,
    margin: p.margin ?? 0,
    liquidation: p.liquidation ?? p.liquidationPrice ?? 0,
    stopLoss: p.stopLoss ?? (entry > 0 ? entry * (1 - multi * 0.02) : 0),
    takeProfit: p.takeProfit ?? (entry > 0 ? entry * (1 + multi * 0.05) : 0),
    trailingStop: p.trailingStop ?? (entry > 0 ? entry * (1 - multi * 0.04) : 0),
    status: p.status ?? "open",
    openedAt: openedAtStr,
    holdingMs: holdingMs(openedAtTs, p.openedAt),
    provider: p.provider ?? (p.strategy ? "paper" : "demo"),
    isLive,
  };
}

/** Convertit une session IRC active en position observable (testnet simulé). */
function ircSessionToView(s: IrcSessionView, i: number): PositionView {
  const side = s.currentAction === "PAPER_SELL" || s.currentSignal === "SELL" ? "SHORT" : "LONG";
  const price = s.currentPrice ?? 0;
  const capital = s.capitalUsd ?? 0;
  const margin = capital * 0.02; // sizing IRC : 2 % du capital par position
  const size = price > 0 ? margin / price : 0;
  const pnlPct = s.currentPnlPct ?? 0;
  const pnl = (pnlPct / 100) * capital;
  return {
    key: `irc-${s.id}`,
    id: s.id.slice(-8),
    strategy: `irc · ${s.strategy} · ${s.pair.replace("/", "")}`,
    pair: s.pair,
    side,
    size,
    entry: price,
    mark: price,
    pnl,
    pnlPct,
    leverage: 3,
    margin,
    liquidation: side === "LONG" ? price * 0.75 : price * 1.25,
    stopLoss: side === "LONG" ? price * 0.98 : price * 1.02,
    takeProfit: side === "LONG" ? price * 1.05 : price * 0.95,
    trailingStop: side === "LONG" ? price * 0.96 : price * 1.04,
    status: "open",
    openedAt: new Date(s.startedAt).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }),
    holdingMs: Math.max(0, Date.now() - s.startedAt),
    provider: `${s.provider ?? "okx"} · IRC`,
    isLive: false,
  };
}

export function Positions() {
  const { positions: livePositions, isLoading } = useAccountPositions();
  const { updateProtection, closePosition } = usePositionActions();
  const { tickers: liveTickers } = useLiveTickers();
  const { isGod, isViewer } = useAuth();
  // GOD : le read-model IRC (testnet simulé) remplace toute donnée demo/seed.
  const irc = useIrcGodOverview(isGod && !isViewer);
  const ircRows = irc.activeSessions.map((s, i) => ircSessionToView(s, i));
  const [filter, setFilter] = useState<"open" | "closed">("open");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [demoClosed, setDemoClosed] = useState<string[]>([]);
  const [slInput, setSlInput] = useState("");
  const [tpInput, setTpInput] = useState("");
  const [trailInput, setTrailInput] = useState("");

  const real = livePositions.length > 0;

  const rows = useMemo<PositionView[]>(() => {
    // GOD : positions du testnet IRC, jamais de seed ni de démo.
    if (ircRows.length > 0) return ircRows.filter((v) => !demoClosed.includes(v.key));
    const source: any[] = real ? livePositions : isViewer ? POSITIONS : [];
    return source.map(toView).filter((v) => !demoClosed.includes(v.key));
  }, [real, livePositions, isViewer, ircRows, demoClosed]);

  const openRows = rows.filter((r) => r.status !== "closed");
  const closedRows = rows.filter((r) => r.status === "closed");
  const visible = filter === "open" ? openRows : closedRows;

  const selected = visible.find((r) => r.key === selectedKey) ?? null;

  const totals = useMemo(() => {
    const notional = openRows.reduce((a, p) => a + p.size * p.mark, 0);
    const pnl = openRows.reduce((a, p) => a + p.pnl, 0);
    const margin = openRows.reduce((a, p) => a + p.margin, 0);
    const longs = openRows.filter((p) => p.side === "LONG").length;
    const shorts = openRows.filter((p) => p.side === "SHORT").length;
    return { notional, pnl, margin, longs, shorts };
  }, [openRows]);

  const selectRow = (r: PositionView) => {
    setSelectedKey(r.key);
    setSlInput(r.stopLoss ? String(r.stopLoss) : "");
    setTpInput(r.takeProfit ? String(r.takeProfit) : "");
    setTrailInput(r.trailingStop ? String(r.trailingStop) : "");
  };

  const handleClose = async (r: PositionView) => {
    if (!window.confirm(`Clôturer ${r.side} ${r.pair} (${fmtNum(r.size, 2)}) ?`)) return;
    try {
      if (r.isLive) {
        await closePosition(r.key, Math.round(r.pnl * 100) / 100);
        toast.success(`Position ${r.pair} clôturée — PnL ${fmtSigned(r.pnl)}.`);
      } else {
        setDemoClosed((prev) => [...prev, r.key]);
        setSelectedKey(null);
        toast.info(`Position démo ${r.pair} clôturée — PnL ${fmtSigned(r.pnl)}.`);
      }
    } catch (err: any) {
      toast.error(`Clôture impossible: ${err.message}`);
    }
  };

  const handleSaveProtection = async (r: PositionView) => {
    if (!r.isLive) {
      toast.info("Protections en lecture seule sur les positions démo — armées par défaut.");
      return;
    }
    const stopLoss = slInput !== "" ? Number(slInput) : undefined;
    const takeProfit = tpInput !== "" ? Number(tpInput) : undefined;
    const trailingStop = trailInput !== "" ? Number(trailInput) : undefined;
    if (
      (stopLoss !== undefined && !Number.isFinite(stopLoss)) ||
      (takeProfit !== undefined && !Number.isFinite(takeProfit)) ||
      (trailingStop !== undefined && !Number.isFinite(trailingStop))
    ) {
      toast.error("Valeurs numériques invalides.");
      return;
    }
    try {
      await updateProtection({ positionId: r.key, stopLoss, takeProfit, trailingStop });
      toast.success("Protections mises à jour.");
    } catch (err: any) {
      toast.error(`Erreur: ${err.message}`);
    }
  };

  return (
    <div className="fade-up space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] text-dim">
            positions · {real ? "données live synchronisées" : ircRows.length > 0 ? "testnet IRC · simulation observable" : isViewer ? "mode démo" : "snapshot"} · snapshot
          </p>
          <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">Positions</h1>
        </div>
        <div className="flex gap-1.5">
          {(["open", "closed"] as const).map((f) => (
            <Button
              key={f}
              size="sm"
              variant={filter === f ? "default" : "outline"}
              className="gap-1.5 font-mono text-[11px]"
              onClick={() => {
                setFilter(f);
                setSelectedKey(null);
              }}
            >
              {f === "open" ? `ouvertes (${openRows.length})` : `clôturées (${closedRows.length})`}
            </Button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="PnL positions" value={fmtSigned(totals.pnl)} delta={fmtSigned(totals.pnl)} hint={real ? "données live" : "démo"} />
        <Stat label="Exposition" value={fmtUsd(totals.notional, 0)} hint="notionnel brut" />
        <Stat label="Marge utilisée" value={fmtUsd(totals.margin, 0)} hint={`${totals.longs} long · ${totals.shorts} short`} />
        <Stat label="Positions ouvertes" value={String(openRows.length)} hint={real ? `${closedRows.length} clôturées` : "démo"} />
      </div>

      <TermTable
        head={
          <>
            <TermHead>ID</TermHead>
            <TermHead>Stratégie</TermHead>
            <TermHead>Paire</TermHead>
            <TermHead className="text-right">Côté</TermHead>
            <TermHead className="text-right">Statut</TermHead>
            <TermHead className="text-right">Taille</TermHead>
            <TermHead className="text-right">Entrée</TermHead>
            <TermHead className="text-right">Mark</TermHead>
            <TermHead className="text-right">PnL</TermHead>
            <TermHead className="text-right">SL</TermHead>
            <TermHead className="text-right">TP</TermHead>
            <TermHead className="text-right">Durée</TermHead>
          </>
        }
      >
        {visible.map((p) => {
          const liveMark = liveTickers.get(p.pair)?.lastPrice;
          return (
          <TermRow key={p.key} onClick={() => selectRow(p)} className={cn(selected?.key === p.key && "bg-accent/60 hover:bg-accent/60")}>
            <TermCell className="text-dim">{p.id}</TermCell>
            <TermCell>
              <span className="font-semibold text-ink">{p.strategy}</span>
            </TermCell>
            <TermCell className="text-ink">{p.pair}</TermCell>
            <TermCell className="text-right">
              <Pill tone={p.side === "LONG" ? "ok" : "warn"}>{p.side}</Pill>
            </TermCell>
            <TermCell className="text-right">
              <Pill tone={p.status === "open" ? "ok" : p.status === "partial" ? "warn" : "muted"}>{p.status}</Pill>
            </TermCell>
            <TermCell className="text-right">{fmtNum(p.size, 2)}</TermCell>
            <TermCell className="text-right text-dim">{fmtPrice(p.entry)}</TermCell>
            <TermCell className="text-right text-dim">
              {fmtPrice(liveMark ?? p.mark)}
              {liveMark != null && liveMark !== p.mark && (
                <span className="ml-1 text-[9px] uppercase text-ok">live</span>
              )}
            </TermCell>
            <TermCell className="text-right">
              <span className={cn("font-semibold tabular-nums", p.pnl >= 0 ? "text-ok" : "text-danger")}>
                {fmtSigned(p.pnl)}
                <span className="ml-1 text-[10.5px]">({fmtPct(p.pnlPct)})</span>
              </span>
            </TermCell>
            <TermCell className="text-right text-dim">{p.stopLoss ? fmtPrice(p.stopLoss) : "—"}</TermCell>
            <TermCell className="text-right text-dim">{p.takeProfit ? fmtPrice(p.takeProfit) : "—"}</TermCell>
            <TermCell className="text-right text-dim">{fmtDuration(p.holdingMs)}</TermCell>
          </TermRow>
          );
        })}
        {!isLoading && visible.length === 0 && (
          <TermRow className="hover:bg-transparent">
            <TermCell colSpan={12} className="py-8 text-center text-dim">
              {filter === "open"
                ? isGod
                  ? "Aucune session IRC active — lancez les tests IRC depuis le panneau dédié."
                  : "Aucune position ouverte — connectez une clé API et synchronisez."
                : "Aucune position clôturée sur la session."}
            </TermCell>
          </TermRow>
        )}
      </TermTable>

      <SectionHeading marker="##" title="Détail de position" right={selected && <span className="text-[10px] uppercase tracking-widest text-dim">{selected.pair}</span>} />
      {selected ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <TermWindow title={`position://${selected.id}`} className="lg:col-span-2">
            <div className="grid gap-px bg-border/60 sm:grid-cols-3">
              {[
                ["Direction", selected.side],
                ["Statut", selected.status],
                ["Provider", selected.provider],
                ["Taille", fmtNum(selected.size, 4)],
                ["Levier", `${selected.leverage}×`],
                ["Marge", fmtUsd(selected.margin, 0)],
                ["Entrée", fmtPrice(selected.entry)],
                ["Mark", fmtPrice(selected.mark)],
                ["Liquidation", selected.liquidation ? fmtPrice(selected.liquidation) : "—"],
                ["PnL", fmtSigned(selected.pnl)],
                ["PnL %", fmtPct(selected.pnlPct)],
                ["Ouverture", selected.openedAt],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-2 bg-card px-3 py-2.5">
                  <span className="text-[10.5px] text-dim">{k}</span>
                  <span className="text-[11.5px] font-semibold tabular-nums text-ink">{v}</span>
                </div>
              ))}
            </div>
            <div className="border-t bg-muted/40 px-3.5 py-2.5 text-[11px] text-dim">
              Temps de détention : {fmtDuration(selected.holdingMs)} · trailing stop : {selected.trailingStop ? fmtPrice(selected.trailingStop) : "—"}
            </div>
          </TermWindow>

          <div className="space-y-4">
            <TermWindow title="protections://ordres" accent="amber">
              <div className="grid gap-3.5 p-3.5">
                <label className="grid gap-1.5 text-[11px] text-dim">
                  <span className="font-mono uppercase tracking-wider">stop loss</span>
                  <Input value={slInput} onChange={(e) => setSlInput(e.target.value)} inputMode="decimal" className="h-11 w-full font-mono" placeholder={selected.stopLoss ? fmtPrice(selected.stopLoss) : "—"} />
                </label>
                <label className="grid gap-1.5 text-[11px] text-dim">
                  <span className="font-mono uppercase tracking-wider">take profit</span>
                  <Input value={tpInput} onChange={(e) => setTpInput(e.target.value)} inputMode="decimal" className="h-11 w-full font-mono" placeholder={selected.takeProfit ? fmtPrice(selected.takeProfit) : "—"} />
                </label>
                <label className="grid gap-1.5 text-[11px] text-dim">
                  <span className="font-mono uppercase tracking-wider">trailing stop</span>
                  <Input value={trailInput} onChange={(e) => setTrailInput(e.target.value)} inputMode="decimal" className="h-11 w-full font-mono" placeholder={selected.trailingStop ? fmtPrice(selected.trailingStop) : "—"} />
                </label>
                <Button size="sm" variant="outline" className="mt-1 h-11 w-full font-mono text-[12px]" onClick={() => handleSaveProtection(selected)}>
                  mettre à jour
                </Button>
              </div>
            </TermWindow>
            <Button className="w-full gap-1.5 font-mono" onClick={() => handleClose(selected)} disabled={selected.status === "closed"}>
              clôturer la position
            </Button>
            <p className="text-[10.5px] text-dim">
              {selected.isLive
                ? "La clôture est transmise au risk-engine (paper : simulée, live : via la passerelle). Les positions démo ne permettent pas de modifier les protections."
                : "Position démo — protections armées par défaut, lecture seule."}
            </p>
          </div>
        </div>
      ) : (
        <p className="rounded-lg border border-dashed px-4 py-6 text-center text-[12px] text-dim">
          Sélectionnez une ligne du tableau pour inspecter le détail, les protections et clôturer.
        </p>
      )}

      <p className="text-[11px] text-dim">
        Le prix de liquidation correspond au déclenchement de la liquidation croisée. Les stops de
        protection sont armés par le risk-engine à l&apos;ouverture de chaque position ; le trailing
        stop ne recule jamais (LONG) / ne monte jamais (SHORT).
      </p>
    </div>
  );
}
