import { internalMutation } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

/**
 * Migration idempotente du compte 0 (god mode).
 *
 * - Si le compte n'existe pas encore : retourne `exists: false`
 *   (le bootstrap créera le compte god, voir auth/pin.ts).
 * - S'il existe avec un rôle hérité (ex: super_admin) : le promeut
 *   en `god` avec `methodAccess: 100`.
 * - S'il est déjà god : ne fait rien.
 *
 * Appelé en self-heal à chaque connexion du compte 0 (pin.ts) et
 * par `seedSuperAdmin` (seed.ts) pour l'idempotence.
 *
 * V3.3 — VERROU D'INSTALLATION : sur une installation fraîche, le
 * rôle GOD n'est jamais accordé tant qu'un lien de levée n'a pas
 * été consommé via `liftInstallLock`. Cela évite qu'un attaquant
 * ayant lu le username/email admin (par défaut `admin`) ne s'auto-
 * promu en GOD dès la première connexion. Les autres rôles
 * (super_admin, master, viewer, etc.) ne sont pas concernés.
 */
export const ensureGodRole = internalMutation({
  args: {},
  handler: async (ctx): Promise<{
    exists: boolean;
    patched: boolean;
    username: string;
    role?: string;
    locked?: boolean;
    liftUrl?: string;
    recoveryEmail?: string;
  }> => {
    // DOIT rester identique au fallback de `auth/pin.ts` ("admin"), sinon
    // le self-heal ne retrouve jamais le compte god et la promotion est
    // silencieusement ignorée.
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

    const user = await ctx.db.get(account.userId as Id<"users">);
    if (user === null) {
      return { exists: true, patched: false, username };
    }

    // ============================================================
    // VERROU D'INSTALLATION — refuse la promotion GOD tant que le
    // verrou n'a pas été levé via `liftInstallLock` (procédure par
    // email de secours).
    // ============================================================
    const lock = await ctx.db.query("installLock").first();
    let effectiveLock = lock;
    if (!effectiveLock) {
      // Auto-init : crée un lock non validé à la première
      // demande. Jamais validé par défaut — la procédure de
      // rattachement doit être enclenchée manuellement.
      const recoveryEmail =
        process.env.STRATOS_RECOVERY_EMAIL ?? "general.zsd@gmail.com";
      const id = await ctx.db.insert("installLock", {
        validated: false,
        recoveryEmail,
        liftAttempts: 0,
        lockedAt: Date.now(),
        note: "Verrou d'installation initialisé — GOD bloqué tant que la procédure email de secours n'est pas levée.",
      });
      effectiveLock = await ctx.db.get(id);
    }

    if (effectiveLock && effectiveLock.validated === false && user.role !== "god") {
      // Cas d'un compte déjà créé mais demande de promotion :
      // on refuse explicitement.
      return {
        exists: true,
        patched: false,
        username,
        role: user.role,
        locked: true,
        liftUrl: "/install-lift",
        recoveryEmail: effectiveLock.recoveryEmail,
      };
    }

    if (user.role !== "god") {
      await ctx.db.patch(user._id, { role: "god", methodAccess: 100 });
      return { exists: true, patched: true, username, role: "god" };
    }
    return { exists: true, patched: false, username, role: user.role };
  },
});
