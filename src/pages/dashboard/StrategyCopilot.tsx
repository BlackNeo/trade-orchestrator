/* ============================================================
   STRATOS — Strategy Copilot Panel
   IA rules-based : diagnostique, valide, recommande.
   L'utilisateur garde le contrôle — le copilote ne fait que
   suggérer avec un niveau de confiance.
   3 modes : strict · équilibré · agressif.
   ============================================================ */

import { Pill, type PillTone } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Stat } from "@/components/terminal/Stat";
import { TermWindow } from "@/components/terminal/TermWindow";
import { Button } from "@/components/ui/button";
import {
  analyzeStrategy,
  type CopilotFinding,
  type CopilotMode,
  type CopilotReport,
  type StrategyHealth,
} from "@/convex/strategy/copilot";
import { STRATEGY_TYPE_LABEL, MVP_PAIRS, HORIZON_LABEL, type StrategyType, type TradeHorizon } from "@/lib/trading-data";
import { SENSITIVE_ACCESS } from "@/lib/access";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import {
  AlertOctagon,
  AlertTriangle,
  BarChart3,
  Bot,
  CheckCircle2,
  Info,
  Lightbulb,
  RefreshCw,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Target,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { useCallback, useMemo, useState } from "react";

// ---- Types ----

const MODES: { id: CopilotMode; label: string; desc: string }[] = [
  { id: "strict", label: "Strict", desc: "Ajustements conservateurs uniquement" },
  { id: "balanced", label: "Équilibré", desc: "Compromis prudence / réactivité" },
  { id: "aggressive", label: "Agressif", desc: "Réglages dynamiques, bornés par le risk" },
];

const HEALTH_CONFIG: Record<StrategyHealth, { color: string; icon: typeof CheckCircle2; label: string }> = {
  valid: { color: "text-ok border-ok/20 bg-ok/5", icon: CheckCircle2, label: "Valide" },
  watch: { color: "text-warn border-warn/20 bg-warn/5", icon: AlertTriangle, label: "À surveiller" },
  correct: { color: "text-amber-400 border-amber-400/20 bg-amber-400/5", icon: Shield, label: "Corrections" },
  disable: { color: "text-danger border-danger/20 bg-danger/5", icon: XCircle, label: "Désactiver" },
};

const SEVERITY_ICON: Record<string, typeof AlertOctagon> = {
  critical: AlertOctagon,
  warning: AlertTriangle,
  info: Info,
};

const SEVERITY_COLOR: Record<string, string> = {
  critical: "text-danger border-danger/20 bg-danger/5",
  warning: "text-warn border-warn/20 bg-warn/5",
  info: "text-dim border-dim/20 bg-muted",
};

const CATEGORY_LABEL: Record<string, string> = {
  params: "Paramètres",
  risk: "Risque",
  regime: "Régime",
  performance: "Performance",
  coherence: "Cohérence",
};

const ACTION_LABEL: Record<string, string> = {
  keep: "Conserver",
  adjust: "Ajuster",
  test: "Tester",
  disable: "Désactiver",
  monitor: "Surveiller",
};

const ACTION_ICON: Record<string, typeof CheckCircle2> = {
  keep: CheckCircle2,
  adjust: SlidersHorizontal,
  test: Target,
  disable: XCircle,
  monitor: AlertTriangle,
};

// ---- Mock Analysis Generator ----

function generateMockReport(strategyName: string, type: StrategyType, pair: string, mode: CopilotMode): CopilotReport {
  const findings: CopilotFinding[] = [];
  let fid = 0;

  // Quelques findings simulés
  if (type === "trend-following") {
    findings.push({
      id: `cp-${++fid}`,
      severity: "warning",
      category: "params",
      title: "ema_fast : 7 → 50",
      detail: "EMA rapide très courte pour du trend following — faux signaux probables.",
      paramKey: "ema_fast",
      currentValue: "7",
      recommendedValue: "50",
      rationale: "En trend following, l'EMA rapide doit être suffisamment lente (≥ 20) pour filtrer le bruit.",
      confidence: 0.78,
      action: "adjust",
    });
  }

  findings.push({
    id: `cp-${++fid}`,
    severity: "info",
    category: "coherence",
    title: "Pair hors périmètre MVP",
    detail: "Cette paire ne fait pas partie du périmètre MVP. Liquidité non garantie.",
    paramKey: "pair",
    currentValue: pair,
    recommendedValue: "périmètre MVP",
    rationale: "Les paires MVP sont validées pour la liquidité et la disponibilité des données.",
    confidence: 0.6,
    action: "monitor",
  });

  findings.push({
    id: `cp-${++fid}`,
    severity: mode === "strict" ? "critical" : "warning",
    category: "risk",
    title: "risk_per_trade_pct : 1.5 → 0.5",
    detail: "Risque par trade trop agressif pour le mode sélectionné.",
    paramKey: "risk_per_trade_pct",
    currentValue: "1.5",
    recommendedValue: mode === "strict" ? "0.5" : mode === "aggressive" ? "1.5" : "1.0",
    rationale: `Le mode ${mode} recommande un risque max de ${mode === "strict" ? "0.5" : mode === "aggressive" ? "2.0" : "1.0"}% par trade.`,
    confidence: 0.85,
    action: "adjust",
  });

  findings.push({
    id: `cp-${++fid}`,
    severity: "info",
    category: "regime",
    title: "Régime neutre — exposition à réduire",
    detail: "Marché neutre détecté : réduire l'exposition à 20% et n'entrer que sur forte confiance.",
    rationale: "En régime neutre, les faux signaux sont plus fréquents.",
    confidence: 0.55,
    action: "monitor",
  });

  const health: StrategyHealth = findings.some((f) => f.action === "disable")
    ? "disable"
    : findings.filter((f) => f.severity === "critical").length >= 2
      ? "correct"
      : findings.filter((f) => f.severity === "warning").length >= 2
        ? "watch"
        : "valid";

  const score = health === "valid" ? 88 : health === "watch" ? 65 : health === "correct" ? 42 : 18;

  return {
    strategyId: "demo-strategy",
    strategyName,
    timestamp: Date.now(),
    mode,
    health,
    score,
    findings,
    summary: `${health === "valid" ? "✅" : health === "watch" ? "⚠️" : health === "correct" ? "🔧" : "🛑"} ${strategyName} · ${STRATEGY_TYPE_LABEL[type] ?? type} · ${pair} · mode ${mode}`,
    actionItems: findings.filter((f) => f.action === "adjust" || f.action === "disable").map((f) => f.title),
    regime: "neutral",
  };
}

// ---- Sub-components ----

function FindingCard({ finding, revealSensitive }: { finding: CopilotFinding; revealSensitive: boolean }) {
  const SevIcon = SEVERITY_ICON[finding.severity] ?? Info;
  const ActIcon = ACTION_ICON[finding.action] ?? CheckCircle2;

  return (
    <div className={cn("rounded-lg border p-3.5", SEVERITY_COLOR[finding.severity] ?? "border-border bg-card")}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <SevIcon className={cn("mt-0.5 size-4 shrink-0", finding.severity === "critical" ? "text-danger" : finding.severity === "warning" ? "text-warn" : "text-dim")} />
          <div>
            <p className="text-[12px] font-semibold text-ink">{finding.title}</p>
            <p className="mt-0.5 text-[11px] text-dim">{finding.detail}</p>
            {revealSensitive ? (
              <p className="mt-1 text-[10.5px] italic text-dim/70">{finding.rationale}</p>
            ) : (
              <p className="mt-1 text-[10.5px] italic text-dim/40">logique copilot réservée aux accès avancés (85%+)</p>
            )}
            <div className="mt-2 flex items-center gap-2">
              <Pill tone="muted" className="text-[9px]">{CATEGORY_LABEL[finding.category] ?? finding.category}</Pill>
              <Pill tone={finding.confidence > 0.7 ? "ok" : "muted"} className="text-[9px]">
                confiance {(finding.confidence * 100).toFixed(0)}%
              </Pill>
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-center gap-1">
          <ActIcon className={cn("size-4", finding.action === "adjust" ? "text-warn" : finding.action === "disable" ? "text-danger" : "text-ok")} />
          <span className="text-[9px] uppercase text-dim">{ACTION_LABEL[finding.action] ?? finding.action}</span>
        </div>
      </div>
    </div>
  );
}

// ---- Main Component ----

export function StrategyCopilot() {
  const { canAccess } = useAuth();
  const revealSensitive = canAccess(SENSITIVE_ACCESS);
  const [mode, setMode] = useState<CopilotMode>("balanced");
  const [selectedPair, setSelectedPair] = useState<string>(MVP_PAIRS[0]?.symbol ?? "BTC/USDT");
  const [selectedType, setSelectedType] = useState<StrategyType>("momentum");
  const [report, setReport] = useState<CopilotReport | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  const analyze = useCallback(() => {
    setAnalyzing(true);
    setTimeout(() => {
      const r = generateMockReport(
        `Stratégie ${STRATEGY_TYPE_LABEL[selectedType] ?? selectedType}`,
        selectedType,
        selectedPair,
        mode,
      );
      setReport(r);
      setAnalyzing(false);
    }, 800);
  }, [selectedType, selectedPair, mode]);

  const health = report?.health ?? "valid";
  const cfg = HEALTH_CONFIG[health];
  const HealthIcon = cfg.icon;

  return (
    <div className="fade-up space-y-6">
      <div>
        <p className="text-[11px] text-dim">
          strategy copilot · IA rules-based · back-end prêt · données simulées · ne fait que suggérer
        </p>
        <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
          Strategy Copilot
        </h1>
      </div>

      {/* Mode selector */}
      <div className="rounded-lg border bg-card p-4">
        <div className="flex items-center gap-2 mb-3">
          <Bot className="size-4 text-ok" />
          <span className="text-[12px] font-semibold text-ink">Mode de filtrage</span>
        </div>
        <div className="flex gap-2">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => { setMode(m.id); setReport(null); }}
              className={cn(
                "flex-1 rounded-lg border px-3 py-2.5 text-left transition-colors",
                mode === m.id
                  ? "border-ok/40 bg-ok/[0.06]"
                  : "border-border bg-card hover:bg-accent/40",
              )}
            >
              <p className={cn("text-[12px] font-semibold", mode === m.id ? "text-ok" : "text-ink")}>
                {m.label}
              </p>
              <p className="text-[10.5px] text-dim">{m.desc}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Strategy selector */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-dim">Stratégie :</span>
          <select
            value={selectedType}
            onChange={(e) => { setSelectedType(e.target.value as StrategyType); setReport(null); }}
            className="rounded-md border bg-card px-2.5 py-1.5 text-[12px] font-mono text-ink outline-none"
          >
            {Object.entries(STRATEGY_TYPE_LABEL)
              .filter(([key]) => revealSensitive || key !== "swift-custom-enhanced")
              .map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-dim">Paire :</span>
          <select
            value={selectedPair}
            onChange={(e) => { setSelectedPair(e.target.value); setReport(null); }}
            className="rounded-md border bg-card px-2.5 py-1.5 text-[12px] font-mono text-ink outline-none"
          >
            {MVP_PAIRS.map((p) => (
              <option key={p.symbol} value={p.symbol}>{p.symbol} ({HORIZON_LABEL[p.horizon] ?? p.horizon})</option>
            ))}
          </select>
        </div>
        <Button
          size="sm"
          className="gap-1.5 font-mono"
          onClick={analyze}
          disabled={analyzing}
        >
          {analyzing ? (
            <RefreshCw className="size-3.5 animate-spin" />
          ) : (
            <Lightbulb className="size-3.5" />
          )}
          analyser
        </Button>
      </div>

      {/* Results */}
      {report ? (
        <div className="space-y-4">
          {/* Health card */}
          <div className={cn("flex items-center gap-4 rounded-lg border p-4", cfg.color)}>
            <HealthIcon className={cn("size-8", health === "valid" ? "text-ok" : health === "watch" ? "text-warn" : health === "disable" ? "text-danger" : "text-amber-400")} />
            <div className="flex-1">
              <p className={cn("text-[14px] font-bold", health === "valid" ? "text-ok" : health === "watch" ? "text-warn" : health === "disable" ? "text-danger" : "text-amber-400")}>
                {cfg.label}
              </p>
              <p className="text-[11px] text-dim">Score Copilot : {report.score}/100</p>
            </div>
            <div className="text-right">
              <p className="text-lg font-bold tabular-nums text-ink">{report.score}</p>
              <p className="text-[10px] text-dim">/100</p>
            </div>
          </div>

          {/* Summary */}
          <div className="rounded-lg border bg-card p-3.5">
            <div className="flex items-start gap-2">
              <Info className="mt-0.5 size-4 text-dim" />
              <div>
                <p className="text-[11.5px] whitespace-pre-line text-ink">{report.summary}</p>
                {report.actionItems.length > 0 && (
                  <div className="mt-2 space-y-1">
                    <p className="text-[10.5px] font-semibold text-dim">Actions recommandées :</p>
                    {report.actionItems.map((a, i) => (
                      <div key={i} className="flex items-center gap-1.5 text-[10.5px] text-warn">
                        <Target className="size-3" />
                        {a}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Stats row */}
          <div className="grid grid-cols-4 gap-3">
            <Stat
              label="Critiques"
              value={String(report.findings.filter((f) => f.severity === "critical").length)}
              hint="action requise"
            />
            <Stat
              label="Warnings"
              value={String(report.findings.filter((f) => f.severity === "warning").length)}
            />
            <Stat
              label="Infos"
              value={String(report.findings.filter((f) => f.severity === "info").length)}
            />
            <Stat
              label="Confiance moy."
              value={report.findings.length > 0
                ? `${(report.findings.reduce((a, f) => a + f.confidence, 0) / report.findings.length * 100).toFixed(0)}%`
                : "—"}
            />
          </div>

          {/* Findings list */}
          <SectionHeading
            marker="##"
            title={`Diagnostic détaillé — ${report.findings.length} observation${report.findings.length > 1 ? "s" : ""}`}
          />
          <div className="grid gap-3">
            {report.findings.map((f) => (
              <FindingCard key={f.id} finding={f} revealSensitive={revealSensitive} />
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-border p-12 text-center">
          <Bot className="mx-auto size-8 text-dim/40" />
          <p className="mt-3 text-[13px] font-semibold text-ink">Prêt à analyser</p>
          <p className="mt-1 text-[12px] text-dim">
            Sélectionnez une stratégie et une paire, puis lancez l'analyse. Le copilote ne fera que suggérer — vous gardez le contrôle.
          </p>
        </div>
      )}

      {revealSensitive ? (
        <p className="text-[11px] text-dim">
          Le Strategy Copilot est un système rules-based gratuit. Il lit les paramètres,
          les compare aux constantes de référence, vérifie la cohérence paire × horizon ×
          stratégie, analyse le risque et la performance, puis émet des recommandations avec
          un niveau de confiance. Il ne modifie jamais rien automatiquement.
        </p>
      ) : (
        <p className="text-[11px] text-dim/60">
          La logique interne du copilote est réservée aux accès avancés (85%+).
          Le copilote ne fait que suggérer — il ne modifie jamais rien automatiquement.
        </p>
      )}
    </div>
  );
}
