import { internalMutation } from "../_generated/server";

/**
 * Migration idempotente du compte 0 "admin" (god mode).
 *
 * - Si le compte n'existe pas encore : retourne `exists: false`
 *   (le bootstrap créera le compte god, voir auth/pin.ts).
 * - S'il existe avec un rôle hérité (ex: super_admin) : le promeut
 *   en `god` avec `methodAccess: 100`.
 * - S'il est déjà god : ne fait rien.
 *
 * Appelé en self-heal à chaque connexion du compte admin (pin.ts)
 * et par `seedSuperAdmin` (seed.ts) pour l'idempotence.
 */
export const ensureGodRole = internalMutation({
  args: {},
  handler: async (ctx): Promise<{
    exists: boolean;
    patched: boolean;
    username: string;
    role?: string;
  }> => {
    const username = (
      process.env.STRATOS_ADMIN_USERNAME ?? "admin"
    )
      .replace(/\s+/g, "")
      .toLowerCase();

    const account = await ctx.db
      .query("authAccounts")
      .withIndex("providerAndAccountId", (q) =>
        q.eq("provider", "pin").eq("providerAccountId", username),
      )
      .unique();
    if (account === null) {
      return { exists: false, patched: false, username };
    }

    const user = await ctx.db.get(account.userId);
    if (user === null) {
      return { exists: true, patched: false, username };
    }

    if (user.role !== "god") {
      await ctx.db.patch(user._id, { role: "god", methodAccess: 100 });
      return { exists: true, patched: true, username, role: "god" };
    }
    return { exists: true, patched: false, username, role: user.role };
  },
});
