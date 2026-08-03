import { createAccount } from "@convex-dev/auth/server";
import { action, mutation, query } from "./_generated/server";

/**
 * Provisionnement du compte god (compte 0 "admin").
 *
 * - `cleanupLegacy` : supprime l'ancien compte "papaours" (et son
 *   utilisateur s'il n'a pas d'autre compte) — demandé par l'opérateur.
 * - `ensureGodRole` : migration idempotente — le compte admin existant
 *   (hérité `super_admin`) est promu en `god`. Appelé en self-heal à
 *   chaque connexion du compte admin (voir auth/pin.ts).
 * - `seedSuperAdmin` : crée le compte god configuré s'il n'existe pas
 *   encore (action → peut utiliser createAccount de Convex Auth, qui
 *   gère le hachage Scrypt du PIN).
 * - `adminStatus` : vérification publique (n'expose aucun secret).
 *
 * Identifiants par défaut : admin / 24862684.
 * Surcharge possible via l'interface Keys/API keys :
 *   STRATOS_ADMIN_USERNAME, STRATOS_ADMIN_PIN
 */
const PROVIDER_ID = "pin";

const ADMIN_USERNAME = (
  process.env.STRATOS_ADMIN_USERNAME ?? "admin"
)
  .replace(/\s+/g, "")
  .toLowerCase();
const ADMIN_PIN = process.env.STRATOS_ADMIN_PIN ?? "24862684";

/** Supprime l'ancien compte "papaours" et son utilisateur orphelin. */
export const cleanupLegacy = mutation({
  args: {},
  handler: async (ctx) => {
    const legacyIds = ["papaours", "papa ours"];
    const removed: string[] = [];
    for (const id of legacyIds) {
      const account = await ctx.db
        .query("authAccounts")
        .withIndex("providerAndAccountId", (q) =>
          q.eq("provider", PROVIDER_ID).eq("providerAccountId", id),
        )
        .unique();
      if (account === null) continue;
      const userId = account.userId;
      await ctx.db.delete(account._id);
      // Supprime l'utilisateur uniquement s'il n'a plus aucun compte.
      const other = await ctx.db
        .query("authAccounts")
        .filter((q) => q.eq(q.field("userId"), userId))
        .first();
      if (other === null) {
        await ctx.db.delete(userId);
      }
      removed.push(id);
    }
    return { removed };
  },
});

/**
 * Crée le compte god configuré (rôle `god`, compte 0 "admin").
 *
 * Note : la migration d'un compte admin hérité super_admin vers god est
 * gérée en self-heal par `auth/god.ts:ensureGodRole` (déclenché à chaque
 * connexion du compte admin, voir auth/pin.ts) — pas besoin de logique
 * idempotente ici. Si le compte existe déjà, createAccount échoue et on
 * le signale proprement.
 */
export const seedSuperAdmin = action({
  args: {},
  handler: async (ctx) => {
    try {
      const created = await createAccount(ctx, {
        provider: PROVIDER_ID,
        account: { id: ADMIN_USERNAME, secret: ADMIN_PIN },
        profile: {
          username: ADMIN_USERNAME,
          name: "God Mode",
          role: "god",
          methodAccess: 100,
        },
      });
      return {
        ok: true,
        existed: false,
        username: ADMIN_USERNAME,
        userId: created.user._id,
        role: created.user.role,
      };
    } catch (e) {
      return {
        ok: false,
        existed: true,
        username: ADMIN_USERNAME,
        error: e instanceof Error ? e.message : String(e),
      };
    }
  },
});

/** Vérification publique : le compte admin existe-t-il ? */
export const adminStatus = query({
  args: {},
  handler: async (ctx) => {
    const account = await ctx.db
      .query("authAccounts")
      .withIndex("providerAndAccountId", (q) =>
        q.eq("provider", PROVIDER_ID).eq("providerAccountId", ADMIN_USERNAME),
      )
      .unique();
    if (account === null) {
      return { exists: false, username: ADMIN_USERNAME };
    }
    const user = await ctx.db.get(account.userId);
    return {
      exists: true,
      username: ADMIN_USERNAME,
      userId: account.userId,
      role: user?.role ?? null,
      hasSecret: (account.secret ?? "").length > 0,
    };
  },
});
