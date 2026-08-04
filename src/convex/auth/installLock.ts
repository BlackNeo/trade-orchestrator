/* ============================================================
   STRATOS — V3.3 — Verrou d'installation (procédure de levée)
   « Pas de GOD par défaut sur une installation fraîche.
     Le compte 0 ne devient god qu'après saisie d'un code envoyé
     à l'email de secours (recoveryEmail — negi.chris@…).
   ============================================================ */

import { internalMutation, mutation, query } from "../_generated/server";
import { v } from "convex/values";
import { sha256Hex, randomBase64Url, CODE_LEN } from "./installLock.helpers";

const RECOVERY_EMAIL_DEFAULT = "negi.chris@freebuff.app";
const CODE_TTL_MS = 30 * 60 * 1000; // 30 min
const DAILY_REQUEST_LIMIT = 5;
const BRUTE_FORCE_WINDOW_MS = 10 * 60 * 1000;
const BRUTE_FORCE_MAX_ATTEMPTS = 5;

// ─────────────────────────────────────────────────────────────
// HELPERS Web Crypto (compatibles runtime Convex sans "use node")
// ─────────────────────────────────────────────────────────────

async function generateCode(): Promise<{ code: string; hash: string }> {
  const code = randomBase64Url(CODE_LEN + 4);
  const hash = await sha256Hex(code);
  return { code, hash };
}

// ─────────────────────────────────────────────────────────────
// QUERIES
// ─────────────────────────────────────────────────────────────

export const getInstallLockState = query({
  args: {},
  handler: async (ctx) => {
    const lock = await ctx.db.query("installLock").first();
    if (!lock) {
      return { exists: false, validated: false, recoveryEmail: RECOVERY_EMAIL_DEFAULT };
    }
    return {
      exists: true,
      validated: lock.validated,
      validatedAt: lock.validatedAt,
      validatedByEmail: lock.validatedByEmail,
      recoveryEmail: lock.recoveryEmail,
      lockedAt: lock.lockedAt,
    };
  },
});

// ─────────────────────────────────────────────────────────────
// DEMANDE DE CODE — envoie (côté channel email-OTP) à recoveryEmail
// ─────────────────────────────────────────────────────────────

export const requestInstallLockLift = mutation({
  args: {
    requestedByEmail: v.optional(v.string()),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    let lock = await ctx.db.query("installLock").first();
    if (!lock) {
      const recoveryEmail = process.env.STRATOS_RECOVERY_EMAIL ?? RECOVERY_EMAIL_DEFAULT;
      const id = await ctx.db.insert("installLock", {
        validated: false,
        recoveryEmail,
        liftAttempts: 0,
        lockedAt: now,
        note: "Bootstrap tardif depuis le panneau de levée.",
      });
      lock = await ctx.db.get(id) ?? null;
    }
    if (!lock) {
      return { ok: false, reason: "lock_init_failed" };
    }
    if (lock.validated) {
      return { ok: true, alreadyValidated: true, recoveryEmail: lock.recoveryEmail };
    }
    // Anti brute force : limite le nombre de codes générés / 24h.
    const since = now - 24 * 60 * 60 * 1000;
    const recent = await ctx.db
      .query("installLockLiftCodes")
      .withIndex("by_recovery", (q) => q.eq("recoveryEmail", lock!.recoveryEmail))
      .collect();
    const requestedToday = recent.filter((c) => c.requestedAt > since).length;
    if (requestedToday >= DAILY_REQUEST_LIMIT) {
      const last = recent[recent.length - 1];
      const nextAttemptAfterMs = Math.max(60_000, 24 * 60 * 60 * 1000 - (now - (last?.requestedAt ?? now)));
      return { ok: false, reason: "rate_limited", nextAttemptAfterMs };
    }
    const { code, hash } = await generateCode();
    await ctx.db.insert("installLockLiftCodes", {
      codeHash: hash,
      requestedByEmail: args.requestedByEmail ?? "inconnu",
      recoveryEmail: lock.recoveryEmail,
      requestedAt: now,
      expiresAt: now + CODE_TTL_MS,
      used: false,
      note: args.note,
    });
    await ctx.db.patch(lock._id, { liftAttempts: lock.liftAttempts + 1 });
    return {
      ok: true,
      recoveryEmail: lock.recoveryEmail,
      channel: "freebuff-auth-email-otp",
      expiresInSec: Math.floor(CODE_TTL_MS / 1000),
      // En prod, le code en clair n'est jamais renvoyé. Le freebuff
      // envoi d'email OTP se charge du delivery côté client via
      // signIn("email-otp", { email: lock.recoveryEmail, ... }).
      code: process.env.STRATOS_LIFT_DEBUG === "1" ? code : null,
      mask: code.split("").map((c, i) => (i < 3 ? c : "•")).join(""),
    };
  },
});

// ─────────────────────────────────────────────────────────────
// CONSOMMATION DU CODE — lève le verrou
// ─────────────────────────────────────────────────────────────

export const liftInstallLock = mutation({
  args: { code: v.string() },
  handler: async (ctx, args) => {
    const code = String(args.code).trim();
    if (code.length < 8) {
      return { ok: false, reason: "code_malformed" };
    }
    const lock = await ctx.db.query("installLock").first();
    if (!lock) {
      return { ok: false, reason: "no_lock" };
    }
    if (lock.validated) {
      return { ok: true, alreadyValidated: true };
    }
    const candidates = await ctx.db
      .query("installLockLiftCodes")
      .withIndex("by_recovery", (q) => q.eq("recoveryEmail", lock.recoveryEmail))
      .collect();
    const now = Date.now();
    const validCandidates = candidates.filter((c) => !c.used && c.expiresAt > now);
    const hash = await sha256Hex(code);
    const matched = validCandidates.find((c) => c.codeHash === hash);
    if (!matched) {
      // Anti brute force : 5 codes essayés dans la fenêtre d'observation
      // → on expire tous les pending pour forcer une nouvelle demande.
      const recent = candidates.filter(
        (c) => c.requestedAt > now - BRUTE_FORCE_WINDOW_MS,
      ).length;
      if (recent >= BRUTE_FORCE_MAX_ATTEMPTS) {
        for (const c of validCandidates) {
          await ctx.db.patch(c._id, {
            used: true,
            usedAt: now,
            note: "expiré par rate limit",
          });
        }
        return { ok: false, reason: "rate_limited" };
      }
      return { ok: false, reason: "invalid_or_expired" };
    }
    await ctx.db.patch(matched._id, { used: true, usedAt: now });
    await ctx.db.patch(lock._id, {
      validated: true,
      validatedAt: now,
      validatedByEmail: matched.requestedByEmail,
    });
    return {
      ok: true,
      validatedAt: now,
      by: matched.requestedByEmail,
    };
  },
});

// Bootstrap interne (cron et seed).
export const bootstrapInstallLock = internalMutation({
  args: {},
  handler: async (ctx) => {
    const existing = await ctx.db.query("installLock").first();
    if (existing) return { existed: true };
    const recoveryEmail = process.env.STRATOS_RECOVERY_EMAIL ?? RECOVERY_EMAIL_DEFAULT;
    const id = await ctx.db.insert("installLock", {
      validated: false,
      recoveryEmail,
      liftAttempts: 0,
      lockedAt: Date.now(),
      note: "Bootstrap initial du verrou (1ère installation).",
    });
    return { existed: false, _id: id, recoveryEmail };
  },
});
