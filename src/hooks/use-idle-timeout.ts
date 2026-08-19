/* ============================================================
   STRATOS — Inactivité (exigence CES : gestion de session)
   Déconnecte l'utilisateur après `timeoutMs` sans activité
   (souris, clavier, tactile, molette). Retourne le temps
   restant pour afficher un avertissement avant expiration.
   ============================================================ */

import { useCallback, useEffect, useRef, useState } from "react";

export interface IdleTimeoutState {
  /** Temps restant avant expiration (ms). */
  remainingMs: number;
  /** True une fois le délai atteint (avant le callback). */
  isIdle: boolean;
  /** Remet le compteur à zéro (activité utilisateur). */
  reset: () => void;
}

const ACTIVITY_EVENTS = [
  "pointerdown",
  "keydown",
  "touchstart",
  "wheel",
] as const;

export function useIdleTimeout(
  timeoutMs: number,
  onTimeout?: () => void,
): IdleTimeoutState {
  const [remainingMs, setRemainingMs] = useState(timeoutMs);
  const lastActivityRef = useRef<number | null>(null);
  const firedRef = useRef(false);
  const onTimeoutRef = useRef(onTimeout);
  // Mise à jour du ref dans un effet (jamais pendant le rendu : pureté React)
  useEffect(() => {
    onTimeoutRef.current = onTimeout;
  }, [onTimeout]);

  const reset = useCallback(() => {
    lastActivityRef.current = Date.now();
    firedRef.current = false;
    setRemainingMs(timeoutMs);
  }, [timeoutMs]);

  useEffect(() => {
    // Initialisation du dernier moment d'activité au montage (jamais pendant
    // le rendu : Date.now() est impur et `useRef` est évalué à chaque rendu)
    lastActivityRef.current = Date.now();

    const bump = () => reset();
    for (const e of ACTIVITY_EVENTS) {
      window.addEventListener(e, bump, { passive: true });
    }
    // Un retour sur l'onglet relance aussi le compteur
    const onVisibility = () => {
      if (!document.hidden) reset();
    };
    document.addEventListener("visibilitychange", onVisibility);

    const id = window.setInterval(() => {
      const left = Math.max(
        0,
        timeoutMs - (Date.now() - (lastActivityRef.current ?? Date.now())),
      );
      setRemainingMs(left);
      if (left <= 0 && !firedRef.current) {
        firedRef.current = true;
        onTimeoutRef.current?.();
      }
    }, 1000);

    return () => {
      for (const e of ACTIVITY_EVENTS) {
        window.removeEventListener(e, bump);
      }
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(id);
    };
  }, [timeoutMs, reset]);

  return { remainingMs, isIdle: remainingMs <= 0, reset };
}
