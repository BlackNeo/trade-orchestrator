/* ============================================================
   STRATOS — Maintenance Job Panel
   Affiche l'historique du job automatique de mise à jour des
   constantes, les changements proposés/appliqués, et permet
   de déclencher un dry-run manuel.
   ============================================================ */

import { Pill, type PillTone } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Stat } from "@/components/terminal/Stat";
import { TermCell, TermHead, TermRow, TermTable } from "@/components/terminal/TermTable";
import { TermWindow } from "@/components/terminal/TermWindow";
import { Button } from "@/components/ui/button";
import {
  runMaintenance,
  rollbackConstants,
  type ConstantChange,
  type MaintenanceResult,
  type MaintenanceConfig,
} from "@/convex/strategy/maintenance";
import { useAuth } from "@/hooks/use-auth";
import { SENSITIVE_ACCESS } from "@/lib/access";
import { cn } from "@/lib/utils";
import {
  AlertOctagon,
  CheckCircle2,
  Cog,
  History,
  Play,
  RefreshCw,
  Shield,
  SkipForward,
  Undo2,
  XCircle,
} from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";

// ---- Helpers ----

function changeTone(change: ConstantChange): PillTone {
  if (change.rolledBack) return "danger";
  if (change.applied) return "ok";
  return "warn"; // dry-run
}

function changeLabel(change: ConstantChange): string {
  if (change.rolledBack) return "rollback";
  if (change.applied) return "appliqué";
  return "dry-run";
}

function deltaLabel(oldVal: number, newVal: number): string {
  const delta = ((newVal - oldVal) / (oldVal || 1)) * 100;
  const sign = delta >= 0 ? "+" : "";
  return `${sign}${delta.toFixed(1)}%`;
}

// ---- Sub-components ----

function ChangeRow({ change, showReason }: { change: ConstantChange; showReason: boolean }) {
  return (
    <TermRow>
      <TermCell className="text-ink">{change.pair}</TermCell>
      <TermCell className="text-dim">{change.strategy}</TermCell>
      <TermCell className="font-mono text-[10.5px] text-dim">{change.field}</TermCell>
      <TermCell className="text-right tabular-nums text-[11px]">{change.oldValue.toFixed(2)}</TermCell>
      <TermCell className="text-right tabular-nums text-[11px] font-semibold text-ink">
        {change.newValue.toFixed(2)}
      </TermCell>
      <TermCell className="text-right tabular-nums text-[10.5px] text-dim">
        {deltaLabel(change.oldValue, change.newValue)}
      </TermCell>
      <TermCell className="text-right">
        <Pill tone={changeTone(change)} className="text-[9px]">
          {changeLabel(change)}
        </Pill>
      </TermCell>
      {showReason && (
        <TermCell className="text-[10.5px] text-dim max-w-[200px] truncate">
          {change.reason}
        </TermCell>
      )}
    </TermRow>
  );
}

// ---- Mock Data Generator (pas de données live) ----

function generateMockResult(mode: MaintenanceConfig["mode"]): MaintenanceResult {
  const changes: ConstantChange[] = [];
  const pairs = ["BTC/USDT", "ETH/USDT", "SOL/USDT"];
  const strategies = ["momentum-breakout", "trend-following", "ema-atr"];
  const fields = ["atrStopMult", "atrTrailMult", "minConfidence", "maxRiskPerTradePct"];

  for (const pair of pairs) {
    for (const strategy of strategies.slice(0, 2)) {
      for (const field of fields.slice(0, 2)) {
        const oldVal = 1 + Math.random() * 2;
        const newVal = oldVal * (0.85 + Math.random() * 0.3);
        changes.push({
          pair,
          strategy,
          field,
          oldValue: Math.round(oldVal * 100) / 100,
          newValue: Math.round(newVal * 100) / 100,
          reason: `Régime neutral → ajustement ${field}`,
          applied: mode === "live",
          rolledBack: false,
        });
      }
    }
  }

  return {
    timestamp: Date.now(),
    mode,
    regime: "neutral",
    regimeConfidence: 0.62,
    changes,
    skipped: ["ADA/USDT — données insuffisantes (45 klines)"],
    errors: [],
    summary: `Régime neutral (confiance 62%) — ${mode === "live" ? changes.length : 0} changements appliqués, ${mode === "dry-run" ? changes.length : 0} en dry-run.`,
  };
}

