/* ============================================================
   STRATOS — Adaptive Exit Engine (SL/TP)

   Gestion de sortie adaptative :
   1. SL initial → adapté au régime / volatilité / stratégie
   2. Trailing stop activé après seuil de profit
   3. Protection progressive des gains (profit lock)
   4. Break-even : SL remonte au prix d'entrée
   5. TP partiel (50%) + TP final dynamique
   6. Sortie sur invalidation du signal (momentum/direction change)
   7. Évitement des retours en arrière

   Tous les seuils sont basés sur l'ATR × multiplicateur,
   pondérés par le régime de marché (bull/bear/neutral).
   ============================================================ */

/* ─── Types ─── */

export type RegimeKind = "bull" | "bear" | "neutral";
export type StrategyFamily = "momentum" | "breakout" | "trend-following" | "ema-atr" | "swift-custom" | "swift-custom-enhanced";

export interface ExitParams {
  /** Prix d'entrée de la position. */
  entryPrice: number;
  /** Prix actuel du marché. */
  currentPrice: number;
  /** Direction de la position. */
  side: "LONG" | "SHORT";
  /** ATR actuel (valeur absolue, pas en %). */
  atr: number;
  /** Régime de marché détecté. */
  regime: RegimeKind;
  /** Famille de stratégie. */
  strategyFamily: StrategyFamily;
  /** Timeframe en minutes (5, 15, 60, 240, 1440). */
  timeframeMinutes: number;
  /** Profit actuel en %. */
  profitPct: number;
  /** Multiplicateur ATR pour le SL initial (override le défaut de la stratégie). */
  atrStopMult?: number;
  /** Multiplicateur ATR pour le TP initial. */
  atrTpMult?: number;
  /** Ratio R:R minimum acceptable (défaut: 1.5). */
  minRiskRewardRatio?: number;
}

export interface ExitState {
  /** Prix du stop loss actuel. */
  stopLoss: number;
  /** Prix du take profit actuel. */
  takeProfit: number;
  /** Prix du trailing stop (si actif). */
  trailingStop?: number;
  /** Niveau de break-even atteint. */
  breakEvenActivated: boolean;
  /** Pourcentage de profit protégé (lock). */
  profitLockPct: number;
  /** TP partiel déjà exécuté. */
  partialTpHit: boolean;
  /** Prix du TP partiel. */
  partialTpPrice?: number;
  /** Taille restante après TP partiel (0.5 = 50%). */
  remainingFraction: number;
  /** Le signal est-il encore valide (momentum/direction). */
  signalValid: boolean;
  /** Raison de sortie si signal invalide. */
  exitReason?: string;
  /** Ratio R:R actuel. */
  currentRR: number;
  /** Événements de sortie à journaliser. */
  events: ExitEvent[];
}

export interface ExitEvent {
  type: "sl_adjusted" | "be_activated" | "trailing_started" | "trailing_moved"
    | "profit_locked" | "tp_partial_hit" | "tp_recalibrated"
    | "signal_invalidated" | "sl_hit" | "tp_hit";
  price: number;
  reason: string;
  timestamp: number;
}

/* ─── Constantes par stratégie ─── */

/** Multiplicateurs ATR par famille de stratégie. */
const STRATEGY_MULTIPLIERS: Record<StrategyFamily, {
  slBase: number;      // SL serré → large
  tpBase: number;      // TP court → long
  trailActivation: number; // % de profit pour activer le trailing
  beActivation: number;    // % de profit pour activer break-even
  partialTpPct: number;    // % du profit où on prend 50%
  profitLockStep: number;  // pas de verrouillage (%)
}> = {
  "momentum":      { slBase: 1.2, tpBase: 2.0, trailActivation: 0.8, beActivation: 0.4, partialTpPct: 1.5, profitLockStep: 0.5 },
  "breakout":      { slBase: 1.8, tpBase: 3.0, trailActivation: 1.2, beActivation: 0.6, partialTpPct: 2.0, profitLockStep: 0.7 },
  "trend-following": { slBase: 2.0, tpBase: 3.5, trailActivation: 1.5, beActivation: 0.7, partialTpPct: 2.5, profitLockStep: 1.0 },
  "ema-atr":       { slBase: 1.5, tpBase: 2.5, trailActivation: 1.0, beActivation: 0.5, partialTpPct: 1.8, profitLockStep: 0.6 },
  "swift-custom":  { slBase: 1.5, tpBase: 2.5, trailActivation: 1.0, beActivation: 0.5, partialTpPct: 1.8, profitLockStep: 0.6 },
  "swift-custom-enhanced": { slBase: 1.5, tpBase: 2.5, trailActivation: 1.0, beActivation: 0.5, partialTpPct: 1.8, profitLockStep: 0.6 },
};

