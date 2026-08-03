/* ============================================================
   STRATOS — Constants Engine Panel
   Affiche les constantes résolues pour chaque couple
   stratégie + paire, avec la hiérarchie et les sources.
   ============================================================ */

import { Pill } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { TermCell, TermHead, TermRow, TermTable } from "@/components/terminal/TermTable";
import { TermWindow } from "@/components/terminal/TermWindow";
import { Button } from "@/components/ui/button";
import {
  resolveConstants,
  toStrategyFamily,
  type PairConstants,
  type ResolvedConstants,
} from "@/convex/strategy/constants";
import { detectRegimeSimple } from "@/convex/strategy/regime";
import { useAuth } from "@/hooks/use-auth";
import { GOD_ACCESS } from "@/lib/access";
import { MVP_PAIRS, HORIZON_LABEL, type Provider, type TradeHorizon } from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import {
  ArrowUpDown,
  Cog,
  Eye,
  EyeOff,
  Info,
  Layers,
  SlidersHorizontal,
} from "lucide-react";
import { useMemo, useState } from "react";

// ---- Types ----

type SortField = keyof PairConstants;
type SortDir = "asc" | "desc";

const PAIR_CONSTANT_LABELS: Record<keyof PairConstants, string> = {
  emaFast: "EMA rapide",
  emaSlow: "EMA lente",
  atrPeriod: "Période ATR",
  atrStopMult: "Multi. SL",
  atrTrailMult: "Multi. Trail",
  breakoutLookback: "Lookback BO",
  momentumThreshold: "Seuil Mom.",
  cooldownBars: "Cooldown",
  minVolumeMult: "Vol. min",
  minConfidence: "Conf. min",
  maxRiskPerTradePct: "Risque/trade %",
  maxDailyLossPct: "Perte journalière max %",
  maxSimultaneousExposurePct: "Expo. max %",
};

const SOURCE_BADGE: Record<string, string> = {
  global: "border-dim/30 bg-muted text-dim",
  "quote:USDC": "border-blue-500/30 bg-blue-500/5 text-blue-400",
  "horizon:court": "border-ok/30 bg-ok/5 text-ok",
  "horizon:moyen": "border-warn/30 bg-warn/5 text-warn",
  "horizon:long": "border-amber-400/30 bg-amber-400/5 text-amber-400",
  "strategy:momentum-breakout": "border-purple-500/30 bg-purple-500/5 text-purple-400",
  "strategy:trend-following": "border-cyan-500/30 bg-cyan-500/5 text-cyan-400",
  "strategy:ema-atr": "border-emerald-500/30 bg-emerald-500/5 text-emerald-400",
  manual: "border-warn bg-warn/10 text-warn",
  "regime:bull": "border-ok bg-ok/10 text-ok",
  "regime:bear": "border-danger bg-danger/10 text-danger",
  "regime:neutral": "border-dim bg-muted text-dim",
};

function sourceBadgeClass(source: string): string {
  return SOURCE_BADGE[source] ?? "border-dim/30 bg-muted text-dim";
}

function sourceLabel(source: string): string {
  if (source.startsWith("quote:")) return source.replace("quote:", "");
  if (source.startsWith("horizon:")) return HORIZON_LABEL[source.replace("horizon:", "") as TradeHorizon] ?? source;
  if (source.startsWith("strategy:")) return source.replace("strategy:", "");
  if (source.startsWith("regime:")) return source.replace("regime:", "");
  return source;
}

// ---- Component ----