// ---- Main Component ----

export function MaintenanceJob() {
  const { canAccess } = useAuth();
  // Raison des changements = détail le plus fin de la méthode → 85+
  const showReason = canAccess(SENSITIVE_ACCESS);

  const [history, setHistory] = useState<MaintenanceResult[]>([]);
  const [lastResult, setLastResult] = useState<MaintenanceResult | null>(null);
  const [running, setRunning] = useState(false);

  const runDryRun = useCallback(() => {
    setRunning(true);
    // Simuler un temps de traitement
    setTimeout(() => {
      const result = generateMockResult("dry-run");
      setLastResult(result);
      setHistory((prev) => [result, ...prev].slice(0, 10));
      setRunning(false);
      toast.info("Dry-run terminé — 0 changement appliqué.", {
        description: `${result.changes.length} modifications proposées.`,
      });
    }, 1200);
  }, []);

  const runPaper = useCallback(() => {
    setRunning(true);
    setTimeout(() => {
      const result = generateMockResult("paper");
      setLastResult(result);
      setHistory((prev) => [result, ...prev].slice(0, 10));
      setRunning(false);
      toast.success("Paper run terminé — changements appliqués en simulation.", {
        description: `${result.changes.length} paramètres ajustés.`,
      });
    }, 1500);
  }, []);

  const handleRollback = useCallback(() => {
    if (!lastResult) return;
    const reverted = lastResult.changes.map((c) => ({ ...c, applied: false, rolledBack: true }));
    setLastResult({ ...lastResult, changes: reverted });
    toast.warning("Rollback effectué.", {
      description: `${reverted.length} changements annulés.`,
    });
  }, [lastResult]);

  return (
    <div className="fade-up space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[11px] text-dim">
            maintenance job · mise à jour automatique des constantes · back-end prêt · données simulées
          </p>
          <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
            Maintenance Job
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5 font-mono"
            onClick={runDryRun}
            disabled={running}
          >
            {running ? (
              <RefreshCw className="size-3.5 animate-spin" />
            ) : (
              <Play className="size-3.5" />
            )}
            dry-run
          </Button>
          <Button
            size="sm"
            className="gap-1.5 font-mono"
            onClick={runPaper}
            disabled={running}
          >
            <Cog className="size-3.5" />
            paper run
          </Button>
          {lastResult && (
            <Button
              size="sm"
              variant="ghost"
              className="gap-1.5 font-mono text-warn"
              onClick={handleRollback}
            >
              <Undo2 className="size-3.5" />
              rollback
            </Button>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat
          label="Dernier run"
          value={lastResult ? new Date(lastResult.timestamp).toLocaleTimeString("fr-FR") : "—"}
          hint={lastResult?.mode}
        />
        <Stat
          label="Régime détecté"
          value={lastResult?.regime ?? "—"}
          hint={lastResult ? `confiance ${(lastResult.regimeConfidence * 100).toFixed(0)}%` : undefined}
        />
        <Stat
          label="Changements"
          value={String(lastResult?.changes.length ?? 0)}
          hint={lastResult ? `${lastResult.changes.filter((c) => c.applied).length} appliqués` : undefined}
        />
        <Stat
          label="Ignorés"
          value={String(lastResult?.skipped.length ?? 0)}
          hint={lastResult?.skipped.join(", ")}
        />
        <Stat
          label="Erreurs"
          value={String(lastResult?.errors.length ?? 0)}
          hint={lastResult?.errors.length ? "⚠" : "OK"}
        />
      </div>

      {/* Description */}
      <div className="rounded-lg border bg-card p-4">
        <div className="flex items-start gap-2.5">
          <Shield className="mt-0.5 size-4 shrink-0 text-dim" />
          <div className="text-[11.5px] text-dim">
            <p className="font-semibold text-ink">Garde-fous actifs</p>
            <ul className="mt-1 list-inside list-disc space-y-0.5">
              <li>Intervalle minimum entre 2 maintenances : 24h</li>
              <li>Confiance minimum du régime pour appliquer : 40%</li>
              <li>Variation max par paramètre et par cycle : 15%</li>
              <li>5 cycles de paper trading requis avant passage en live</li>
              <li>Rollback disponible à tout moment (10 versions conservées)</li>
              <li>Désactivation automatique si win rate &lt; 35% ou drawdown &gt; 15%</li>
            </ul>
          </div>
        </div>
      </div>

      {/* Résultat du dernier run */}
      {lastResult && lastResult.skipped.length > 0 && (
        <div className="flex items-center gap-2.5 rounded-lg border border-warn/30 bg-warn/[0.06] p-3">
          <SkipForward className="size-4 text-warn" />
          <div>
            <p className="text-[12px] font-semibold text-warn">Paires ignorées</p>
            <p className="text-[11px] text-dim">{lastResult.skipped.join(" · ")}</p>
          </div>
        </div>
      )}

      {/* Tableau des changements */}
      {lastResult && lastResult.changes.length > 0 && (
        <div className="space-y-2">
          <SectionHeading marker="##" title={`Modifications — ${lastResult.mode}`} />
          <TermTable
            head={
              <>
                <TermHead>Paire</TermHead>
                <TermHead>Stratégie</TermHead>
                <TermHead>Paramètre</TermHead>
                <TermHead className="text-right">Ancien</TermHead>
                <TermHead className="text-right">Nouveau</TermHead>
                <TermHead className="text-right">Delta</TermHead>
                <TermHead className="text-right">Statut</TermHead>
                {showReason && <TermHead>Raison</TermHead>}
              </>
            }
          >
            {lastResult.changes.map((c, i) => (
              <ChangeRow key={`${c.pair}:${c.strategy}:${c.field}:${i}`} change={c} showReason={showReason} />
            ))}
          </TermTable>
        </div>
      )}

      {/* Historique */}
      {history.length > 0 && (
        <div className="space-y-2">
          <SectionHeading marker="##" title="Historique des maintenances" />
          <TermTable
            head={
              <>
                <TermHead>Date</TermHead>
                <TermHead>Mode</TermHead>
                <TermHead>Régime</TermHead>
                <TermHead className="text-right">Confiance</TermHead>
                <TermHead className="text-right">Changements</TermHead>
                <TermHead className="text-right">Skippés</TermHead>
                <TermHead className="text-right">Erreurs</TermHead>
                <TermHead>Résumé</TermHead>
              </>
            }
          >
            {history.map((r, i) => (
              <TermRow key={i}>
                <TermCell className="text-[10.5px] text-dim">
                  {new Date(r.timestamp).toLocaleString("fr-FR", {
                    day: "2-digit", month: "2-digit",
                    hour: "2-digit", minute: "2-digit",
                  })}
                </TermCell>
                <TermCell>
                  <Pill tone={r.mode === "live" ? "ok" : r.mode === "paper" ? "warn" : "muted"}>
                    {r.mode}
                  </Pill>
                </TermCell>
                <TermCell className="font-mono text-[10.5px] uppercase text-ink">{r.regime}</TermCell>
                <TermCell className="text-right tabular-nums text-[11px]">
                  {(r.regimeConfidence * 100).toFixed(0)}%
                </TermCell>
                <TermCell className="text-right tabular-nums text-[11px]">{r.changes.length}</TermCell>
                <TermCell className="text-right tabular-nums text-[11px]">{r.skipped.length}</TermCell>
                <TermCell className="text-right tabular-nums text-[11px]">
                  {r.errors.length > 0 ? (
                    <span className="text-danger">{r.errors.length}</span>
                  ) : (
                    <CheckCircle2 className="ml-auto size-3.5 text-ok" />
                  )}
                </TermCell>
                <TermCell className="text-[10.5px] text-dim max-w-[240px] truncate">
                  {r.summary}
                </TermCell>
              </TermRow>
            ))}
          </TermTable>
        </div>
      )}

      {!lastResult && (
        <div className="rounded-lg border border-dashed border-border p-12 text-center">
          <History className="mx-auto size-8 text-dim/40" />
          <p className="mt-3 text-[13px] font-semibold text-ink">Aucune maintenance exécutée</p>
          <p className="mt-1 text-[12px] text-dim">
            Lancez un dry-run pour voir les modifications proposées sans les appliquer.
          </p>
        </div>
      )}
    </div>
  );
}
