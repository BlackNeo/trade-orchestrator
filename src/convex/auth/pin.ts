import { ConvexCredentials } from "@convex-dev/auth/providers/ConvexCredentials";
import { createAccount, retrieveAccount } from "@convex-dev/auth/server";
import { Scrypt } from "lucia";
import { internal } from "../_generated/api";
import {
  afterFailedAttempt,
  isLocked,
  remainingLockSeconds,
} from "./bruteforce";

/**
 * Connexion par username + PIN code.
 *
 * Le PIN est haché en base (Scrypt).
 *
 * Règles :
 * - Bootstrap god mode : premier sign-in avec les credentials configurés
 *   crée le compte 0 "admin" avec le rôle `god` (identifiants par défaut : admin / 24862684).
 *   Ce compte est global, perpétuel et ne peut jamais être supprimé.
 * - Migration auto : si le compte admin existe déjà (hérité super_admin),
 *   une mutation interne le fait passer en `god` (self-heal à chaque connexion).
 * - Toute nouvelle inscription (compte inexistant, PIN différent du god)
 *   crée un compte avec le rôle `viewer` et un `contactEmail` caché.
 * - Une session unique est créée à chaque connexion (invalide l'ancienne).
 */
const PROVIDER_ID = "pin";

const ADMIN_USERNAME = (
  process.env.STRATOS_ADMIN_USERNAME ?? "admin"
)
  .replace(/\s+/g, "")
  .toLowerCase();
const ADMIN_PIN = process.env.STRATOS_ADMIN_PIN ?? "24862684";
const ADMIN_CONTACT = process.env.STRATOS_ADMIN_CONTACT ?? "general.zsd@gmail.com";

export const pinAuth = ConvexCredentials({
  id: PROVIDER_ID,
  crypto: {
    async hashSecret(pin: string) {
      return await new Scrypt().hash(pin);
    },
    async verifySecret(pin: string, hash: string) {
      return await new Scrypt().verify(hash, pin);
    },
  },
  authorize: async (params, ctx) => {
    const rawUsername = params.username;
    const pin = params.pin;
    if (typeof rawUsername !== "string" || typeof pin !== "string") {
      throw new Error("Identifiants manquants.");
    }
    const username = rawUsername.replace(/\s+/g, "").toLowerCase();
    if (username.length === 0 || pin.length === 0) {
      throw new Error("Identifiants manquants.");
    }

    // ── CES : anti brute-force (verrouillage progressif) ──
    const db = (ctx as any).db;
    const attemptsRow = db
      ? ((await db
          .query("authAttempts")
          .withIndex("by_username", (q: any) => q.eq("username", username))
          .first()) as
          | { _id: unknown; username: string; failedCount: number; lockedUntil?: number; lastAttemptAt: number }
          | null)
      : null;
    if (isLocked(attemptsRow?.lockedUntil)) {
      throw new Error(
        `Compte temporairement verrouillé après plusieurs échecs. Réessayez dans ${remainingLockSeconds(attemptsRow?.lockedUntil)} s.`,
      );
    }

    /** Enregistre un échec (escalade du verrou). Dégradé sans db. */
    const recordFailure = async () => {
      if (!db) return;
      const now = Date.now();
      const prev = attemptsRow ?? { failedCount: 0 };
      const next = afterFailedAttempt({ failedCount: prev.failedCount, now });
      if (attemptsRow) {
        await db.patch(attemptsRow._id, {
          failedCount: next.failedCount,
          lockedUntil: next.lockedUntil,
          lastAttemptAt: now,
        });
      } else {
        await db.insert("authAttempts", {
          username,
          failedCount: next.failedCount,
          lockedUntil: next.lockedUntil,
          lastAttemptAt: now,
        });
      }
    };

    /** Connexion réussie : remise à zéro du compteur. */
    const clearAttempts = async () => {
      if (!db || !attemptsRow) return;
      await db.delete(attemptsRow._id);
    };

    // ── Connexion : le compte existe-t-il ? ──
    let retrieved: Awaited<ReturnType<typeof retrieveAccount>> | null = null;
    try {
      retrieved = await retrieveAccount(ctx, {
        provider: PROVIDER_ID,
        account: { id: username, secret: pin },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message !== "InvalidAccountId") {
        // Échec d'authentification (PIN ou compte inconnu) → anti brute-force
        await recordFailure();
        throw new Error("Identifiants invalides.");
      }
    }

    if (retrieved !== null) {
      // Compte existant — connexion normale
      await clearAttempts();
      // Migration auto : le compte 0 "admin" hérité super_admin devient god
      if (username === ADMIN_USERNAME) {
        await ctx.scheduler.runAfter(0, internal.auth.god.ensureGodRole, {});
      }
      // Créer une session (invalide l'ancienne)
      await ctx.scheduler.runAfter(0, internal.auth.sessions.createSession, {
        userId: retrieved.user._id,
        token: crypto.randomUUID(),
      });
      // Self-heal staff : purge des résidus démo + IRC remis en stop.
      if (username === ADMIN_USERNAME) {
        await ctx.scheduler.runAfter(0, internal.staffMaintenance.staffLoginSelfHeal, {
          userId: retrieved.user._id,
        });
      }
      // Démo invité : démarre au login (activée en un coup, jamais en
      // arrière-plan) — uniquement pour les comptes viewer.
      if (username !== ADMIN_USERNAME) {
        await ctx.scheduler.runAfter(0, internal.demo.accounts.ensureDemoAtLogin, {
          userId: retrieved.user._id,
        });
      }
      return { userId: retrieved.user._id };
    }

    // ── Inscription : le compte n'existe pas ──

    // Bootstrap god mode : compte 0 "admin" (global, perpétuel)
    if (username === ADMIN_USERNAME && pin === ADMIN_PIN) {
      await clearAttempts();
      const created = await createAccount(ctx, {
        provider: PROVIDER_ID,
        account: { id: username, secret: pin },
        profile: {
          username,
          name: "God Mode",
          role: "god",
          methodAccess: 100,
          contactEmail: ADMIN_CONTACT,
        },
      });
      await ctx.scheduler.runAfter(0, internal.auth.sessions.createSession, {
        userId: created.user._id,
        token: crypto.randomUUID(),
      });
      await ctx.scheduler.runAfter(0, internal.staffMaintenance.staffLoginSelfHeal, {
        userId: created.user._id,
      });
      return { userId: created.user._id };
    }

    // Inscription viewer : tout autre username+PIN crée un compte viewer
    if (username !== ADMIN_USERNAME && pin.length >= 6) {
      await clearAttempts();
      const created = await createAccount(ctx, {
        provider: PROVIDER_ID,
        account: { id: username, secret: pin },
        profile: {
          username,
          name: username,
          role: "viewer",
          // ContactEmail caché côté admin uniquement — l'utilisateur ne le voit pas
          contactEmail: ADMIN_CONTACT,
        },
      });
      await ctx.scheduler.runAfter(0, internal.auth.sessions.createSession, {
        userId: created.user._id,
        token: crypto.randomUUID(),
      });
      // Démo invité : démarre au login (one-shot, jamais en arrière-plan).
      await ctx.scheduler.runAfter(0, internal.demo.accounts.ensureDemoAtLogin, {
        userId: created.user._id,
      });
      return { userId: created.user._id };
    }

    // Dernier échec (inscription refusée / PIN trop court) → anti brute-force
    await recordFailure();
    throw new Error("Identifiants invalides.");
  },
});
