import { Pill, type PillTone } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Stat } from "@/components/terminal/Stat";
import { TermCell, TermHead, TermRow, TermTable } from "@/components/terminal/TermTable";
import { TermWindow } from "@/components/terminal/TermWindow";
import { Button } from "@/components/ui/button";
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
import { validateStrategyParams } from "@/convex/strategy/params";
import { SWIFT_PRESETS } from "@/convex/strategy/schema";
import { useSyncExchangeData } from "@/hooks/use-exchange";
import { useLiveTickers } from "@/hooks/use-live-tickers";
import { useAuth } from "@/hooks/use-auth";
import { useStrategies, useStrategyExecution, useStrategyVersions } from "@/hooks/use-business";
import { useDemoExecution, useDemoAccount } from "@/hooks/use-demo";
import { useIrcGodOverview } from "@/hooks/use-irc";
import {
  MVP_PAIRS,
  HORIZON_LABEL,
  isMvpPair,
  getMvpPairMeta,
  generateMvpSeedStrategies,
  STRATEGIES as SEED,
  STRATEGY_PARAM_FIELDS,
  STRATEGY_TYPE_LABEL,
  defaultParamsFor,
  visibleParamFields,
  fmtPct,
  fmtSigned,
  fmtUsd,
  type Provider,
  type StrategyParam,
  type StrategyStatus,
  type StrategyType,
  type TradeHorizon,
} from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import { SENSITIVE_ACCESS, GUARDRAIL_ACCESS } from "@/lib/access";
import { Pause, Play, Plus, RefreshCw, Settings2, ShieldAlert, Copy, GitBranch, PlayCircle, Loader2, Activity, TestTube, TrendingUp, Clock, Calendar, Target, Info } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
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

type CreateOpts = {
  name: string;
  type: StrategyType;
  provider: Provider;
  pair: string;
  timeframe: string;
  status: StrategyStatus;
  mode: "paper" | "live";
  capital: number;
  leverage: number;
  params: StrategyParam[];
};