/** Pondération du régime sur les multiplicateurs. */
const REGIME_WEIGHTS: Record<RegimeKind, { sl: number; tp: number; trail: number }> = {
  bull:   { sl: 0.9,  tp: 1.20, trail: 0.85 },  // SL plus serré, TP plus large, trailing plus agressif
  neutral:{ sl: 1.0,  tp: 1.0,  trail: 1.0 },
  bear:   { sl: 1.25, tp: 0.75, trail: 1.20 },  // SL plus large, TP plus court, trailing plus conservateur
};

/* ─── Helpers ─── */

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function pnlDirection(side: "LONG" | "SHORT", price: number, ref: number): number {
  if (side === "LONG") return ((price - ref) / ref) * 100;
  return ((ref - price) / ref) * 100;
}

function addSlippage(price: number, side: "LONG" | "SHORT", atrPct: number): number {
  const slip = price * atrPct / 100;
  return side === "LONG" ? price - slip : price + slip;
}

/* ─── Moteur principal ─── */

/**
 * Calcule l'état de sortie adaptatif complet.
 * Appelé à chaque nouvelle barre (ou tick) pour réévaluer SL/TP.
 */
export function computeExitState(params: ExitParams, previousState?: Partial<ExitState>): ExitState {
  const mult = STRATEGY_MULTIPLIERS[params.strategyFamily];
  const rw = REGIME_WEIGHTS[params.regime];

  const atrPct = params.atr / params.currentPrice * 100;

  // ── SL initial : ATR × mult_base × régime ──
  const slRawMult = params.atrStopMult ?? mult.slBase;
  const slMult = slRawMult * rw.sl;
  const slDistance = params.atr * slMult;
  const initialSL = params.side === "LONG"
    ? params.entryPrice - slDistance
    : params.entryPrice + slDistance;

  // ── TP initial ──
  const tpRawMult = params.atrTpMult ?? mult.tpBase;
  const tpMult = tpRawMult * rw.tp;
  const initialTP = params.side === "LONG"
    ? params.entryPrice + params.atr * tpMult
    : params.entryPrice - params.atr * tpMult;

  const events: ExitEvent[] = [];
  const now = Date.now();

  // ── Break-even ──
  let breakEvenActivated = previousState?.breakEvenActivated ?? false;
  if (!breakEvenActivated && params.profitPct >= mult.beActivation) {
    breakEvenActivated = true;
    events.push({ type: "be_activated", price: params.currentPrice, reason: `Profit +${params.profitPct.toFixed(1)}% ≥ seuil BE ${mult.beActivation}%`, timestamp: now });
  }

  // ── Trailing stop ──
  let trailingStop = previousState?.trailingStop;
  if (params.profitPct >= mult.trailActivation) {
    const trailDistance = params.atr * mult.slBase * rw.trail;
    const newTrail = params.side === "LONG"
      ? params.currentPrice - trailDistance
      : params.currentPrice + trailDistance;

    if (trailingStop === undefined) {
      trailingStop = newTrail;
      events.push({ type: "trailing_started", price: params.currentPrice, reason: `Profit +${params.profitPct.toFixed(1)}% ≥ activation trailing ${mult.trailActivation}%`, timestamp: now });
    } else {
      const isBetter = params.side === "LONG" ? newTrail > trailingStop : newTrail < trailingStop;
      if (isBetter) {
        trailingStop = newTrail;
        events.push({ type: "trailing_moved", price: params.currentPrice, reason: `Trailing → ${trailingStop.toFixed(4)}`, timestamp: now });
      }
    }
  }

  // ── Profit lock progressif ──
  let profitLockPct = previousState?.profitLockPct ?? 0;
  if (params.profitPct > profitLockPct + mult.profitLockStep) {
    profitLockPct = Math.floor(params.profitPct / mult.profitLockStep) * mult.profitLockStep;
    events.push({ type: "profit_locked", price: params.currentPrice, reason: `Profit lock → ${profitLockPct.toFixed(1)}%`, timestamp: now });
  }

  // ── SL effectif : max(initialSL, trailingStop, breakEven, profitLockFloor) ──
  const bePrice = breakEvenActivated
    ? addSlippage(params.entryPrice, params.side, 0.05) // break-even + micro slippage
    : undefined;

  const profitLockFloor = profitLockPct > 0
    ? (params.side === "LONG"
        ? params.entryPrice * (1 + profitLockPct / 100 * 0.3) // 30% du profit locké
        : params.entryPrice * (1 - profitLockPct / 100 * 0.3))
    : undefined;

  let effectiveSL = initialSL;
  const candidates = [trailingStop, bePrice, profitLockFloor].filter(Boolean) as number[];
  if (params.side === "LONG") {
    effectiveSL = Math.max(initialSL, ...candidates);
  } else {
    effectiveSL = Math.min(initialSL, ...candidates);
  }

  if (effectiveSL !== previousState?.stopLoss && previousState?.stopLoss !== undefined) {
    events.push({ type: "sl_adjusted", price: params.currentPrice, reason: `SL ${(previousState.stopLoss ?? 0).toFixed(4)} → ${effectiveSL.toFixed(4)}`, timestamp: now });
  }

  // ── TP partiel ──
  let partialTpHit = previousState?.partialTpHit ?? false;
  let partialTpPrice = previousState?.partialTpPrice;
  let remainingFraction = previousState?.remainingFraction ?? 1.0;

  if (!partialTpHit && partialTpPrice === undefined && mult.partialTpPct > 0) {
    partialTpPrice = params.side === "LONG"
      ? params.entryPrice * (1 + mult.partialTpPct / 100)
      : params.entryPrice * (1 - mult.partialTpPct / 100);
  }

  const tpPartialHitNow = partialTpPrice !== undefined && !partialTpHit
    && (params.side === "LONG" ? params.currentPrice >= partialTpPrice : params.currentPrice <= partialTpPrice);

  if (tpPartialHitNow) {
    partialTpHit = true;
    remainingFraction = 0.5;
    events.push({ type: "tp_partial_hit", price: params.currentPrice, reason: `TP partiel 50% @ ${partialTpPrice!.toFixed(4)}`, timestamp: now });
  }

  // ── TP restant : recalibré ou initial ──
  let effectiveTP = initialTP;
  if (partialTpHit) {
    // Après TP partiel, on laisse courir : TP = prix actuel + 1 ATR
    effectiveTP = params.side === "LONG"
      ? params.currentPrice + params.atr * 1.5
      : params.currentPrice - params.atr * 1.5;
    if (effectiveTP !== previousState?.takeProfit && previousState?.takeProfit !== undefined) {
      events.push({ type: "tp_recalibrated", price: params.currentPrice, reason: `TP recalibré post-partiel → ${effectiveTP.toFixed(4)}`, timestamp: now });
    }
  }

  // ── Invalidation du signal ──
  let signalValid = previousState?.signalValid ?? true;
  let exitReason = previousState?.exitReason;

  // Si le prix revient en dessous du break-even après l'avoir dépassé
  if (breakEvenActivated && params.profitPct < -0.2) {
    signalValid = false;
    exitReason = "Retour sous break-even après activation — sortie forcée.";
    events.push({ type: "signal_invalidated", price: params.currentPrice, reason: exitReason, timestamp: now });
  }

  // Si le prix traverse le SL effectif
  const slHit = params.side === "LONG"
    ? params.currentPrice <= effectiveSL
    : params.currentPrice >= effectiveSL;

  if (slHit && signalValid) {
    signalValid = false;
    exitReason = `SL atteint @ ${effectiveSL.toFixed(4)}`;
    events.push({ type: "sl_hit", price: params.currentPrice, reason: exitReason, timestamp: now });
  }

  // Si le TP est touché
  const tpHit = partialTpHit
    ? (params.side === "LONG" ? params.currentPrice >= effectiveTP : params.currentPrice <= effectiveTP)
    : false;

  if (tpHit && signalValid) {
    signalValid = false;
    exitReason = `TP atteint @ ${effectiveTP.toFixed(4)}`;
    events.push({ type: "tp_hit", price: params.currentPrice, reason: exitReason, timestamp: now });
  }

  // ── Ratio R:R actuel ──
  const risk = Math.abs(params.entryPrice - effectiveSL);
  const reward = Math.abs(effectiveTP - params.entryPrice);
  const currentRR = risk > 0 ? reward / risk : 0;

  return {
    stopLoss: effectiveSL,
    takeProfit: effectiveTP,
    trailingStop,
    breakEvenActivated,
    profitLockPct,
    partialTpHit,
    partialTpPrice,
    remainingFraction,
    signalValid,
    exitReason,
    currentRR,
    events,
  };
}

