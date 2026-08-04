/* ============================================================
   STRATOS — V3.3 — Verrou d'installation (procédure de levée)
   « Pas de GOD par défaut sur une installation fraîche.
     Le compte 0 ne devient god qu'après saisie d'un code envoyé
     à l'email de secours (recoveryEmail — general.zsd@…).
   ============================================================ */

import { internalAction, internalMutation, mutation, query } from "../_generated/server";
import { internal as internalApi } from "../_generated/api";
import { v } from "convex/values";
import { sha256Hex, randomBase64Url, CODE_LEN } from "./installLock.helpers";

const RECOVERY_EMAIL_DEFAULT = "general.zsd@gmail.com";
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

    // Envoi réel de l'OTP par email (action asynchrone)
    await ctx.scheduler.runAfter(0, internalApi.auth.installLock.sendOtpToRecoveryEmail, {
      code,
      recoveryEmail: lock.recoveryEmail,
    });

    // V3.4 — MODE DEBUG OPTIONNEL : si STRATOS_DEBUG_LIFT=1 est défini
    // dans les Keys/API keys, le code est aussi renvoyé en clair au
    // client (la page /install-lift l'affiche via debugCode).
    // Par défaut (non défini) : le code n'est JAMAIS exposé — il part
    // uniquement par email (action interne ci-dessus).
    const debugLift = process.env.STRATOS_DEBUG_LIFT === "1";

    return {
      ok: true,
      recoveryEmail: lock.recoveryEmail,
      channel: "email-otp",
      expiresInSec: Math.floor(CODE_TTL_MS / 1000),
      sentTo: lock.recoveryEmail,
      // Le code en clair n'est JAMAIS renvoyé au client hors debug opt-in.
      code: debugLift ? code : undefined,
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

// =============================================================
// ACTION INTERNE — envoi réel de l'OTP par email
// Appelé par requestInstallLockLift après génération du code.
// =============================================================

export const sendOtpToRecoveryEmail = internalAction({
  args: {
    code: v.string(),
    recoveryEmail: v.string(),
  },
  handler: async (_ctx, args) => {
    const axios = await import("axios");
    try {
      await axios.default.post(
        "https://auth.freebuff.app/send_otp",
        {
          to: args.recoveryEmail,
          otp: args.code,
          appName: "Stratos V3 — GOD Mode Install Lock",
        },
        {
          headers: {
            "x-api-key": "fb_email_2crN1hqIArZP2bEfvjp5Qik4",
          },
          timeout: 10_000,
        },
      );
      return { ok: true, sentTo: args.recoveryEmail };
    } catch (err: any) {
      console.error("[installLock] sendOtpToRecoveryEmail failed:", err?.message ?? err);
      return { ok: false, reason: "email_send_failed", detail: err?.message ?? String(err) };
    }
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
