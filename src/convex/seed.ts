import { createAccount } from "@convex-dev/auth/server";
import { action, mutation, query } from "./_generated/server";

/**
 * Provisionnement du compte super admin.
 *
 * - `cleanupLegacy` : supprime l'ancien compte "papaours" (et son
 *   utilisateur s'il n'a pas d'autre compte) — demandé par l'opérateur.
 * - `seedSuperAdmin` : crée le compte super admin configuré s'il
 *   n'existe pas encore (action → peut utiliser createAccount de Convex
 *   Auth, qui gère le hachage Scrypt du PIN).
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

/** Crée (ou retourne) le compte super admin configuré. */
export const seedSuperAdmin = action({
  args: {},
  handler: async (ctx) => {
    const created = await createAccount(ctx, {
      provider: PROVIDER_ID,
      account: { id: ADMIN_USERNAME, secret: ADMIN_PIN },
      profile: {
        username: ADMIN_USERNAME,
        name: "Super Admin",
        role: "super_admin",
      },
    });
    return {
      ok: true,
      username: ADMIN_USERNAME,
      userId: created.user._id,
      role: created.user.role,
    };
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
