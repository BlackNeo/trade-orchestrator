/* ============================================================
   STRATOS — Regime Detector Panel
   Affiche la détection de régime de marché (Bull/Bear/Neutre)
   avec les signaux, confiance, stabilité et recommandations.
   ============================================================ */

import { Pill, type PillTone } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Stat } from "@/components/terminal/Stat";
import { TermWindow } from "@/components/terminal/TermWindow";
import { Button } from "@/components/ui/button";
import {
  detectRegime,
  type MacroRegime,
  type RegimeSignal,
} from "@/convex/strategy/regime";
import { MVP_PAIRS } from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BarChart3,
  Info,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useCallback, useMemo, useState } from "react";

// ---- Types ----

interface RegimeView {
  pair: string;
  regime: MacroRegime;
  confidence: number;
  score: number;
  stability: number;
  atrPct: number;
  adx: number;
  transitionWarning: boolean;
  recommendation: string;
  signals: RegimeSignal[];
}

const PAIRS_TO_SCAN = ["BTC/USDT", "ETH/USDT", "SOL/USDT"];

// ---- Helpers ----

function regimeTone(r: MacroRegime): PillTone {
  if (r === "bull") return "ok";
  if (r === "bear") return "danger";
  return "muted";
}

function regimeLabel(r: MacroRegime): string {
  if (r === "bull") return "BULL ↗";
  if (r === "bear") return "BEAR ↘";
  if (r === "transition") return "TRANSITION";
  return "NEUTRE";
}

function directionIcon(d: "bullish" | "bearish" | "neutral") {
  if (d === "bullish") return <ArrowUp className="size-3 text-ok" />;
  if (d === "bearish") return <ArrowDown className="size-3 text-danger" />;
  return <ArrowRight className="size-3 text-dim" />;
}

// Génération de données simulées représentatives (pas de données live)
function generateMockSignals(pair: string): RegimeSignal[] {
  // Simulation déterministe
  const seed = pair.length * 42 + pair.charCodeAt(0);
  const rng = (min: number, max: number) => min + (seed % 100) / 100 * (max - min);

  return [
    { name: "EMA(20) slope", value: rng(-1.5, 2.5), direction: "bullish", weight: 0.25 },
    { name: "EMA(10) vs EMA(30)", value: rng(-1, 2), direction: "bullish", weight: 0.25 },
    { name: "Momentum (prix vs EMA10)", value: rng(-0.5, 1.5), direction: "neutral", weight: 0.15 },
    { name: "ADX(14)", value: rng(15, 35), direction: rng(0, 100) > 50 ? "bullish" : "neutral", weight: 0.15 },
    { name: "Volume ratio (vs SMA20)", value: rng(0.6, 1.8), direction: "neutral", weight: 0.10 },
    { name: "Position dans range 30", value: rng(0.2, 0.9), direction: "bullish", weight: 0.10 },
  ];
}

// ---- Sub-components ----

