import { ConvexCredentials } from "@convex-dev/auth/providers/ConvexCredentials";
import { createAccount, retrieveAccount } from "@convex-dev/auth/server";
import { Scrypt } from "lucia";
import { internal } from "../_generated/api";

/**
 * Connexion par username + PIN code.
 *
 * Le PIN est haché en base (Scrypt).
 *
 * Règles :
 * - Bootstrap super admin : premier sign-in avec les credentials configurés
 *   crée un compte super_admin (identifiants par défaut : admin / 24862684).
 * - Toute nouvelle inscription (compte inexistant, PIN différent du super admin)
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
        throw new Error("Identifiants invalides.");
      }
    }

    if (retrieved !== null) {
      // Compte existant — connexion normale
      // Créer une session (invalide l'ancienne)
      await ctx.scheduler.runAfter(0, internal.auth.sessions.createSession, {
        userId: retrieved.user._id,
        token: crypto.randomUUID(),
      });
      return { userId: retrieved.user._id };
    }

    // ── Inscription : le compte n'existe pas ──

    // Bootstrap super_admin : premier compte configuré
    if (username === ADMIN_USERNAME && pin === ADMIN_PIN) {
      const created = await createAccount(ctx, {
        provider: PROVIDER_ID,
        account: { id: username, secret: pin },
        profile: {
          username,
          name: "Super Admin",
          role: "super_admin",
          contactEmail: ADMIN_CONTACT,
        },
      });
      await ctx.scheduler.runAfter(0, internal.auth.sessions.createSession, {
        userId: created.user._id,
        token: crypto.randomUUID(),
      });
      return { userId: created.user._id };
    }

    // Inscription viewer : tout autre username+PIN crée un compte viewer
    if (username !== ADMIN_USERNAME && pin.length >= 6) {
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
      return { userId: created.user._id };
    }

    throw new Error("Identifiants invalides.");
  },
});
