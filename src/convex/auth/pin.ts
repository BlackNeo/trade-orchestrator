import { ConvexCredentials } from "@convex-dev/auth/providers/ConvexCredentials";
import { createAccount, retrieveAccount } from "@convex-dev/auth/server";
import { Scrypt } from "lucia";

/**
 * Connexion par username + PIN code.
 *
 * Le PIN est haché en base (Scrypt, comme le provider `password` officiel)
 * via les helpers createAccount / retrieveAccount de Convex Auth.
 *
 * ⚠ IMPORTANT : `retrieveAccount` LÈVE une erreur ("InvalidAccountId")
 * quand le compte n'existe pas — il ne retourne jamais null. On vérifie
 * donc l'existence du compte AVANT d'appeler retrieveAccount.
 *
 * Bootstrap super admin : si aucun compte n'existe pour le username
 * configuré, le premier sign-in avec le bon PIN crée le compte avec le
 * rôle `super_admin`. Par défaut les identifiants sont `admin` /
 * `24862684` ; il est recommandé de les surcharger dans l'interface
 * Keys/API keys de Freebuff :
 *   STRATOS_ADMIN_USERNAME
 *   STRATOS_ADMIN_PIN
 */
const PROVIDER_ID = "pin";

// Normalisation : minuscules et suppression de TOUS les espaces
// ("papa ours" → "papaours") pour un identifiant sans espace.
const ADMIN_USERNAME = (
  process.env.STRATOS_ADMIN_USERNAME ?? "admin"
)
  .replace(/\s+/g, "")
  .toLowerCase();
const ADMIN_PIN = process.env.STRATOS_ADMIN_PIN ?? "24862684";

export const pinAuth = ConvexCredentials({
  id: PROVIDER_ID,
  // Requis par Convex Auth pour chiffrer le secret (le PIN) en base.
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

    // Vérification du PIN : retrieveAccount lève "InvalidAccountId" si le
    // compte n'existe pas, "InvalidSecret" si le PIN est faux.
    let retrieved: Awaited<ReturnType<typeof retrieveAccount>> | null =
      null;
    try {
      retrieved = await retrieveAccount(ctx, {
        provider: PROVIDER_ID,
        account: { id: username, secret: pin },
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);
      if (message !== "InvalidAccountId") {
        throw new Error("Identifiants invalides.");
      }
    }
    if (retrieved !== null) {
      return { userId: retrieved.user._id };
    }

    // Bootstrap : le compte n'existe pas encore. Seul le super admin
    // configuré peut se créer au premier sign-in (le PIN fait foi).
    if (username === ADMIN_USERNAME && pin === ADMIN_PIN) {
      const created = await createAccount(ctx, {
        provider: PROVIDER_ID,
        account: { id: username, secret: pin },
        profile: {
          username,
          name: "Super Admin",
          role: "super_admin",
        },
      });
      return { userId: created.user._id };
    }

    throw new Error("Identifiants invalides.");
  },
});