/* ─── Validation : ratio R:R minimum ─── */

export function validateExitState(
  state: ExitState,
  params: ExitParams,
): { valid: boolean; warning?: string } {
  const minRR = params.minRiskRewardRatio ?? 1.2;

  if (state.currentRR < minRR && state.currentRR > 0) {
    return {
      valid: true,
      warning: `Ratio R:R faible (${state.currentRR.toFixed(2)} < ${minRR}). Vérifiez le SL/TP.`,
    };
  }

  if (state.currentRR === 0) {
    return { valid: false, warning: "SL = prix entrée — ratio R:R nul." };
  }

  return { valid: true };
}

/* ─── Valeurs par défaut recommandées ─── */

export const DEFAULT_EXIT_PARAMS: Partial<ExitParams> = {
  atrStopMult: undefined, // sera dérivé de la stratégie
  atrTpMult: undefined,
  minRiskRewardRatio: 1.5,
};

/**
 * Paramètres de sortie recommandés selon la stratégie et le régime.
 * À afficher dans le dashboard pour l'utilisateur.
 */
export function getRecommendedExitParams(
  family: StrategyFamily,
  regime: RegimeKind,
): { slMult: number; tpMult: number; trailPct: number; bePct: number; partialPct: number } {
  const mult = STRATEGY_MULTIPLIERS[family];
  const rw = REGIME_WEIGHTS[regime];

  return {
    slMult: +(mult.slBase * rw.sl).toFixed(1),
    tpMult: +(mult.tpBase * rw.tp).toFixed(1),
    trailPct: mult.trailActivation,
    bePct: mult.beActivation,
    partialPct: mult.partialTpPct,
  };
}

/* ─── Exemples de comportement par stratégie ─── */

/**
 * Exemple momentum en bull :
 *   SL = 1.2×ATR × 0.9(régime) = 1.08×ATR (serré)
 *   TP = 2.0×ATR × 1.20(régime) = 2.4×ATR (large)
 *   Trailing activé à +0.8% de profit
 *   Break-even à +0.4%
 *   TP partiel à +1.5%
 *
 * Exemple trend-following en bear :
 *   SL = 2.0×ATR × 1.25(régime) = 2.5×ATR (large, protégé)
 *   TP = 3.5×ATR × 0.75(régime) = 2.625×ATR (réduit)
 *   Trailing activé à +1.5%
 *   Break-even à +0.7%
 *   TP partiel à +2.5%
 */