function SignalBar({ signal }: { signal: RegimeSignal }) {
  const pct = Math.min(100, Math.abs(signal.value) * 50); // Normaliser
  return (
    <div className="flex items-center gap-2 px-3 py-1.5">
      {directionIcon(signal.direction)}
      <span className="min-w-[120px] text-[11px] text-dim">{signal.name}</span>
      <div className="flex-1">
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className={cn(
              "h-full rounded-full transition-all",
              signal.direction === "bullish" ? "bg-ok" :
              signal.direction === "bearish" ? "bg-danger" : "bg-dim/50",
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
      <span className="w-12 text-right tabular-nums text-[10.5px] text-dim">
        {signal.value.toFixed(2)}
      </span>
      <span className="w-10 text-right text-[9px] text-dim/60">
        ×{signal.weight.toFixed(1)}
      </span>
    </div>
  );
}

function RegimeCard({ view }: { view: RegimeView }) {
  return (
    <TermWindow
      title={`regime://${view.pair.replace("/", "-").toLowerCase()}`}
      accent={view.regime === "bull" ? "green" : view.regime === "bear" ? "amber" : undefined}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Pill tone={regimeTone(view.regime)} pulse={view.regime !== "neutral"}>
            {regimeLabel(view.regime)}
          </Pill>
          {view.transitionWarning && (
            <AlertTriangle className="size-4 text-warn animate-pulse" />
          )}
        </div>
        <div className="flex items-center gap-3 text-[11px]">
          <span className="text-dim">
            Confiance : <span className="font-semibold text-ink">{(view.confidence * 100).toFixed(0)}%</span>
          </span>
          <span className="text-dim">
            Score : <span className={cn("font-semibold", view.score > 0 ? "text-ok" : view.score < 0 ? "text-danger" : "text-dim")}>
              {view.score.toFixed(2)}
            </span>
          </span>
        </div>
      </div>

      {/* Métriques */}
      <div className="grid grid-cols-3 gap-px border-b bg-border/60">
        {[
          ["ADX(14)", view.adx.toFixed(1), view.adx > 25 ? "text-ok" : "text-dim"],
          ["ATR %", `${view.atrPct.toFixed(2)}%`, "text-ink"],
          ["Stabilité", `${(view.stability * 100).toFixed(0)}%`, view.stability > 0.6 ? "text-ok" : "text-warn"],
        ].map(([label, value, cls]) => (
          <div key={label} className="bg-card px-3 py-2 text-center">
            <span className="text-[9.5px] uppercase tracking-wider text-dim">{label}</span>
            <p className={cn("mt-0.5 text-[13px] font-bold tabular-nums", cls)}>{value}</p>
          </div>
        ))}
      </div>

      {/* Signaux */}
      <div className="divide-y divide-border/40">
        <p className="px-3.5 py-2 text-[10px] font-semibold uppercase tracking-wider text-dim">
          Signaux de détection
        </p>
        {view.signals.map((s) => (
          <SignalBar key={s.name} signal={s} />
        ))}
      </div>

      {/* Recommandation */}
      <div className="border-t bg-muted/30 px-3.5 py-2.5">
        <div className="flex items-start gap-1.5">
          <Info className="mt-0.5 size-3 shrink-0 text-dim" />
          <p className="text-[10.5px] leading-relaxed text-dim">{view.recommendation}</p>
        </div>
      </div>
    </TermWindow>
  );
}

// ---- Main Component ----

export function RegimeDetector() {
  const [views, setViews] = useState<RegimeView[]>(() => {
    // Génération initiale de données simulées
    return MVP_PAIRS.filter((p) => PAIRS_TO_SCAN.includes(p.symbol)).map((pair) => {
      const signals = generateMockSignals(pair.symbol);
      const score = signals.reduce((a, s) => {
        return a + (s.direction === "bullish" ? s.weight : s.direction === "bearish" ? -s.weight : 0);
      }, 0);
      const totalW = signals.reduce((a, s) => a + s.weight, 0);
      const normScore = totalW > 0 ? score / totalW : 0;

      let regime: MacroRegime;
      if (normScore > 0.3) regime = "bull";
      else if (normScore < -0.3) regime = "bear";
      else regime = "neutral";

      const agreement = signals.filter((s) => {
        const expected = normScore > 0.25 ? "bullish" : normScore < -0.25 ? "bearish" : "neutral";
        return s.direction === expected;
      }).reduce((a, s) => a + s.weight, 0);

      const atrPct = 1 + Math.random() * 3;
      const adx = 15 + Math.random() * 25;

      return {
        pair: pair.symbol,
        regime,
        confidence: Math.min(1, agreement * 1.3),
        score: normScore,
        stability: 0.3 + Math.random() * 0.5,
        atrPct,
        adx,
        transitionWarning: Math.random() < 0.15,
        recommendation: regime === "bull"
          ? `Marché haussier — privilégier LONG, stops serrés (1.5×ATR), exposition jusqu'à 30%.`
          : regime === "bear"
            ? `Marché baissier — SHORT uniquement, stops larges (2.5×ATR), exposition max 15%.`
            : `Marché neutre — réduire l'exposition, n'entrer que sur signaux forte confiance.`,
        signals,
      };
    });
  });

  const refresh = useCallback(() => {
    setViews((prev) =>
      prev.map((v) => {
        const signals = generateMockSignals(v.pair);
        const score = signals.reduce((a, s) => {
          return a + (s.direction === "bullish" ? s.weight : s.direction === "bearish" ? -s.weight : 0);
        }, 0);
        const totalW = signals.reduce((a, s) => a + s.weight, 0);
        const normScore = totalW > 0 ? score / totalW : 0;

        let regime: MacroRegime;
        if (normScore > 0.3) regime = "bull";
        else if (normScore < -0.3) regime = "bear";
        else regime = "neutral";

        return { ...v, regime, score: normScore, signals, confidence: 0.45 + Math.random() * 0.4 };
      }),
    );
  }, []);

  // Résumé global
  const summary = useMemo(() => {
    const bulls = views.filter((v) => v.regime === "bull").length;
    const bears = views.filter((v) => v.regime === "bear").length;
    const neutrals = views.filter((v) => v.regime === "neutral").length;
    return { bulls, bears, neutrals };
  }, [views]);

  return (
    <div className="fade-up space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[11px] text-dim">
            regime detector · signaux composites · back-end prêt · données simulées
          </p>
          <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
            Regime Detector
          </h1>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5 font-mono"
          onClick={refresh}
        >
          <RefreshCw className="size-3.5" />
          rafraîchir
        </Button>
      </div>

      {/* Résumé global */}
      <div className="grid grid-cols-3 gap-3">
        <div className="flex items-center gap-3 rounded-lg border border-ok/20 bg-ok/5 p-3.5">
          <TrendingUp className="size-5 text-ok" />
          <div>
            <p className="text-[10px] uppercase tracking-wider text-dim">Bull</p>
            <p className="text-lg font-bold tabular-nums text-ok">{summary.bulls}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-lg border border-danger/20 bg-danger/5 p-3.5">
          <TrendingDown className="size-5 text-danger" />
          <div>
            <p className="text-[10px] uppercase tracking-wider text-dim">Bear</p>
            <p className="text-lg font-bold tabular-nums text-danger">{summary.bears}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-lg border border-dim/20 bg-muted p-3.5">
          <BarChart3 className="size-5 text-dim" />
          <div>
            <p className="text-[10px] uppercase tracking-wider text-dim">Neutre</p>
            <p className="text-lg font-bold tabular-nums text-ink">{summary.neutrals}</p>
          </div>
        </div>
      </div>

      {/* Description */}
      <div className="rounded-lg border bg-card p-4">
        <div className="flex items-start gap-2.5">
          <Activity className="mt-0.5 size-4 shrink-0 text-dim" />
          <div className="text-[11.5px] text-dim">
            <p className="font-semibold text-ink">6 signaux composites</p>
            <p className="mt-1">
              EMA(20) slope · EMA(10) vs EMA(30) · Momentum · ADX(14) · Volume ratio · Position range 30.
              Chaque signal contribue au score pondéré. Les données sont simulées côté front-end ;
              le back-end Convex est prêt pour les données live.
            </p>
          </div>
        </div>
      </div>

      {/* Cards par paire */}
      <div className="grid gap-6 lg:grid-cols-3">
        {views.map((v) => (
          <RegimeCard key={v.pair} view={v} />
        ))}
      </div>

      <p className="text-[11px] text-dim">
        Le Regime Detector agit comme un filtre global pour le Constants Engine : les constantes
        de trading sont automatiquement ajustées selon le régime (plus agressif en bull, défensif
        en bear, équilibré en neutre). La stabilité &gt; 60% indique un régime bien établi.
      </p>
    </div>
  );
}
