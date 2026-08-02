/**
 * Gestion des sessions utilisateur.
 *
 * Règles :
 * - Une seule session active par utilisateur à la fois
 * - Nouvelle connexion → ancienne session marquée "concurrent" + révoquée
 * - Expiration après 24h d'inactivité (configurable)
 * - États : active, expired, revoked, concurrent, disconnected
 */
import { internalMutation, query } from "../_generated/server";
import { v } from "convex/values";
import { getCurrentUser } from "../users";

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24h

/** Crée une nouvelle session, invalide les anciennes sessions actives du même user. */
export const createSession = internalMutation({
  args: {
    userId: v.id("users"),
    token: v.string(),
    ipAddress: v.optional(v.string()),
    userAgent: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();

    // Révoquer toutes les sessions actives existantes de ce user
    const existing = await ctx.db
      .query("sessions")
      .withIndex("by_user_status", (q) =>
        q.eq("userId", args.userId).eq("status", "active"),
      )
      .collect();

    for (const s of existing) {
      await ctx.db.patch(s._id, {
        status: "concurrent",
        revokedAt: now,
        revokedReason: "Nouvelle connexion détectée",
      });
    }

    // Créer la nouvelle session
    await ctx.db.insert("sessions", {
      userId: args.userId,
      token: args.token,
      status: "active",
      ipAddress: args.ipAddress,
      userAgent: args.userAgent,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    });
  },
});

/** Invalide (déconnecte) la session active d'un utilisateur. Interne/admin uniquement. */
export const revokeSession = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx);
    if (!user) throw new Error("Non authentifié.");

    const { assertCanEditUser } = await import("../auth/permissions");
    const targetUser = await ctx.db.get(args.userId);
    if (!targetUser) throw new Error("Utilisateur introuvable.");

    assertCanEditUser(
      { role: (user.role ?? "viewer") as any, _id: user._id },
      { role: (targetUser.role ?? "viewer") as any, _id: targetUser._id },
    );

    const now = Date.now();
    const active = await ctx.db
      .query("sessions")
      .withIndex("by_user_status", (q) =>
        q.eq("userId", args.userId).eq("status", "active"),
      )
      .collect();

    for (const s of active) {
      await ctx.db.patch(s._id, {
        status: "disconnected",
        revokedAt: now,
        revokedReason: "Déconnexion manuelle par administrateur",
      });
    }
  },
});

/** Récupère les sessions d'un utilisateur. */
export const getUserSessions = query({
  args: { userId: v.optional(v.id("users")) },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx);
    if (!user) return [];

    const uid = args.userId ?? user._id;
    const targetUser = await ctx.db.get(uid);
    if (!targetUser) return [];

    // Seuls admin/super_admin peuvent voir les sessions des autres
    if (uid !== user._id) {
      const { canAccessAdmin } = await import("../auth/permissions");
      const check = canAccessAdmin((user.role ?? "viewer") as any);
      if (!check.allowed) return [];
    }

    return ctx.db
      .query("sessions")
      .withIndex("by_user", (q) => q.eq("userId", uid))
      .order("desc")
      .take(20);
  },
});

/** Nettoie les sessions expirées (appelé périodiquement). */
export const cleanExpiredSessions = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const active = await ctx.db
      .query("sessions")
      .withIndex("by_status", (q) =>
        q.eq("status", "active"),
      )
      .collect();

    for (const s of active) {
      if (s.expiresAt < now) {
        await ctx.db.patch(s._id, {
          status: "expired",
          revokedAt: now,
          revokedReason: "Session expirée (24h)",
        });
      }
    }
  },
});
