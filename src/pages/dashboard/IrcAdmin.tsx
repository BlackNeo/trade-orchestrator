/* ============================================================
   STRATOS — V3.3-FINAL — Panneau admin IRC
   3 états (Stop / Auto / Manuel) + provider (OKX défaut)
   + Force run now + notifications.
   ============================================================ */

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import {
  Activity,
  AlertOctagon,
  Brain,
  CheckCircle2,
  CircleDashed,
  Pause,
  Play,
  RefreshCcw,
  Settings2,
  Square,
  Timer,
  Radio,
  Zap,
} from "lucide-react";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Pill } from "@/components/terminal/Pill";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type IrcState = "stop" | "auto" | "manual";
type IrcProvider = "okx" | "binance";

const STATE_LABEL: Record<IrcState, string> = {
  stop: "Stop",
  auto: "Auto",
  manual: "Manuel",
};

export function IrcAdmin() {
  const data = useQuery(api.strategy.ircActions.getIrcSettings);
  const lastSessions = useQuery(api.strategy.ircActions.getIrcLastSessions, { n: 10 });
  const autoTuneLog = useQuery(api.strategy.ircActions.getIrcAutoTuneLog, { n: 8 });
  const setIrcState = useMutation(api.strategy.ircActions.setIrcState);
  const setIrcProvider = useMutation(api.strategy.ircActions.setIrcProvider);
  const updateSettings = useMutation(api.strategy.ircActions.updateIrcSettings);
  const forceRun = useMutation(api.strategy.ircActions.forceRunIrcTick);

  const settings = (data as any)?.settings;
  const ircState: IrcState = settings?.ircState ?? "auto";
  const ircProvider: IrcProvider = settings?.ircProvider ?? "okx";

  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"observe" | "fullcontrol">("fullcontrol");
  const [tier, setTier] = useState<"starter" | "small" | "standard" | "large">("small");
  const [minD, setMinD] = useState(30);
  const [maxD, setMaxD] = useState(240);
  const [nStart, setNStart] = useState(true);
  const [nStop, setNStop] = useState(true);
  const [nHalt, setNHalt] = useState(true);
  const [nTune, setNTune] = useState(true);

  // Sync form with server-side defaults once loaded
  const synced = useMemo(() => {
    if (!settings) return null;
    return {
      mode: settings.ircMode,
      tier: settings.ircCapitalTier,
      minD: Math.floor((settings.ircMinDurationSec ?? 1800) / 60),
      maxD: Math.floor((settings.ircMaxDurationSec ?? 14400) / 60),
      nStart: settings.ircNotifyOnStart,
      nStop: settings.ircNotifyOnStop,
      nHalt: settings.ircNotifyOnHalt,
      nTune: settings.ircNotifyOnAutoTune,
    };
  }, [settings]);
  if (synced && Number.isFinite(synced.minD) && Number.isFinite(synced.maxD)) {
    if (synced.mode !== mode) setMode(synced.mode as any);
    if (synced.tier !== tier) setTier(synced.tier as any);
    if (synced.minD !== minD) setMinD(synced.minD);
    if (synced.maxD !== maxD) setMaxD(synced.maxD);
    if (synced.nStart !== nStart) setNStart(synced.nStart);
    if (synced.nStop !== nStop) setNStop(synced.nStop);
    if (synced.nHalt !== nHalt) setNHalt(synced.nHalt);
    if (synced.nTune !== nTune) setNTune(synced.nTune);
  }

  const onStateChange = async (state: IrcState) => {
    setBusy(true);
    try {
      await setIrcState({ state });
      toast.success(`IRC → ${STATE_LABEL[state]}`);
    } catch (e: any) {
      toast.error(`Erreur: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const onProviderChange = async (provider: IrcProvider) => {
    setBusy(true);
    try {
      await setIrcProvider({ provider });
      toast.success(`Provider → ${provider.toUpperCase()}`);
    } catch (e: any) {
      toast.error(`Erreur: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const onForceRun = async () => {
    setBusy(true);
    try {
      const result = await forceRun({ mode, capitalPolicyTier: tier });
      toast.success("Tick IRC planifié (trigger: manual)");
    } catch (e: any) {
      toast.error(`Erreur: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const onSave = async () => {
    setBusy(true);
    try {
      await updateSettings({
        mode,
        capitalTier: tier,
        minDurationSec: Math.max(5, minD) * 60,
        maxDurationSec: Math.max(minD + 5, maxD) * 60,
        notifyOnStart: nStart,
        notifyOnStop: nStop,
        notifyOnHalt: nHalt,
        notifyOnAutoTune: nTune,
      });
      toast.success("Paramètres enregistrés");
    } catch (e: any) {
      toast.error(`Erreur: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const sessions = (lastSessions as any[]) ?? [];
  const tune = (autoTuneLog as any[]) ?? [];
  const activeSession = sessions.find((s) => !s.closedAt && s.endsAt > Date.now());
  const ircEvents = useQuery(
    api.strategy.ircActions.getIrcEvents,
    activeSession ? { sessionId: activeSession._id, n: 30 } : "skip",
  );
  const [clockMs, setClockMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setClockMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const statePill = {
    stop: { tone: "muted" as const, label: "Stop", pulse: false },
    auto: { tone: "ok" as const, label: "Auto · tick 5 min", pulse: true },
    manual: { tone: "warn" as const, label: "Manuel · pas d'auto-start", pulse: false },
  }[ircState];

  return (
    <div className="space-y-5">
      <SectionHeading
        marker="IRC"
        title="Tests automatiques (Co-pilot ML)"
        right={
          <span className="text-[10px] text-dim">
            sessions démo auto · 30 min à 4 h · capital petits porteurs (défaut 250 USD)
          </span>
        }
      />

      {/* ==================== 3-ÉTATS + PROVIDER ==================== */}
      <div className="rounded-md border border-ink/30 bg-card/40 p-4">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            {ircState === "auto" ? (
              <Play className="size-4 text-ok" />
            ) : ircState === "manual" ? (
              <Zap className="size-4 text-warn" />
            ) : (
              <Square className="size-4 text-dim" />
            )}
            <span className="text-[12px] font-semibold tracking-tight text-ink">
              État IRC
            </span>
            <Pill tone={statePill.tone} pulse={statePill.pulse}>
              {statePill.label}
            </Pill>
          </div>
          {/* Bouton Force run now (toujours disponible sauf si busy) */}
          <button
            type="button"
            onClick={onForceRun}
            disabled={busy}
            className={cn(
              "inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] transition-colors disabled:cursor-not-allowed disabled:opacity-50",
              "border-ok/40 bg-ok/10 text-ok hover:bg-ok/20",
            )}
          >
            Force run now
            <Zap className="size-3" />
          </button>
        </div>

        {/* 3 états */}
        <div className="flex gap-2 mb-3">
          {(["stop", "auto", "manual"] as IrcState[]).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onStateChange(s)}
              disabled={busy || ircState === s}
              className={cn(
                "flex-1 rounded-md border px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.15em] transition-colors disabled:cursor-not-allowed",
                ircState === s
                  ? s === "auto"
                    ? "border-ok/60 bg-ok/15 text-ok"
                    : s === "manual"
                      ? "border-warn/60 bg-warn/15 text-warn"
                      : "border-dim/40 bg-card/30 text-dim"
                  : "border-ink/30 bg-card/20 text-dim hover:border-ink/50 hover:text-ink",
              )}
            >
              {s === "stop" && <Square className="inline size-3 mr-1" />}
              {s === "auto" && <Play className="inline size-3 mr-1" />}
              {s === "manual" && <Zap className="inline size-3 mr-1" />}
              {STATE_LABEL[s]}
            </button>
          ))}
        </div>

        {/* Provider */}
        <div className="flex items-center gap-3">
          <span className="text-[10px] uppercase tracking-[0.18em] text-dim">Provider</span>
          {(["okx", "binance"] as IrcProvider[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onProviderChange(p)}
              disabled={busy || ircProvider === p}
              className={cn(
                "rounded-md border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.15em] transition-colors disabled:cursor-not-allowed",
                ircProvider === p
                  ? "border-ok/60 bg-ok/15 text-ok"
                  : "border-ink/30 bg-card/20 text-dim hover:border-ink/50 hover:text-ink",
              )}
            >
              {p.toUpperCase()}
            </button>
          ))}
        </div>

        {ircState === "manual" && (
          <p className="mt-2 text-[10px] text-dim">
            En mode Manuel, les sessions ne démarrent pas automatiquement — utilisez « Force run now ».
          </p>
        )}
        {ircState === "stop" && (
          <p className="mt-2 text-[10px] text-dim">
            IRC à l'arrêt. Aucune session planifiée ni exécutée.
          </p>
        )}
      </div>

      {/* ==================== POC OBSERVABLE ==================== */}
      <div className="rounded-md border border-ok/40 bg-ok/[0.04] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Radio className="size-4 text-ok" />
            <h3 className="text-[12px] font-semibold tracking-tight text-ink">POC simulation observable</h3>
            {activeSession && <Pill tone="ok" pulse>RUNNING · PAPER</Pill>}
          </div>
          <span className="text-[10px] text-dim">aucun ordre réel · données réactives</span>
        </div>
        {!activeSession ? (
          <div className="rounded border border-dashed border-ink/30 bg-card/30 p-4 text-center text-[11.5px] text-dim">
            <Timer className="mx-auto mb-1 size-4" />
            Aucune session IRC active. Passez en Auto et lancez un compte démo ; le prochain tick
            créera une session de 30 min à 4 h.
          </div>
        ) : (() => {
          const elapsed = Math.max(0, clockMs - activeSession.startedAt);
          const remaining = Math.max(0, activeSession.endsAt - clockMs);
          const progress = Math.min(100, Math.max(0, (elapsed / Math.max(1, activeSession.durationSec * 1000)) * 100));
          const formatClock = (ms: number) => {
            const total = Math.floor(ms / 1000);
            const h = Math.floor(total / 3600);
            const m = Math.floor((total % 3600) / 60);
            const s = total % 60;
            return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m ${String(s).padStart(2, "0")}s`;
          };
          return (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Metric label="Mise" value={`${Number(activeSession.capitalUsd ?? 0).toLocaleString("fr-FR")} USD`} />
                <Metric label="Durée" value={`${Math.round(activeSession.durationSec / 60)} min`} />
                <Metric label="Écoulé" value={formatClock(elapsed)} />
                <Metric label="Restant" value={formatClock(remaining)} accent />
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-ink/10">
                <div className="h-full rounded-full bg-ok transition-all" style={{ width: `${progress}%` }} />
              </div>
              <div className="grid gap-2 text-[11px] sm:grid-cols-2 lg:grid-cols-4">
                <div><span className="text-dim">Pair</span> <strong className="font-mono text-ink">{activeSession.pair}</strong></div>
                <div><span className="text-dim">Provider</span> <strong className="font-mono text-ink">{(activeSession.provider ?? ircProvider).toUpperCase()}</strong></div>
                <div><span className="text-dim">Signal</span> <strong className="font-mono text-ok">{activeSession.currentSignal ?? "—"}</strong></div>
                <div><span className="text-dim">Action</span> <strong className="font-mono text-ink">{activeSession.currentAction ?? "WAIT"}</strong></div>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 border-t border-ok/20 pt-3">
                <Metric label="Prix simulé" value={activeSession.currentPrice ? activeSession.currentPrice.toFixed(4) : "—"} />
                <Metric label="Equity IRC" value={activeSession.currentEquity ? `${activeSession.currentEquity.toFixed(2)} USD` : "—"} />
                <Metric label="PnL courant" value={activeSession.currentPnlPct !== undefined ? `${activeSession.currentPnlPct >= 0 ? "+" : ""}${activeSession.currentPnlPct.toFixed(3)} %` : "—"} accent />
                <Metric label="Ticks / événements" value={`${activeSession.ticksProcessed ?? 0} / ${(ircEvents as any[] | undefined)?.length ?? 0}`} />
              </div>
              <p className="text-[10px] text-dim">
                Simulation alimentée par le cron IRC · dernier tick : {activeSession.lastTickAt ? new Date(activeSession.lastTickAt).toLocaleTimeString("fr-FR") : "en attente"} · les ordres paper/equity alimentent les vues démo réactives.
              </p>
            </div>
          );
        })()}
      </div>

      {/* ==================== PARAMÈTRES ==================== */}
      <div className="rounded-md border border-ink/30 bg-card/40 p-4">
        <div className="mb-3 flex items-center gap-2">
          <Settings2 className="size-3 text-ok" />
          <h3 className="text-[12px] font-semibold tracking-tight text-ink">Paramètres</h3>
          <span className="text-[10px] text-dim">auto-réglés · modifiables pour pousser les tests</span>
        </div>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <Field label="Mode Co-pilot">
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as "observe" | "fullcontrol")}
              className="h-8 rounded-md border border-ink/30 bg-card/30 px-2 text-[12px] text-ink"
            >
              <option value="observe">Observe (propose sans toucher)</option>
              <option value="fullcontrol">Fullcontrol (auto-applique ≥ 55 %)</option>
            </select>
          </Field>
          <Field label="Tier capital">
            <select
              value={tier}
              onChange={(e) => setTier(e.target.value as "starter" | "small" | "standard" | "large")}
              className="h-8 rounded-md border border-ink/30 bg-card/30 px-2 text-[12px] text-ink"
            >
              <option value="starter">Starter — 100 USD</option>
              <option value="small">Small (petit porteur) — 250 USD</option>
              <option value="standard">Standard — 1 000 USD</option>
              <option value="large">Large (confirmé) — 10 000 USD</option>
            </select>
          </Field>
          <Field label="Durée min (min)">
            <input
              type="number"
              min={5}
              value={minD}
              onChange={(e) => setMinD(Number(e.target.value) || 5)}
              className="h-8 rounded-md border border-ink/30 bg-card/30 px-2 font-mono text-[12px] text-ink"
            />
          </Field>
          <Field label="Durée max (min)">
            <input
              type="number"
              min={minD + 5}
              value={maxD}
              onChange={(e) => setMaxD(Number(e.target.value) || minD + 5)}
              className="h-8 rounded-md border border-ink/30 bg-card/30 px-2 font-mono text-[12px] text-ink"
            />
          </Field>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Toggle label="Notif démarrage session" checked={nStart} onChange={setNStart} />
          <Toggle label="Notif clôture session" checked={nStop} onChange={setNStop} />
          <Toggle label="Notif emergency brake" checked={nHalt} onChange={setNHalt} />
          <Toggle label="Notif ML appliqué" checked={nTune} onChange={setNTune} />
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onSave}
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-md border border-ok/60 bg-ok/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-ok transition-colors hover:bg-ok/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CheckCircle2 className="size-3" /> Enregistrer
          </button>
        </div>
      </div>

      {/* ==================== TIMELINE IRC ==================== */}
      {activeSession && (
        <div className="rounded-md border border-ink/30 bg-card/40 p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="size-3 text-ok" />
              <h3 className="text-[12px] font-semibold tracking-tight text-ink">Contenu en action</h3>
            </div>
            <span className="text-[10px] text-dim">timeline IRC · session {activeSession._id.toString().slice(-6)}</span>
          </div>
          {!(ircEvents as any[])?.length ? (
            <div className="rounded border border-dashed border-ink/30 bg-card/30 p-3 text-center text-[11px] text-dim">
              Premier événement en attente du prochain tick de simulation.
            </div>
          ) : (
            <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
              {(ircEvents as any[]).map((event) => (
                <div key={event._id} className="grid grid-cols-[auto_1fr] gap-2 rounded border border-ink/15 bg-card/30 px-2.5 py-2 text-[11px]">
                  <span className="font-mono text-[10px] text-dim">{new Date(event.timestamp).toLocaleTimeString("fr-FR")}</span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Pill tone={event.action === "WAIT" ? "muted" : "ok"}>{event.kind}</Pill>
                      {event.signal && <span className="font-mono text-ok">{event.signal}</span>}
                      {event.price !== undefined && <span className="font-mono text-dim">@ {Number(event.price).toFixed(4)}</span>}
                    </div>
                    <p className="mt-0.5 break-words text-dim">{event.message}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== DERNIÈRES EXÉCUTIONS ==================== */}
      <div className="rounded-md border border-ink/30 bg-card/40 p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <RefreshCcw className="size-3 text-ok" />
            <h3 className="text-[12px] font-semibold tracking-tight text-ink">
              Dernières exécutions
            </h3>
          </div>
          <span className="text-[10px] text-dim">{sessions.length} sessions affichées</span>
        </div>
        {sessions.length === 0 ? (
          <div className="rounded border border-dashed border-ink/30 bg-card/30 p-4 text-center text-[11.5px] text-dim">
            <CircleDashed className="mx-auto mb-1 size-4" />
            Aucune session pour l'instant. Le tick IRC (5 min) en planifie une dès qu'un compte
            démo est actif et que l'état IRC est sur Auto.
          </div>
        ) : (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-[10.5px] md:text-[11.5px]">
              <thead>
                <tr className="border-b border-ink/20 text-left text-[10px] uppercase tracking-[0.18em] text-dim">
                  <th className="py-1.5 pr-2">Démarrée</th>
                  <th className="py-1.5 pr-2">Mise</th>
                  <th className="py-1.5 pr-2">Pair</th>
                  <th className="py-1.5 pr-2 hidden md:table-cell">Strat / horizon</th>
                  <th className="py-1.5 pr-2">Durée</th>
                  <th className="py-1.5 pr-2">Statut</th>
                  <th className="py-1.5 pr-2">PnL</th>
                  <th className="py-1.5 pr-2 hidden sm:table-cell">Trade(s)</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => {
                  const isOpen = !s.closedAt;
                  const isHalted = s.outcome === "halted";
                  const now = Date.now();
                  const elapsedMin = isOpen ? Math.round((now - s.startedAt) / 60000) : 0;
                  const remainingMin = isOpen ? Math.max(0, Math.round((s.endsAt - now) / 60000)) : 0;
                  const totalMin = Math.round(s.durationSec / 60);
                  return (
                    <tr
                      key={s._id}
                      className="border-b border-ink/10 last:border-b-0 hover:bg-card/50"
                    >
                      <td className="py-1.5 pr-2 font-mono text-[10px] text-dim">
                        {new Date(s.startedAt).toLocaleString("fr-FR", { hour12: false, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                      </td>
                      <td className="py-1.5 pr-2 text-ink">
                        <span className="font-mono text-ok">{s.capitalUsd ?? "—"} $</span>
                        <span className="hidden md:inline text-[10px] text-dim ml-1">{s.tier}</span>
                      </td>
                      <td className="py-1.5 pr-2 font-mono text-ink text-[10.5px]">{s.pair}</td>
                      <td className="py-1.5 pr-2 text-dim hidden md:table-cell">
                        {s.strategy} / {s.horizon}
                      </td>
                      <td className="py-1.5 pr-2 font-mono text-[10.5px]">
                        {isOpen ? (
                          <span className="text-ok">
                            {elapsedMin}′ <span className="text-dim">/ {Math.round(s.durationSec / 60)}′</span>
                          </span>
                        ) : (
                          <span className="text-dim">{totalMin}′</span>
                        )}
                      </td>
                      <td className="py-1.5 pr-2">
                        {isOpen ? (
                          <span className="inline-flex items-center gap-1 rounded border border-ok/40 bg-ok/10 px-1 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-ok">
                            <Activity className="size-3" /> {remainingMin}′ rest.
                          </span>
                        ) : isHalted ? (
                          <span className="inline-flex items-center gap-1 rounded border border-danger/40 bg-danger/10 px-1 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-danger">
                            <AlertOctagon className="size-3" /> halt
                          </span>
                        ) : (
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded border px-1 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.12em]",
                              s.outcome === "positive"
                                ? "border-ok/40 bg-ok/10 text-ok"
                                : s.outcome === "negative"
                                  ? "border-warn/40 bg-warn/10 text-warn"
                                  : "border-ink/30 bg-card/30 text-dim",
                            )}
                          >
                            {s.outcome ?? "—"}
                          </span>
                        )}
                      </td>
                      <td
                        className={cn(
                          "py-1.5 pr-2 font-mono text-[10.5px]",
                          (s.pnlPct ?? 0) > 0
                            ? "text-ok"
                            : (s.pnlPct ?? 0) < 0
                              ? "text-warn"
                              : "text-dim",
                        )}
                      >
                        {s.pnlPct !== undefined && s.pnlPct !== null
                          ? `${s.pnlPct > 0 ? "+" : ""}${s.pnlPct.toFixed(2)} %`
                          : "—"}
                      </td>
                      <td className="py-1.5 pr-2 font-mono text-dim hidden sm:table-cell text-[10.5px]">
                        {s.tradesCount ?? "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ==================== ML AUTO-TUNE LOG ==================== */}
      <div className="rounded-md border border-ink/30 bg-card/40 p-4">
        <div className="mb-3 flex items-center gap-2">
          <Brain className="size-3 text-ok" />
          <h3 className="text-[12px] font-semibold tracking-tight text-ink">
            ML Learner — décisions récentes
          </h3>
          <span className="text-[10px] text-dim">{tune.length} décisions</span>
        </div>
        {tune.length === 0 ? (
          <div className="rounded border border-dashed border-ink/30 bg-card/30 p-4 text-center text-[11.5px] text-dim">
            <CircleDashed className="mx-auto mb-1 size-4" />
            Aucun passage ML Learner encore — il faut au moins une session clôturée.
          </div>
        ) : (
          <div className="space-y-2">
            {tune.map((d) => (
              <div
                key={d._id}
                className="rounded border border-ink/20 bg-card/30 px-3 py-2 text-[11.5px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-ink">{d.clusterKey}</span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]",
                      d.apply
                        ? "border-ok/40 bg-ok/10 text-ok"
                        : "border-dim/40 bg-card/30 text-dim",
                    )}
                  >
                    {d.apply ? "appliqué" : "refusé"} · {Math.round((d.confidence ?? 0) * 100)} % conf
                  </span>
                </div>
                <p className="mt-1 text-dim">{d.reason}</p>
                <p className="text-[10px] text-dim">
                  mode {d.mode} · {d.observations} observations · {d.adjustments.length} ajustement(s)
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Metric({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded border border-ink/15 bg-card/40 px-2.5 py-2">
      <p className="text-[9px] uppercase tracking-[0.14em] text-dim">{label}</p>
      <p className={cn("mt-0.5 truncate font-mono text-[12px] font-semibold", accent ? "text-ok" : "text-ink")}>{value}</p>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-[10px] uppercase tracking-[0.18em] text-dim">
      <span>{label}</span>
      {children}
    </label>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={cn(
        "inline-flex items-center justify-between gap-2 rounded-md border px-3 py-1.5 text-[11px] transition-colors",
        checked
          ? "border-ok/40 bg-ok/10 text-ok"
          : "border-ink/30 bg-card/30 text-dim",
      )}
    >
      <span>{label}</span>
      <span
        className={cn(
          "h-2.5 w-2.5 rounded-full",
          checked ? "bg-ok" : "bg-dim",
        )}
      />
    </button>
  );
}
