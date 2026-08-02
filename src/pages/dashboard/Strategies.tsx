import { Pill, type PillTone } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Stat } from "@/components/terminal/Stat";
import { TermCell, TermHead, TermRow, TermTable } from "@/components/terminal/TermTable";
import { TermWindow } from "@/components/terminal/TermWindow";
import { Button } from "@/components/ui/button";
import { useMarketTickers, useSyncExchangeData } from "@/hooks/use-exchange";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  STRATEGIES as SEED,
  STRATEGY_PARAM_FIELDS,
  STRATEGY_TYPE_LABEL,
  defaultParamsFor,
  fmtPct,
  fmtSigned,
  fmtUsd,
  type Provider,
  type Strategy,
  type StrategyParam,
  type StrategyStatus,
  type StrategyType,
} from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import { Pause, Play, Plus, RefreshCw, Settings2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const STATUS_TONE: Record<StrategyStatus, PillTone> = {
  running: "ok",
  paused: "warn",
  stopped: "danger",
  paper: "muted",
};

const STATUS_LABEL: Record<StrategyStatus, string> = {
  running: "run",
  paused: "pause",
  stopped: "stop",
  paper: "paper",
};

function NewStrategyDialog({ onAdd }: { onAdd: (s: Strategy) => void }) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<StrategyType>("momentum");
  const [provider, setProvider] = useState<Provider>("okx");
  const [name, setName] = useState("");
  const [pair, setPair] = useState("ETH/USDT");
  const [timeframe, setTimeframe] = useState("1h");
  const [capital, setCapital] = useState("10000");
  const [params, setParams] = useState<StrategyParam[]>(() =>
    defaultParamsFor("momentum"),
  );

  const changeType = (t: StrategyType) => {
    setType(t);
    setParams(defaultParamsFor(t));
  };

  const setParam = (key: string, value: string) => {
    setParams((prev) =>
      prev.map((p) => (p.key === key ? { ...p, value } : p)),
    );
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAdd({
      id: `strat-${Date.now().toString(36)}`,
      name: name.trim(),
      type,
      provider,
      pair,
      timeframe,
      status: "paper",
      capital: Number(capital) || 10000,
      pnl24h: 0,
      pnl30d: 0,
      winRate: 0,
      sharpe: 0,
      maxDrawdown: 0,
      trades30d: 0,
      params: [
        { key: "mode", value: "paper (démo)" },
        ...params,
      ],
    });
    setName("");
    setOpen(false);
  };

  const fields = STRATEGY_PARAM_FIELDS[type];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1.5">
          <Plus className="size-3.5" />
          Nouvelle stratégie
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto font-mono">
        <DialogHeader>
          <DialogTitle className="text-[15px]">nouvelle_stratégie</DialogTitle>
          <DialogDescription>
            Créez une stratégie en mode paper trading. Les paramètres
            affichés dépendent de l&apos;approche choisie.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-3 py-2">
          <label className="grid gap-1.5 text-[11px] text-dim">
            identifiant (slug)
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="momentum-btcusdt-30m"
              className="font-mono"
              required
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1.5 text-[11px] text-dim">
              type
              <Select
                value={type}
                onValueChange={(v) => changeType(v as StrategyType)}
              >
                <SelectTrigger className="font-mono">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="font-mono">
                  {(Object.keys(STRATEGY_TYPE_LABEL) as StrategyType[]).map(
                    (t) => (
                      <SelectItem key={t} value={t}>
                        {STRATEGY_TYPE_LABEL[t]}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            </label>
            <label className="grid gap-1.5 text-[11px] text-dim">
              provider
              <Select
                value={provider}
                onValueChange={(v) => setProvider(v as Provider)}
              >
                <SelectTrigger className="font-mono">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="font-mono">
                  <SelectItem value="okx">OKX</SelectItem>
                  <SelectItem value="binance">Binance</SelectItem>
                </SelectContent>
              </Select>
            </label>
            <label className="grid gap-1.5 text-[11px] text-dim">
              paire
              <Input
                value={pair}
                onChange={(e) => setPair(e.target.value)}
                className="font-mono"
                required
              />
            </label>
            <label className="grid gap-1.5 text-[11px] text-dim">
              timeframe
              <Input
                value={timeframe}
                onChange={(e) => setTimeframe(e.target.value)}
                className="font-mono"
                required
              />
            </label>
            <label className="col-span-2 grid gap-1.5 text-[11px] text-dim">
              capital alloué (USDT)
              <Input
                value={capital}
                onChange={(e) => setCapital(e.target.value)}
                className="font-mono"
                type="number"
                min="100"
              />
            </label>
          </div>

          {/* Paramètres spécifiques à l'approche */}
          <fieldset className="rounded-md border border-border bg-card/60 p-3">
            <legend className="px-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ok">
              params::{type}
            </legend>
            <div className="grid grid-cols-2 gap-3">
              {fields.map((f) => (
                <label key={f.key} className="grid gap-1 text-[11px] text-dim">
                  <span className="flex items-baseline justify-between">
                    <span>{f.label}</span>
                    {f.hint && (
                      <span className="text-[9px] text-dim/60">{f.hint}</span>
                    )}
                  </span>
                  {f.type === "select" ? (
                    <Select
                      value={
                        params.find((p) => p.key === f.key)?.value ?? f.default
                      }
                      onValueChange={(v) => setParam(f.key, v)}
                    >
                      <SelectTrigger className="h-8 font-mono">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="font-mono">
                        {(f.options ?? []).map((o) => (
                          <SelectItem key={o} value={o}>
                            {o}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      value={
                        params.find((p) => p.key === f.key)?.value ?? f.default
                      }
                      onChange={(e) => setParam(f.key, e.target.value)}
                      className="h-8 font-mono"
                      type={f.type === "number" ? "number" : "text"}
                      step={f.type === "number" ? "0.1" : undefined}
                    />
                  )}
                </label>
              ))}
            </div>
          </fieldset>

          <DialogFooter className="mt-2">
            <Button type="submit" className="font-mono">
              enregistrer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Strategies() {
  const [strategies, setStrategies] = useState<Strategy[]>(SEED);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { tickers, isLoading: tickersLoading } = useMarketTickers();
  const { syncMarketData, isSyncing } = useSyncExchangeData();

  const pairToSymbol = (pair: string) => pair.replace("/", "").toUpperCase();
  const tickerFor = (pair: string) => {
    const symbol = pairToSymbol(pair);
    return tickers.find(
      (t) => t.symbol.toUpperCase().includes(symbol.replace("USDT", "")),
    );
  };

  const selected =
    strategies.find((s) => s.id === selectedId) ?? null;

  const handleSyncTickers = async () => {
    const symbols = [...new Set(strategies.map((s) => pairToSymbol(s.pair)))];
    try {
      await syncMarketData(symbols);
      toast.success(`${symbols.length} paires synchronisées — prix en direct.`);
    } catch (err: any) {
      toast.error(`Sync échouée: ${err.message}`);
    }
  };

  const toggle = (id: string) => {
    setStrategies((prev) =>
      prev.map((s) =>
        s.id === id
          ? {
              ...s,
              status:
                s.status === "running"
                  ? "paused"
                  : s.status === "paused"
                    ? "running"
                    : s.status,
            }
          : s,
      ),
    );
  };

  return (
    <div className="fade-up space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] text-dim">
            orchestrateur de stratégies · {strategies.length} définies
          </p>
          <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
            Stratégies
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5 font-mono"
            onClick={handleSyncTickers}
            disabled={isSyncing}
          >
            <RefreshCw className={cn("size-3.5", isSyncing && "animate-spin")} />
            {isSyncing ? "sync..." : "prix live"}
          </Button>
          <NewStrategyDialog
            onAdd={(s) => {
              setStrategies((prev) => [...prev, s]);
              setSelectedId(s.id);
            }}
          />
        </div>
      </div>

      {/* Live ticker strip */}
      {tickersLoading ? null : tickers.length > 0 ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tickers.slice(0, 4).map((t) => (
            <Stat
              key={`${t.provider}-${t.symbol}`}
              label={t.symbol}
              value={
                t.lastPrice > 100
                  ? t.lastPrice.toLocaleString("en-US", { maximumFractionDigits: 2 })
                  : t.lastPrice.toLocaleString("en-US", { maximumFractionDigits: 6 })
              }
              delta={`${t.price24hPct >= 0 ? "+" : ""}${t.price24hPct.toFixed(2)} %`}
              hint={`${t.provider} · vol 24h ${(t.volume24h / 1e6).toFixed(1)}M`}
            />
          ))}
        </div>
      ) : null}

      <TermTable
        head={
          <>
            <TermHead>Stratégie</TermHead>
            <TermHead>Type</TermHead>
            <TermHead className="text-right">Provider</TermHead>
            <TermHead className="text-right">Statut</TermHead>
            <TermHead className="text-right">PnL 24 h</TermHead>
            <TermHead className="text-right">PnL 30 j</TermHead>
            <TermHead className="text-right">Win rate</TermHead>
            <TermHead className="text-right">Action</TermHead>
          </>
        }
      >
        {strategies.map((s) => (
          <TermRow
            key={s.id}
            onClick={() => setSelectedId(s.id)}
            className={cn(
              selectedId === s.id && "bg-accent/60 hover:bg-accent/60",
            )}
          >
            <TermCell>
              <span className="font-semibold text-ink">{s.name}</span>
              <span className="ml-2 text-[10.5px] text-dim">
                {s.pair} · {s.timeframe}
              </span>
            </TermCell>
            <TermCell className="text-dim">
              {STRATEGY_TYPE_LABEL[s.type]}
            </TermCell>
            <TermCell className="text-right uppercase text-dim">
              {s.provider}
            </TermCell>
            <TermCell className="text-right">
              <Pill tone={STATUS_TONE[s.status]} pulse={s.status === "running"}>
                {STATUS_LABEL[s.status]}
              </Pill>
            </TermCell>
            <TermCell
              className={cn(
                "text-right font-semibold",
                s.pnl24h >= 0 ? "text-ok" : "text-danger",
              )}
            >
              {fmtSigned(s.pnl24h)}
            </TermCell>
            <TermCell
              className={cn(
                "text-right font-semibold",
                s.pnl30d >= 0 ? "text-ok" : "text-danger",
              )}
            >
              {fmtSigned(s.pnl30d)}
            </TermCell>
            <TermCell className="text-right text-dim">
              {s.winRate > 0 ? fmtPct(s.winRate) : "—"}
            </TermCell>
            <TermCell
              className="text-right"
              onClick={(e) => e.stopPropagation()}
            >
              {(s.status === "running" || s.status === "paused") && (
                <Button
                  size="icon-sm"
                  variant="outline"
                  onClick={() => toggle(s.id)}
                  title={
                    s.status === "running"
                      ? "Mettre en pause"
                      : "Relancer"
                  }
                >
                  {s.status === "running" ? (
                    <Pause className="size-3.5 text-warn" />
                  ) : (
                    <Play className="size-3.5 text-ok" />
                  )}
                </Button>
              )}
            </TermCell>
          </TermRow>
        ))}
      </TermTable>

      {/* Detail panel */}
      <SectionHeading
        marker="##"
        title="Configuration"
        right={
          selected && (
            <span className="text-[10px] uppercase tracking-widest text-dim">
              {selected.name}
            </span>
          )
        }
      />
      {selected ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <TermWindow
            title="config://parametres"
            className="lg:col-span-2"
            right={<Settings2 className="size-3.5 text-dim" />}
          >
            <div className="grid gap-px bg-border/60 sm:grid-cols-2">
              {selected.params.map((p, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between gap-3 bg-card px-3.5 py-2.5"
                >
                  <span className="text-[11.5px] text-dim">{p.key}</span>
                  <span className="text-[12px] font-semibold tabular-nums text-ink">
                    {p.value}
                  </span>
                </div>
              ))}
              <div className="flex items-center justify-between gap-3 bg-card px-3.5 py-2.5">
                <span className="text-[11.5px] text-dim">capital</span>
                <span className="text-[12px] font-semibold tabular-nums text-ink">
                  {fmtUsd(selected.capital, 0)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 bg-card px-3.5 py-2.5">
                <span className="text-[11.5px] text-dim">sharpe</span>
                <span className="text-[12px] font-semibold tabular-nums text-ink">
                  {selected.sharpe > 0 ? selected.sharpe.toFixed(2) : "—"}
                </span>
              </div>
            </div>
            <div className="border-t bg-muted/40 px-3.5 py-2.5 text-[11px] text-dim">
              Les paramètres sont lus depuis config.yaml au démarrage de la
              stratégie. Un changement nécessite un redémarrage du processus.
            </div>
          </TermWindow>

          <div className="space-y-4">
            <TermWindow title="risk://regles" accent="amber">
              <ul className="divide-y divide-border/60 px-3.5">
                {[
                  "Stop global : 2 × ATR(14)",
                  "Take profit : 3.5 × ATR(14)",
                  "Taille position : ≤ 2.5 % capital",
                  "Levier max : 3 ×",
                ].map((r, i) => (
                  <li
                    key={i}
                    className="flex items-center gap-2 py-2 text-[11.5px] text-ink"
                  >
                    <span className="text-ok">✔</span> {r}
                  </li>
                ))}
              </ul>
            </TermWindow>
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1 font-mono"
                onClick={() =>
                  setStrategies((prev) =>
                    prev.map((s) =>
                      s.id === selected.id
                        ? { ...s, status: "running" as const }
                        : s,
                    ),
                  )
                }
              >
                <Play className="size-3.5 text-ok" /> démarrer
              </Button>
              <Button
                variant="outline"
                className="flex-1 font-mono"
                onClick={() =>
                  setStrategies((prev) =>
                    prev.map((s) =>
                      s.id === selected.id
                        ? { ...s, status: "stopped" as const }
                        : s,
                    ),
                  )
                }
              >
                arrêter
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <p className="rounded-lg border border-dashed px-4 py-6 text-center text-[12px] text-dim">
          Sélectionnez une ligne du tableau pour inspecter sa configuration.
        </p>
      )}
    </div>
  );
}
