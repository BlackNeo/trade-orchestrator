/* ============================================================
   STRATOS — Anti brute-force (exigence CES obligatoire)
   Protection du login PIN contre le forçage par force brute.

   Escalade des verrous (durées en ms) :
     • 5 échecs   → 60 s
     • 10 échecs  → 5 min
     • 15 échecs  → 30 min
   Un succès réinitialise le compteur.

   Toute la logique est PURE (testable sans Convex).
   ============================================================ */

/** Seuils d'escalade : (échecs cumulés, durée de verrouillage). */
export const PIN_LOCK_STEPS = [
  { fails: 5, lockMs: 60 * 1000 },
  { fails: 10, lockMs: 5 * 60 * 1000 },
  { fails: 15, lockMs: 30 * 60 * 1000 },
] as const;

/** Nombre d'échecs déclenchant le premier verrou. */
export const PIN_LOCK_FIRST_FAILS = PIN_LOCK_STEPS[0].fails;

/** Durée de verrouillage pour un nombre d'échecs donné (0 = pas de verrou). */
export function lockDurationFor(failedCount: number): number {
  let duration = 0;
  for (const step of PIN_LOCK_STEPS) {
    if (failedCount >= step.fails) duration = step.lockMs;
  }
  return duration;
}

/** Verrouillé maintenant ? */
export function isLocked(
  lockedUntil: number | undefined,
  now: number = Date.now(),
): boolean {
  return typeof lockedUntil === "number" && lockedUntil > now;
}

/** Secondes restantes avant déverrouillage (arrondi au supérieur). */
export function remainingLockSeconds(
  lockedUntil: number | undefined,
  now: number = Date.now(),
): number {
  if (!isLocked(lockedUntil, now)) return 0;
  return Math.max(1, Math.ceil(((lockedUntil ?? now) - now) / 1000));
}

/** État complet après un échec supplémentaire. */
export function afterFailedAttempt(state: {
  failedCount: number;
  lockedUntil?: number;
  now?: number;
}): { failedCount: number; lockedUntil?: number } {
  const now = state.now ?? Date.now();
  const failedCount = state.failedCount + 1;
  const duration = lockDurationFor(failedCount);
  return {
    failedCount,
    lockedUntil: duration > 0 ? now + duration : state.lockedUntil,
  };
}