export function ConstantsEngine() {
  const { canAccess } = useAuth();
  // Sources de résolution = internes les plus profonds de la méthode → god (100)
  const revealSources = canAccess(GOD_ACCESS);

  const [selectedPair, setSelectedPair] = useState<string | null>(null);
  const [selectedStrategy, setSelectedStrategy] = useState<string | null>(null);
  const [showSources, setShowSources] = useState(true);
  const [sortField, setSortField] = useState<SortField | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  // Résoudre toutes les constantes
  const allResolved = useMemo(() => {
    const results: ResolvedConstants[] = [];
    for (const pair of MVP_PAIRS) {
      for (const strategyType of pair.strategies) {
        const family = toStrategyFamily(strategyType);
        // Régime par défaut = neutral (pas de données live)
        const regime: "bull" | "bear" | "neutral" = "neutral";
        const resolved = resolveConstants(
          pair.symbol,
          family,
          pair.horizon,
          "binance",
          regime,
        );
        results.push(resolved);
      }
    }
    return results;
  }, []);

  // Filtres
  const filtered = useMemo(() => {
    let list = allResolved;
    if (selectedPair) list = list.filter((r) => r.key.pair === selectedPair);
    if (selectedStrategy) list = list.filter((r) => r.key.strategy === selectedStrategy);
    return list;
  }, [allResolved, selectedPair, selectedStrategy]);

  const pairs = [...new Set(allResolved.map((r) => r.key.pair))];
  const strategies = [...new Set(allResolved.map((r) => r.key.strategy))];

  // Tri
  const sorted = useMemo(() => {
    if (!sortField) return filtered;
    return [...filtered].sort((a, b) => {
      const va = a[sortField];
      const vb = b[sortField];
      return sortDir === "asc" ? va - vb : vb - va;
    });
  }, [filtered, sortField, sortDir]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("asc");
    }
  };

  // Champs à afficher dans le tableau
  const displayFields: (keyof PairConstants)[] = [
    "emaFast", "emaSlow", "atrStopMult", "cooldownBars",
    "minConfidence", "maxRiskPerTradePct", "maxDailyLossPct", "maxSimultaneousExposurePct",
  ];

  return (
    <div className="fade-up space-y-6">
      <div>
        <p className="text-[11px] text-dim">
          constants engine · résolution hiérarchique · back-end prêt
        </p>
        <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
          Constants Engine
        </h1>
      </div>

      {/* Description */}
      <div className="rounded-lg border bg-card p-4">
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 size-4 shrink-0 text-dim" />
          <div className="text-[11.5px] text-dim">
            <p className="font-semibold text-ink">Hiérarchie de résolution</p>
            <p className="mt-1">
              globals → provider → devise quote → horizon → stratégie → régime → manuel.
              Chaque niveau surcharge le précédent. Les valeurs sont bornées (clamp).
            </p>
          </div>
        </div>
      </div>

      {/* Filtres */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5 rounded-md border bg-card px-2.5 py-1.5">
          <Layers className="size-3.5 text-dim" />
          <select
            value={selectedPair ?? ""}
            onChange={(e) => setSelectedPair(e.target.value || null)}
            className="bg-transparent text-[11.5px] font-mono text-ink outline-none"
          >
            <option value="">Toutes les paires</option>
            {pairs.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5 rounded-md border bg-card px-2.5 py-1.5">
          <Cog className="size-3.5 text-dim" />
          <select
            value={selectedStrategy ?? ""}
            onChange={(e) => setSelectedStrategy(e.target.value || null)}
            className="bg-transparent text-[11.5px] font-mono text-ink outline-none"
          >
            <option value="">Toutes les stratégies</option>
            {strategies.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>

        {revealSources && (
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5 text-[11px]"
            onClick={() => setShowSources((s) => !s)}
          >
            {showSources ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
            {showSources ? "Masquer sources" : "Afficher sources"}
          </Button>
        )}

        <div className="ml-auto text-[10.5px] text-dim">
          {filtered.length} couple{filtered.length > 1 ? "s" : ""}
        </div>
      </div>

      {/* Tableau des constantes */}
      <TermTable
        head={
          <>
            <TermHead>Paire</TermHead>
            <TermHead>Stratégie</TermHead>
            <TermHead>Horizon</TermHead>
            <TermHead>Régime</TermHead>
            {displayFields.map((f) => (
              <TermHead key={f} className="text-right">
                <button
                  type="button"
                  onClick={() => toggleSort(f)}
                  className="inline-flex items-center gap-0.5 hover:text-ink"
                >
                  {PAIR_CONSTANT_LABELS[f]}
                  {sortField === f && (
                    <ArrowUpDown className={cn("size-2.5", sortDir === "desc" && "rotate-180")} />
                  )}
                </button>
              </TermHead>
            ))}
            {revealSources && showSources && <TermHead className="text-right">Sources</TermHead>}
          </>
        }
      >
        {sorted.map((resolved) => (
          <TermRow key={`${resolved.key.pair}:${resolved.key.strategy}`}>
            <TermCell className="font-semibold text-ink">{resolved.key.pair}</TermCell>
            <TermCell>
              <Pill tone="muted" className="text-[9px]">{resolved.key.strategy}</Pill>
            </TermCell>
            <TermCell className="text-dim text-[10.5px]">
              {HORIZON_LABEL[resolved.key.horizon] ?? resolved.key.horizon}
            </TermCell>
            <TermCell>
              <span className={cn(
                "font-mono text-[10px] uppercase",
                resolved.regime === "bull" ? "text-ok" : resolved.regime === "bear" ? "text-danger" : "text-dim",
              )}>
                {resolved.regime}
              </span>
            </TermCell>
            {displayFields.map((f) => (
              <TermCell key={f} className="text-right tabular-nums text-[11px]">
                <span className={cn(
                  "font-mono",
                  revealSources && resolved.sources[f] === "manual" ? "text-warn font-semibold" : "text-ink",
                )}>
                  {resolved[f]}
                </span>
              </TermCell>
            ))}
            {revealSources && showSources && (
              <TermCell className="text-right">
                <div className="flex flex-wrap justify-end gap-0.5">
                  {[...new Set(Object.values(resolved.sources).filter(Boolean))].slice(0, 3).map((src) => (
                    <span
                      key={src}
                      className={cn(
                        "rounded border px-1 py-px text-[8.5px] font-mono",
                        sourceBadgeClass(src!),
                      )}
                    >
                      {sourceLabel(src!)}
                    </span>
                  ))}
                </div>
              </TermCell>
            )}
          </TermRow>
        ))}
        {sorted.length === 0 && (
          <TermRow className="hover:bg-transparent">
            <TermCell colSpan={displayFields.length + 5 + (revealSources && showSources ? 1 : 0)} className="py-8 text-center text-dim">
              Aucun couple paire-stratégie ne correspond aux filtres.
            </TermCell>
          </TermRow>
        )}
      </TermTable>

      <p className="text-[11px] text-dim">
        Le Constants Engine résout les constantes de trading automatiquement selon la hiérarchie
        ci-dessus. Les valeurs sont bornées : chaque paramètre a un min/max strict. Les colonnes
        triables permettent de comparer rapidement les configurations entre paires et stratégies.
        Toute modification manuelle est signalée en jaune.
      </p>
    </div>
  );
}