function NewStrategyDialog({ onAdd, disabled }: { onAdd: (o: CreateOpts) => Promise<unknown>; disabled?: boolean }) {
  const { canAccess } = useAuth();
  const revealSensitive = canAccess(SENSITIVE_ACCESS);
  const revealGuardrails = canAccess(GUARDRAIL_ACCESS);
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<StrategyType>("momentum");
  const [provider, setProvider] = useState<Provider>("okx");
  const [name, setName] = useState("");
  const [pair, setPair] = useState("ETH/USDT");
  const [timeframe, setTimeframe] = useState("1h");
  const [capital, setCapital] = useState("10000");
  const [params, setParams] = useState<StrategyParam[]>(() => defaultParamsFor("momentum"));
  const [saving, setSaving] = useState(false);

  const changeType = (t: StrategyType) => {
    setType(t);
    setParams(defaultParamsFor(t));
  };

  const setParam = (key: string, value: string) => {
    // Swift Custom : changer la cadence recharge le preset complet de la variante
    if (key === "variant" && type === "swift-custom" && value !== "auto") {
      const preset = (SWIFT_PRESETS as Record<string, Record<string, string>>)[value];
      if (preset) {
        setParams(Object.entries(preset).map(([k, v]) => ({ key: k, value: v })));
        return;
      }
    }
    setParams((prev) => prev.map((p) => (p.key === key ? { ...p, value } : p)));
  };

  const validation = validateStrategyParams(type, params);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (!validation.valid) {
      toast.error(validation.errors[0]);
      return;
    }
    setSaving(true);
    try {
      await onAdd({
        name: name.trim(),
        type,
        provider,
        pair,
        timeframe,
        status: "paper",
        mode: "paper",
        capital: Number(capital) || 10000,
        leverage: 3,
        params,
      });
      setName("");
      setOpen(false);
      toast.success("Stratégie créée en mode paper.");
    } catch (err: any) {
      toast.error(`Erreur: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const fields = visibleParamFields(type, { revealSensitive, revealGuardrails });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1.5" disabled={disabled} title={disabled ? "Réservé aux rôles admin/moderator" : undefined}>
          <Plus className="size-3.5" />
          Nouvelle stratégie
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto font-mono">
        <DialogHeader>
          <DialogTitle className="text-[15px]">nouvelle_stratégie</DialogTitle>
          <DialogDescription>
            Création en mode paper. Les paramètres sont validés (bornes,
            contraintes croisées, garde-fous anti sur-optimisation).
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-3 py-2">
          <label className="grid gap-1.5 text-[11px] text-dim">
            identifiant (slug)
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="momentum-btcusdt-30m" className="font-mono" required />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1.5 text-[11px] text-dim">
              type
              <Select value={type} onValueChange={(v) => changeType(v as StrategyType)}>
                <SelectTrigger className="font-mono">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="font-mono">
                  {(Object.keys(STRATEGY_TYPE_LABEL) as StrategyType[])
                    .filter((t) => revealSensitive || t !== "swift-custom-enhanced")
                    .map((t) => (
                    <SelectItem key={t} value={t}>
                      {STRATEGY_TYPE_LABEL[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="grid gap-1.5 text-[11px] text-dim">
              provider
              <Select value={provider} onValueChange={(v) => setProvider(v as Provider)}>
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
              <Input value={pair} onChange={(e) => setPair(e.target.value)} className="font-mono" required />
            </label>
            <label className="grid gap-1.5 text-[11px] text-dim">
              timeframe
              <Input value={timeframe} onChange={(e) => setTimeframe(e.target.value)} className="font-mono" required />
            </label>
            <label className="col-span-2 grid gap-1.5 text-[11px] text-dim">
              capital alloué (USDT)
              <Input value={capital} onChange={(e) => setCapital(e.target.value)} className="font-mono" type="number" min="100" />
            </label>
          </div>

          <fieldset className="rounded-md border border-border bg-card/60 p-3">
            <legend className="px-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ok">
              params::{type}
            </legend>
            <div className="grid grid-cols-2 gap-3">
              {fields.map((f) => (
                <label key={f.key} className="grid gap-1 text-[11px] text-dim">
                  <span className="flex items-baseline justify-between">
                    <span>{f.label}</span>
                    {f.hint && <span className="text-[9px] text-dim/60">{f.hint}</span>}
                  </span>
                  {f.type === "select" ? (
                    <Select value={params.find((p) => p.key === f.key)?.value ?? f.default} onValueChange={(v) => setParam(f.key, v)}>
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
                      value={params.find((p) => p.key === f.key)?.value ?? f.default}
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

          {validation.warnings.length > 0 && (
            <div className="rounded border border-warn/30 bg-warn/5 px-3 py-2 text-[10.5px] text-warn">
              {validation.warnings.map((w) => (
                <p key={w}>⚠ {w}</p>
              ))}
            </div>
          )}

          <DialogFooter className="mt-2">
            <Button type="submit" className="font-mono" disabled={saving || !validation.valid}>
              {saving ? "création..." : "enregistrer"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditParamsDialog({
  strategy,
  onSave,
}: {
  strategy: any;
  onSave: (params: StrategyParam[], note?: string) => Promise<unknown>;
}) {
  const { canAccess } = useAuth();
  const revealSensitive = canAccess(SENSITIVE_ACCESS);
  const revealGuardrails = canAccess(GUARDRAIL_ACCESS);
  const [open, setOpen] = useState(false);
  const [params, setParams] = useState<StrategyParam[]>(strategy.params ?? []);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setParams(strategy.params ?? []);
  }, [open, strategy.params]);

  const setParam = (key: string, value: string) => {
    // Swift Custom : changer la cadence recharge le preset complet de la variante
    if (key === "variant" && strategy.type === "swift-custom" && value !== "auto") {
      const preset = (SWIFT_PRESETS as Record<string, Record<string, string>>)[value];
      if (preset) {
        setParams(Object.entries(preset).map(([k, v]) => ({ key: k, value: v })));
        return;
      }
    }
    setParams((prev) => prev.map((p) => (p.key === key ? { ...p, value } : p)));
  };

  const validation = validateStrategyParams(strategy.type, params);
  const fields = visibleParamFields(strategy.type as StrategyType, { revealSensitive, revealGuardrails });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validation.valid) {
      toast.error(validation.errors[0]);
      return;
    }
    setSaving(true);
    try {
      await onSave(params, note.trim() || undefined);
      setOpen(false);
      setNote("");
      toast.success(`Version ${(strategy.version ?? 0) + 1} enregistrée.`);
    } catch (err: any) {
      toast.error(`Erreur: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="gap-1.5 font-mono">
          <Settings2 className="size-3.5" />
          éditer params
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto font-mono">
        <DialogHeader>
          <DialogTitle className="text-[15px]">
            edit_params::{strategy.name} (v{(strategy.version ?? 0) + 1})
          </DialogTitle>
          <DialogDescription>
            La sauvegarde valide les paramètres puis incrémente le numéro de
            version. La version courante est archivée.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-3 py-2">
          <div className="grid grid-cols-2 gap-3">
            {fields.map((f) => (
              <label key={f.key} className="grid gap-1 text-[11px] text-dim">
                <span className="flex items-baseline justify-between">
                  <span>{f.label}</span>
                  {f.hint && <span className="text-[9px] text-dim/60">{f.hint}</span>}
                </span>
                {f.type === "select" ? (
                  <Select value={params.find((p) => p.key === f.key)?.value ?? f.default} onValueChange={(v) => setParam(f.key, v)}>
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
                    value={params.find((p) => p.key === f.key)?.value ?? f.default}
                    onChange={(e) => setParam(f.key, e.target.value)}
                    className="h-8 font-mono"
                    type={f.type === "number" ? "number" : "text"}
                    step={f.type === "number" ? "0.1" : undefined}
                  />
                )}
              </label>
            ))}
          </div>
          <label className="grid gap-1.5 text-[11px] text-dim">
            note de version
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="ex: stop élargi après drawdown de juillet" className="font-mono" />
          </label>
          {validation.warnings.length > 0 && (
            <div className="rounded border border-warn/30 bg-warn/5 px-3 py-2 text-[10.5px] text-warn">
              {validation.warnings.map((w) => (
                <p key={w}>⚠ {w}</p>
              ))}
            </div>
          )}
          <DialogFooter className="mt-2">
            <Button type="submit" className="font-mono" disabled={saving || !validation.valid}>
              {saving ? "sauvegarde..." : `sauvegarder v${(strategy.version ?? 0) + 1}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AutoDisableDialog({ strategy, onDisable }: { strategy: any; onDisable: (reason: string) => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("Perte journalière ≥ 3 % — kill switch");
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) return;
    setSaving(true);
    try {
      await onDisable(reason.trim());
      setOpen(false);
      toast.info(`Stratégie désactivée — ${reason.trim()}`);
    } catch (err: any) {
      toast.error(`Erreur: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="gap-1.5 font-mono text-danger">
          <ShieldAlert className="size-3.5" />
          désactiver (anomalie)
        </Button>
      </DialogTrigger>
      <DialogContent className="font-mono">
        <DialogHeader>
          <DialogTitle className="text-[15px]">kill_switch::{strategy.name}</DialogTitle>
          <DialogDescription>
            Passe la stratégie à « stopped » avec la raison d&apos;anomalie.
            Réactivable manuellement.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-3 py-2">
          <label className="grid gap-1.5 text-[11px] text-dim">
            raison
            <Input value={reason} onChange={(e) => setReason(e.target.value)} className="font-mono" required />
          </label>
          <DialogFooter className="mt-2">
            <Button type="submit" className="font-mono" disabled={saving}>
              {saving ? "désactivation..." : "désactiver"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RiskRules({ strategy }: { strategy: any }) {
  const rec = new Map((strategy.params ?? []).map((p: any) => [p.key, p.value]));
  const stop = rec.get("stop") ?? rec.get("atr_stop") ?? "—";
  const tp = rec.get("take_profit") ?? rec.get("take_profit_atr") ?? "—";
  const trailing = rec.get("trailing_stop") ?? rec.get("trail_distance_atr");
  const be = rec.get("breakeven_after_r");
  const ichi = rec.get("ichimoku_enabled");
  const euCap = rec.get("euphoria_cap_atr");
  const calmAdx = rec.get("calm_adx_floor");
  const calmAtr = rec.get("calm_atr_floor_pct");
  const rules = [
    `Stop global : ${stop} × ATR(14)`,
    `Take profit : ${tp} × ATR(14)`,
    trailing ? `Trailing stop : ${trailing} × ATR(14)` : null,
    "Taille position : ≤ 2.5 % capital",
    `Levier max : ${strategy.leverage ?? 3} ×`,
    "Kill switch : perte journalière −3 %",
  ].filter(Boolean) as string[];

  const zenRules = [
    ichi === "on" ? "Ichimoku : LONG au-dessus / SHORT sous le nuage" : null,
    be ? `Breakeven : SL → entrée après ${be}R` : null,
    euCap ? `Euphorie : taille réduite au-delà de ${euCap}×ATR` : null,
    calmAdx ? `Calme : pas de trade sous ADX ${calmAdx}` : null,
    calmAtr ? `Calme : pas de trade sous ATR ${calmAtr} %` : null,
    "Cible : 10–15 % très bon score · 20–30 % bonus de régime",
  ].filter(Boolean) as string[];

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <TermWindow title="risk://regles" accent="amber">
        <ul className="divide-y divide-border/60 px-3.5">
          {rules.map((r) => (
            <li key={r} className="flex items-center gap-2 py-2 text-[11.5px] text-ink">
              <span className="text-ok">✔</span> {r}
            </li>
          ))}
        </ul>
      </TermWindow>
      <TermWindow title="gestion://zen" accent="green" right={<Activity className="size-3.5 text-dim" />}>
        <ul className="divide-y divide-border/60 px-3.5">
          {zenRules.map((r) => (
            <li key={r} className="flex items-center gap-2 py-2 text-[11.5px] text-ink">
              <span className="text-ok">◑</span> {r}
            </li>
          ))}
        </ul>
      </TermWindow>
    </div>
  );
}

/** Analyse du régime de marché + cadence Swift Custom recommandée (sélecteur auto). */
function SwiftSelectorPanel({ strategy }: { strategy: any }) {
  const { selectConfig } = useStrategyExecution();
  const [result, setResult] = useState<{ regime: string; variant: string; reasons: string[] } | null>(null);
  const [loading, setLoading] = useState(false);

  const analyze = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await selectConfig({
        provider: strategy.provider,
        pair: strategy.pair,
        timeframe: strategy.timeframe,
        winRate20: strategy.winRate,
        drawdownPct: strategy.maxDrawdown,
      });
      setResult({
        regime: res?.selection?.regime ?? "—",
        variant: res?.selection?.variant ?? "—",
        reasons: res?.selection?.reasons ?? [],
      });
    } catch {
      setResult(null);
    } finally {
      setLoading(false);
    }
  }, [selectConfig, strategy.provider, strategy.pair, strategy.timeframe, strategy.winRate, strategy.maxDrawdown]);

  useEffect(() => {
    analyze();
  }, [analyze]);

  return (
    <TermWindow title="swift://selecteur-regime" accent="amber" right={<Activity className="size-3.5 text-dim" />}>
      <div className="space-y-2 px-3.5 py-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-dim">régime détecté</span>
          {loading ? (
            <Loader2 className="size-3.5 animate-spin text-warn" />
          ) : (
            <span className="rounded border border-warn/30 bg-warn/5 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-warn">
              {result?.regime ?? "—"}
            </span>
          )}
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-dim">cadence recommandée</span>
          <span className="text-[12px] font-semibold text-ink">
            {result?.variant === "none" ? "aucun trade" : result?.variant ?? "—"}
          </span>
        </div>
        {result && result.reasons.length > 0 && (
          <ul className="space-y-1 border-t border-border/60 pt-2">
            {result.reasons.map((r, i) => (
              <li key={i} className="text-[10px] leading-relaxed text-dim">
                ▸ {r}
              </li>
            ))}
          </ul>
        )}
        <p className="border-t border-border/60 pt-2 text-[10px] text-dim">
          Cadence effective au prochain cycle : variante « auto » → le sélecteur choisit ; sinon preset
          figé dans les paramètres.
        </p>
      </div>
    </TermWindow>
  );
}

export function Strategies() {
  const { strategies, isLoading, add, toggleStatus, updateParams, duplicate, autoDisable, remove } = useStrategies();
  const { tickers: liveTickers, list: liveList } = useLiveTickers();
  const { syncMarketData, isSyncing } = useSyncExchangeData();
  const { isViewer, isGod, canAccess } = useAuth();
  // GOD : le testnet IRC (read-model ircSessions/ircEvents) — jamais de seed démo.
  const irc = useIrcGodOverview(isGod && !isViewer);
  const revealSensitive = canAccess(SENSITIVE_ACCESS);
  const revealGuardrails = canAccess(GUARDRAIL_ACCESS);
  const { execute } = useStrategyExecution();
  const { execute: executeDemo, runAll: runDemoAll } = useDemoExecution();
  const { isActive: isDemoActive } = useDemoAccount();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [runningDemo, setRunningDemo] = useState(false);
  const [lastTrace, setLastTrace] = useState<string | null>(null);
  const seededRef = useRef(false);

  const selected = strategies.find((s) => s._id === selectedId) ?? null;
  const { versions } = useStrategyVersions(selected?._id);

  // Seed démo : réservé aux invités (viewer) — première visite — stratégies MVP
  useEffect(() => {
    if (!isViewer) return;
    if (isLoading || strategies.length > 0 || seededRef.current) return;
    seededRef.current = true;
    const mvpSeeds = generateMvpSeedStrategies();
    mvpSeeds.forEach((s) => {
      add(s).catch(() => undefined);
    });
  }, [isLoading, strategies.length, add, isViewer]);

  const pairToSymbol = (pair: string) => pair.replace("/", "").toUpperCase();

  const handleSyncTickers = useCallback(async () => {
    const symbols = [...new Set(strategies.map((s) => pairToSymbol(s.pair)))];
    try {
      await syncMarketData(symbols);
      toast.success(`${symbols.length} paires synchronisées — prix en direct.`);
    } catch (err: any) {
      toast.error(`Sync échouée: ${err.message}`);
    }
  }, [strategies, syncMarketData]);

  const handleDuplicate = async (strategy: any) => {
    const name = window.prompt("Nom de la copie (mode paper) :", `${strategy.name}-copy`);
    if (!name?.trim()) return;
    try {
      await duplicate(strategy._id, name.trim());
      toast.success(`Dupliquée → ${name.trim()} (paper).`);
    } catch (err: any) {
      toast.error(`Erreur: ${err.message}`);
    }
  };

  const handleRemove = async (strategy: any) => {
    if (!window.confirm(`Supprimer la stratégie ${strategy.name} ?`)) return;
    try {
      await remove(strategy._id);
      if (selectedId === strategy._id) setSelectedId(null);
      toast.info("Stratégie supprimée.");
    } catch (err: any) {
      toast.error(`Erreur: ${err.message}`);
    }
  };

  /** Déclenche le pipeline E2E : signal → risk → ordre → position → audit. */
  const handleRunCycle = async (strategy: any) => {
    setRunningId(strategy._id);
    setLastTrace(null);
    try {
      const res: any = await execute({
        strategyId: strategy._id,
        strategyName: strategy.name,
        strategyType: strategy.type,
        provider: strategy.provider,
        pair: strategy.pair,
        timeframe: strategy.timeframe,
        params: strategy.params ?? [],
        capital: strategy.capital ?? 10000,
        leverage: strategy.leverage ?? 3,
        mode: "paper",
        paperOnly: true,
        winRate: strategy.winRate,
        maxDrawdownPct: strategy.maxDrawdown,
      });
      setLastTrace(res?.trace ?? null);
      if (res?.executed) {
        toast.success(`Cycle exécuté — ${strategy.pair} ${res.signal?.direction ?? ""} · ${res.result?.fillPrice?.toFixed(4) ?? ""} · ${res.latencyMs ?? 0}ms`);
      } else if (res?.blocked) {
        toast.warning(`Cycle bloqué — ${res.reason ?? "risk engine"}`);
      } else if (res?.reason === "no-signal") {
        toast.info("Cycle terminé — aucun signal.");
      } else {
        toast.error(`Cycle en erreur — ${res?.error ?? "inconnu"}`);
      }
    } catch (err: any) {
      toast.error(`Erreur pipeline: ${err.message}`);
    } finally {
      setRunningId(null);
    }
  };

  /** Déclenche le pipeline démo : signal → risk → ordre simulé → position virtuelle. */
  const handleRunDemoCycle = async (strategy: any) => {
    setRunningDemo(true);
    setLastTrace(null);
    try {
      const res: any = await executeDemo({
        strategyId: strategy._id,
        strategyName: strategy.name,
        strategyType: strategy.type,
        provider: strategy.provider,
        pair: strategy.pair,
        timeframe: strategy.timeframe,
        params: strategy.params ?? [],
        capital: strategy.capital ?? 10000,
        leverage: strategy.leverage ?? 3,
      });
      setLastTrace(res?.trace ?? null);
      if (res?.executed) {
        toast.success(`Cycle démo — ${strategy.pair} ${res.signal?.direction ?? ""} · PnL: ${res.result?.pnl?.toFixed(2) ?? "?"} USDT`);
      } else if (res?.blocked) {
        toast.warning(`Cycle démo bloqué — ${res.reason ?? "risk engine"}`);
      } else if (res?.reason === "no-signal") {
        toast.info("Cycle démo — aucun signal.");
      } else {
        toast.error(`Cycle démo erreur — ${res?.error ?? "inconnu"}`);
      }
    } catch (err: any) {
      toast.error(`Erreur démo: ${err.message}`);
    } finally {
      setRunningDemo(false);
    }
  };

  return (
    <div className="fade-up space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] text-dim">
            orchestrateur de stratégies · {strategies.length} définies · données persistées
          </p>
          <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
            Stratégies
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" className="gap-1.5 font-mono" onClick={handleSyncTickers} disabled={isSyncing}>
            <RefreshCw className={cn("size-3.5", isSyncing && "animate-spin")} />
            {isSyncing ? "sync..." : "prix live"}
          </Button>
          <NewStrategyDialog
            disabled={isViewer}
            onAdd={async (o) => {
              const id = await add(o);
              setSelectedId(id as unknown as string);
            }}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {liveList.slice(0, 4).map((t) => (
          <Stat
            key={`${t.source}-${t.symbol}`}
            label={t.symbol}
            value={t.lastPrice > 100 ? t.lastPrice.toLocaleString("en-US", { maximumFractionDigits: 2 }) : t.lastPrice.toLocaleString("en-US", { maximumFractionDigits: 6 })}
            delta={`${t.price24hPct >= 0 ? "+" : ""}${t.price24hPct.toFixed(2)} %`}
            hint={`${t.source === "ws" ? "flux public" : t.source === "db" ? "sync provider" : "démo"} · vol 24h ${(t.volume24h / 1e6).toFixed(1)}M`}
          />
        ))}
      </div>

      {/* ---- GOD : testnet IRC observable (read-model ircSessions/ircEvents) ---- */}
      {isGod && !isViewer && (
        <>
          <SectionHeading
            marker="irc_testnet"
            title="Testnet IRC — sessions en cours"
            right={
              <span className="text-[10px] uppercase tracking-widest text-dim">
                {irc.activeCount} active{irc.activeCount > 1 ? "s" : ""} · {irc.totalCount} total{irc.totalCount > 1 ? "s" : ""}
              </span>
            }
          />
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {irc.activeSessions.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-6 text-center text-[12px] text-dim md:col-span-2 xl:col-span-3">
                Aucune session IRC active — lancez les tests IRC depuis le panneau dédié (état Auto ou Force run).
              </div>
            ) : (
              irc.activeSessions.map((s) => {
                const pnlPct = s.currentPnlPct ?? 0;
                return (
                  <TermWindow
                    key={s.id}
                    title={`irc://${s.pair.replace("/", "")} · ${s.strategy}`}
                    accent={pnlPct >= 0 ? "green" : "amber"}
                  >
                    <div className="divide-y divide-border/60 text-[11px]">
                      <div className="flex items-center justify-between px-3.5 py-2">
                        <span className="text-dim">signal</span>
                        <span className="font-mono font-semibold text-ink">{s.currentSignal ?? "HOLD"} · {s.currentAction ?? "WAIT"}</span>
                      </div>
                      <div className="flex items-center justify-between px-3.5 py-2">
                        <span className="text-dim">prix</span>
                        <span className="font-mono text-ink">{s.currentPrice?.toFixed(4) ?? "—"}</span>
                      </div>
                      <div className="flex items-center justify-between px-3.5 py-2">
                        <span className="text-dim">pnl</span>
                        <span className={cn("font-mono font-semibold", pnlPct >= 0 ? "text-ok" : "text-danger")}>
                          {pnlPct >= 0 ? "+" : ""}{pnlPct.toFixed(3)} %
                        </span>
                      </div>
                      <div className="flex items-center justify-between px-3.5 py-2">
                        <span className="text-dim">tick</span>
                        <span className="font-mono text-ink">#{s.ticksProcessed} · {s.provider?.toUpperCase() ?? "OKX"}</span>
                      </div>
                    </div>
                  </TermWindow>
                );
              })
            )}
          </div>
        </>
      )}

      {/* ---- MVP Pairs Panel — 3 horizons ---- */}
      <SectionHeading marker="paires_mvp" title="Paires MVP" right={`${MVP_PAIRS.length} paires · 2 stratégies max/paire · ${[...new Set(MVP_PAIRS.map((p) => p.horizon))].length} horizons`} />
      <div className="grid gap-4 lg:grid-cols-3">
        {(["court", "moyen", "long"] as TradeHorizon[]).map((horizon) => {
          const pairs = MVP_PAIRS.filter((p) => p.horizon === horizon).sort((a, b) => a.liquidityRank - b.liquidityRank);
          const icon = horizon === "court" ? TrendingUp : horizon === "moyen" ? Clock : Calendar;
          const HorizonIcon = icon;
          return (
            <TermWindow key={horizon} title={`mvp://${horizon}`} accent={horizon === "long" ? "amber" : "green"}>
              <div className="divide-y divide-border/60">
                {pairs.map((pair) => (
                  <div key={pair.symbol} className="flex flex-col gap-1.5 px-3.5 py-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[13px] font-semibold text-ink">{pair.symbol}</span>
                      <span className="font-mono text-[9.5px] text-dim">tf: {pair.recommendedTf}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[9.5px] text-dim/60">
                      <span>fallback:</span>
                      <span className="font-mono text-dim">{pair.fallback}</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {pair.strategies.filter((st) => revealSensitive || st !== "swift-custom-enhanced").map((st) => (
                        <span
                          key={st}
                          className="rounded border border-border/60 bg-muted/50 px-1.5 py-0.5 font-mono text-[10px] leading-tight text-dim"
                        >
                          {STRATEGY_TYPE_LABEL[st]}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </TermWindow>
          );
        })}
      </div>

      <SectionHeading marker="strategies" title="Stratégies" right={`${strategies.length} définies`} />

      <TermTable
        head={
          <>
            <TermHead>Stratégie</TermHead>
            <TermHead>Type</TermHead>
            <TermHead className="text-right">v</TermHead>
            <TermHead className="text-right">Statut</TermHead>
            <TermHead className="text-right">PnL 24 h</TermHead>
            <TermHead className="text-right">PnL 30 j</TermHead>
            <TermHead className="text-right">Win rate</TermHead>
            <TermHead className="text-right">Action</TermHead>
          </>
        }
      >
        {strategies.map((s) => (
          <TermRow key={s._id} onClick={() => setSelectedId(s._id)} className={cn(selectedId === s._id && "bg-accent/60 hover:bg-accent/60")}>
            <TermCell>
              <span className="font-semibold text-ink">{s.name}</span>
              {isMvpPair((s as any).pair) && (
                <span className="ml-1.5 rounded border border-ok/30 bg-ok/5 px-1 py-px font-mono text-[9px] text-ok" title="Périmètre MVP">MVP</span>
              )}
              <span className="ml-2 text-[10.5px] text-dim">
                {s.pair} · {s.timeframe} · {s.provider}
              </span>
              {s.autoDisableReason && (
                <span className="ml-2 inline-flex items-center gap-1 text-[10px] text-danger">
                  <ShieldAlert className="size-3" /> auto-stop
                </span>
              )}
            </TermCell>
            <TermCell className="text-dim">{STRATEGY_TYPE_LABEL[s.type as StrategyType]}</TermCell>
            <TermCell className="text-right tabular-nums text-dim">v{s.version ?? 1}</TermCell>
            <TermCell className="text-right">
              <Pill tone={STATUS_TONE[s.status as StrategyStatus]} pulse={s.status === "running"}>
                {STATUS_LABEL[s.status as StrategyStatus]}
              </Pill>
            </TermCell>
            <TermCell className={cn("text-right font-semibold", s.pnl24h >= 0 ? "text-ok" : "text-danger")}>
              {fmtSigned(s.pnl24h)}
            </TermCell>
            <TermCell className={cn("text-right font-semibold", s.pnl30d >= 0 ? "text-ok" : "text-danger")}>
              {fmtSigned(s.pnl30d)}
            </TermCell>
            <TermCell className="text-right text-dim">{s.winRate > 0 ? fmtPct(s.winRate) : "—"}</TermCell>
            <TermCell className="text-right" onClick={(e) => e.stopPropagation()}>
              {(s.status === "running" || s.status === "paused") && (
                <Button size="icon-sm" variant="outline" onClick={() => toggleStatus(s._id, s.status)} title={s.status === "running" ? "Mettre en pause" : "Relancer"}>
                  {s.status === "running" ? <Pause className="size-3.5 text-warn" /> : <Play className="size-3.5 text-ok" />}
                </Button>
              )}
            </TermCell>
          </TermRow>
        ))}
        {!isLoading && strategies.length === 0 && (
          <TermRow className="hover:bg-transparent">
            <TermCell colSpan={8} className="py-8 text-center text-dim">
              Aucune stratégie — créez la première.
            </TermCell>
          </TermRow>
        )}
      </TermTable>

      <SectionHeading
        marker="##"
        title="Configuration"
        right={selected && <span className="text-[10px] uppercase tracking-widest text-dim">{selected.name}</span>}
      />
      {selected ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {selected.autoDisableReason && (
              <div className="flex items-start gap-2 rounded border border-danger/30 bg-danger/[0.05] px-3 py-2.5 text-[11.5px] text-danger">
                <ShieldAlert className="mt-0.5 size-4 shrink-0" />
                <span>
                  <span className="font-semibold">Désactivée automatiquement : </span>
                  {selected.autoDisableReason}
                </span>
              </div>
            )}
            <TermWindow title={`config://parametres (v${selected.version ?? 1})`} right={<Settings2 className="size-3.5 text-dim" />}>
              <div className="grid gap-px bg-border/60 sm:grid-cols-2">
                {(selected.params ?? [])
                  .filter((p: StrategyParam) => !(STRATEGY_PARAM_FIELDS[selected.type as StrategyType] ?? []).some((f) => f.key === p.key && (f.hidden || (f.sensitive && !revealSensitive) || (f.guardrail && !revealGuardrails))))
                  .map((p: StrategyParam, i: number) => (
                  <div key={i} className="flex items-center justify-between gap-3 bg-card px-3.5 py-2.5">
                    <span className="text-[11.5px] text-dim">{p.key}</span>
                    <span className="text-[12px] font-semibold tabular-nums text-ink">{p.value}</span>
                  </div>
                ))}
                <div className="flex items-center justify-between gap-3 bg-card px-3.5 py-2.5">
                  <span className="text-[11.5px] text-dim">capital</span>
                  <span className="text-[12px] font-semibold tabular-nums text-ink">{fmtUsd(selected.capital, 0)}</span>
                </div>
                <div className="flex items-center justify-between gap-3 bg-card px-3.5 py-2.5">
                  <span className="text-[11.5px] text-dim">sharpe</span>
                  <span className="text-[12px] font-semibold tabular-nums text-ink">{selected.sharpe > 0 ? selected.sharpe.toFixed(2) : "—"}</span>
                </div>
              </div>
              <div className="border-t bg-muted/40 px-3.5 py-2.5 text-[11px] text-dim">
                Toute modification des paramètres crée une version archivée.
                Le pipeline exécute la version active (v{selected.version ?? 1}).
              </div>
            </TermWindow>

            {selected.type === "swift-custom" && <SwiftSelectorPanel strategy={selected} />}

            <TermWindow title="versions://historique" accent="green">
              {versions.length === 0 ? (
                <p className="px-3.5 py-3 text-[11px] text-dim">
                  Aucune version archivée — la stratégie est à v{selected.version ?? 1} (création).
                </p>
              ) : (
                <div className="divide-y divide-border/60">
                  {versions.map((v) => (
                    <div key={v._id} className="flex items-start justify-between gap-3 px-3.5 py-2.5">
                      <div>
                        <p className="text-[12px] font-semibold text-ink">v{v.version}</p>
                        <p className="text-[10.5px] text-dim">
                          {v.params.length} paramètres
                          {v.note ? ` · ${v.note}` : ""}
                        </p>
                      </div>
                      <span className="shrink-0 text-[10px] tabular-nums text-dim">
                        {new Date(v.createdAt).toLocaleString("fr-FR")}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </TermWindow>
          </div>

          <div className="space-y-4">
            <RiskRules strategy={selected} />
            {lastTrace && (
              <div className="rounded-md border border-ok/30 bg-ok/5 px-3 py-2.5 font-mono text-[10.5px] text-ink">
                <span className="text-ok">▸ </span>
                {lastTrace}
              </div>
            )}
            <div className="flex flex-col gap-2">
              <Button
                size="sm"
                className="gap-1.5 font-mono"
                onClick={() => handleRunCycle(selected)}
                disabled={runningId === selected._id || selected.status === "stopped" || isViewer}
                title={isViewer ? "Réservé aux rôles admin/moderator" : undefined}
              >
                {runningId === selected._id ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <PlayCircle className="size-3.5" />
                )}
                {runningId === selected._id ? "cycle en cours..." : "run cycle (paper)"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 font-mono"
                onClick={() => handleRunDemoCycle(selected)}
                disabled={runningDemo || !isDemoActive || selected.status === "stopped"}
                title={!isDemoActive ? "Activez le mode démo dans Settings" : undefined}
              >
                {runningDemo ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <TestTube className="size-3.5" />
                )}
                {runningDemo ? "démo en cours..." : "run cycle (démo)"}
              </Button>
              {selected.status === "stopped" ? (
                <Button variant="outline" className="font-mono" onClick={() => toggleStatus(selected._id, selected.status)}>
                  <Play className="size-3.5 text-ok" /> relancer
                </Button>
              ) : (
                <Button
                  variant="outline"
                  className="font-mono"
                  onClick={() => toggleStatus(selected._id, selected.status)}
                  disabled={selected.status === "paper"}
                  title={selected.status === "paper" ? "Passez d'abord en running" : undefined}
                >
                  {selected.status === "running" ? "mettre en pause" : "démarrer"}
                </Button>
              )}
              <div className="grid grid-cols-2 gap-2">
                <EditParamsDialog strategy={selected} onSave={(params, note) => updateParams({ strategyId: selected._id, params, note })} />
                <Button size="sm" variant="outline" className="gap-1.5 font-mono" onClick={() => handleDuplicate(selected)} disabled={isViewer} title={isViewer ? "Réservé aux rôles admin/moderator" : undefined}>
                  <Copy className="size-3.5" /> dupliquer
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <AutoDisableDialog strategy={selected} onDisable={(reason) => autoDisable(selected._id, reason)} />
                <Button size="sm" variant="outline" className="gap-1.5 font-mono" onClick={() => handleRemove(selected)} disabled={isViewer} title={isViewer ? "Réservé aux rôles admin/moderator" : undefined}>
                  <GitBranch className="size-3.5 rotate-180" /> supprimer
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <p className="rounded-lg border border-dashed px-4 py-6 text-center text-[12px] text-dim">
          Sélectionnez une ligne du tableau pour inspecter sa configuration, ses versions et ses règles de risque.
        </p>
      )}
    </div>
  );
}
