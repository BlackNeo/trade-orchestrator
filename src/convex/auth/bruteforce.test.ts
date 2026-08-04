import { describe, expect, it } from "vitest";
import {
  PIN_LOCK_FIRST_FAILS,
  afterFailedAttempt,
  isLocked,
  lockDurationFor,
  remainingLockSeconds,
} from "./bruteforce";

describe("bruteforce — verrouillage anti forçage du PIN", () => {
  it("pas de verrou sous le premier seuil", () => {
    expect(lockDurationFor(0)).toBe(0);
    expect(lockDurationFor(1)).toBe(0);
    expect(lockDurationFor(PIN_LOCK_FIRST_FAILS - 1)).toBe(0);
  });

  it("premier verrou à 5 échecs (60 s)", () => {
    expect(lockDurationFor(5)).toBe(60_000);
  });

  it("escalade : 10 échecs → 5 min, 15 → 30 min", () => {
    expect(lockDurationFor(10)).toBe(5 * 60_000);
    expect(lockDurationFor(15)).toBe(30 * 60_000);
  });

  it("le verrou le plus strict s'applique au-delà des seuils", () => {
    expect(lockDurationFor(42)).toBe(30 * 60_000);
  });

  it("isLocked / remainingLockSeconds", () => {
    const now = 1_000_000;
    expect(isLocked(undefined, now)).toBe(false);
    expect(isLocked(now + 30_000, now)).toBe(true);
    expect(isLocked(now - 1, now)).toBe(false);
    expect(remainingLockSeconds(now + 30_000, now)).toBe(30);
    expect(remainingLockSeconds(undefined, now)).toBe(0);
    // Arrondi supérieur : au moins 1 s tant que verrouillé
    expect(remainingLockSeconds(now + 500, now)).toBe(1);
  });

  it("afterFailedAttempt incrémente et pose le verrou au seuil", () => {
    const now = 2_000_000;
    const r1 = afterFailedAttempt({ failedCount: 3, now });
    expect(r1.failedCount).toBe(4);
    expect(r1.lockedUntil).toBeUndefined();

    const r2 = afterFailedAttempt({ failedCount: 4, now });
    expect(r2.failedCount).toBe(5);
    expect(r2.lockedUntil).toBe(now + 60_000);
  });

  it("afterFailedAttempt escalade sans régresser le verrou", () => {
    const now = 3_000_000;
    const r = afterFailedAttempt({ failedCount: 14, now });
    expect(r.failedCount).toBe(15);
    expect(r.lockedUntil).toBe(now + 30 * 60_000);
  });
});
