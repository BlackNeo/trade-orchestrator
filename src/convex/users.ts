import { getAuthUserId } from "@convex-dev/auth/server";
import { mutation, query, QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import { roleValidator, defaultMethodAccess, ROLES, type Role } from "./schema";
import {
  assertCanEditUser,
  assertCanChangeRole,
  assertCanDeleteUser,
  assertCanAccessAdmin,
} from "./auth/permissions";
import { internal } from "./_generated/api";

/**
 * Get the current signed in user. Returns null if the user is not signed in.
 * Usage: const signedInUser = await ctx.runQuery(api.users.currentUser);
 * THIS FUNCTION IS READ-ONLY. DO NOT MODIFY.
 */
export const currentUser = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (user === null) return null;
    const role = (user.role ?? "viewer") as Role;
    // GOD = 100 % de méthode, toujours (jamais dégradé par une valeur
    // stockée corrompue). Les autres rôles gardent leur valeur ou le
    // défaut du rôle.
    return {
      ...user,
      role,
      methodAccess:
        role === "god"
          ? 100
          : user.methodAccess ?? defaultMethodAccess(role),
    };
  },
});

/**
 * Use this function internally to get the current user data.
 * Remember to handle the null user case.
 */
export const getCurrentUser = async (ctx: QueryCtx) => {
  const userId = await getAuthUserId(ctx);
  if (userId === null) return null;
  return await ctx.db.get(userId);
};

// ──────────────── Admin mutations ────────────────

/** Liste tous les utilisateurs (admin/super_admin uniquement). */
export const listAllUsers = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const actor = await getCurrentUser(ctx);
    if (!actor) throw new Error("Non authentifié.");
    assertCanAccessAdmin((actor.role ?? "viewer") as Role);

    // Phase 2 — Scoping par groupe :
    // - god voit tous les comptes (périmètre global).
    // - les autres rôles ne voient que les membres de leur groupe
    //   (ou les comptes sans groupe si l'acteur n'a pas de groupe).
    const actorRole = (actor.role ?? "viewer") as Role;
    let users;
    if (actorRole === ROLES.GOD) {
      users = await ctx.db.query("users").take(args.limit ?? 50);
    } else {
      const gid = actor.groupId ?? undefined;
      users = await ctx.db
        .query("users")
        .filter((q) => q.eq(q.field("groupId"), gid))
        .take(args.limit ?? 50);
    }
    // Ne jamais exposer le contactEmail aux non-admins
    return users.map((u) => ({
      _id: u._id,
      _creationTime: u._creationTime,
      name: u.name,
      email: u.email,
      username: u.username,
      role: u.role ?? "viewer",
      isAnonymous: u.isAnonymous,
      disabledAt: u.disabledAt,
      disabledBy: u.disabledBy,
      // Périmètre RBAC v3 (Phase 1 : nomination + masquage)
      groupId: u.groupId ?? undefined,
      nominatedBy: u.nominatedBy ?? undefined,
      methodAccess:
        (u.role ?? "viewer") === "god"
          ? 100
          : u.methodAccess ?? defaultMethodAccess((u.role ?? "viewer") as Role),
      // contactEmail visible uniquement aux admins
      contactEmail: undefined,
    }));
  },
});

/** Met à jour le rôle d'un utilisateur. */
export const updateUserRole = mutation({
  args: {
    userId: v.id("users"),
    role: roleValidator,
  },
  handler: async (ctx, args) => {
    const actor = await getCurrentUser(ctx);
    if (!actor) throw new Error("Non authentifié.");
    if (!actor.role) throw new Error("Votre compte n'a pas de rôle assigné.");

    const target = await ctx.db.get(args.userId);
    if (!target) throw new Error("Utilisateur introuvable.");

    assertCanChangeRole(
      { role: actor.role as Role, _id: actor._id, groupId: actor.groupId },
      { role: (target.role ?? "viewer") as Role, _id: target._id, groupId: target.groupId },
      args.role as Role,
    );

    // Phase 1 — Nomination : chaque niveau nomme le niveau inférieur.
    // On trace qui a effectué le changement et on synchronise le % de
    // méthode exposé (users.methodAccess) avec la valeur par défaut du rôle.
    const newRole = args.role as Role;
    await ctx.db.patch(args.userId, {
      role: newRole,
      nominatedBy: actor._id,
      methodAccess: defaultMethodAccess(newRole),
    });
  },
});

/** Change le PIN d'un utilisateur (admin ou soi-même). */
export const resetUserPin = mutation({
  args: {
    userId: v.id("users"),
    newPin: v.string(),
  },
  handler: async (ctx, args) => {
    const actor = await getCurrentUser(ctx);
    if (!actor) throw new Error("Non authentifié.");

    const target = await ctx.db.get(args.userId);
    if (!target) throw new Error("Utilisateur introuvable.");

    if (args.newPin.length < 6) {
      throw new Error("Le PIN doit contenir au moins 6 caractères.");
    }

    // Vérification des permissions
    if (actor._id !== target._id) {
      const { canChangePin } = await import("./auth/permissions");
      const check = canChangePin(
        { role: (actor.role ?? "viewer") as Role, _id: actor._id, groupId: actor.groupId },
        { role: (target.role ?? "viewer") as Role, _id: target._id, groupId: target.groupId },
      );
      if (!check.allowed) throw new Error(check.reason ?? "Accès refusé.");
    }

    // Convex Auth stocke les credentials dans la table authAccounts.
    // On doit remplacer le secret haché.
    const Scrypt = (await import("lucia")).Scrypt;
    const newHash = await new Scrypt().hash(args.newPin);

    // Trouver le compte auth lié
    const accounts = await ctx.db
      .query("authAccounts")
      .filter((q) => q.eq(q.field("userId"), args.userId))
      .collect();

    const pinAccount = accounts.find((a) => a.provider === "pin");
    if (pinAccount) {
      await ctx.db.patch(pinAccount._id, { secret: newHash } as any);
    } else {
      throw new Error("Compte PIN introuvable. L'utilisateur doit avoir un compte PIN.");
    }
  },
});

/** Désactive (soft-delete) un utilisateur. */
export const disableUser = mutation({
  args: {
    userId: v.id("users"),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await getCurrentUser(ctx);
    if (!actor) throw new Error("Non authentifié.");
    if (!actor.role) throw new Error("Votre compte n'a pas de rôle assigné.");

    const target = await ctx.db.get(args.userId);
    if (!target) throw new Error("Utilisateur introuvable.");

    assertCanDeleteUser(
      { role: actor.role as Role, _id: actor._id, groupId: actor.groupId },
      { role: (target.role ?? "viewer") as Role, _id: target._id, groupId: target.groupId },
    );

    await ctx.db.patch(args.userId, {
      disabledAt: Date.now(),
      disabledBy: actor._id,
      disabledReason: args.reason ?? "Désactivé par administrateur",
    });

    // Révoquer les sessions actives (internal mutation)
    await ctx.scheduler.runAfter(0, internal.auth.sessions.revokeSession, {
      userId: args.userId,
    });
  },
});

/** Réactive un utilisateur désactivé. */
export const enableUser = mutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const actor = await getCurrentUser(ctx);
    if (!actor) throw new Error("Non authentifié.");
    if (!actor.role) throw new Error("Votre compte n'a pas de rôle assigné.");

    const target = await ctx.db.get(args.userId);
    if (!target) throw new Error("Utilisateur introuvable.");

    assertCanEditUser(
      { role: actor.role as Role, _id: actor._id, groupId: actor.groupId },
      { role: (target.role ?? "viewer") as Role, _id: target._id, groupId: target.groupId },
    );

    await ctx.db.patch(args.userId, {
      disabledAt: undefined,
      disabledBy: undefined,
      disabledReason: undefined,
    });
  },
});

/** Trouve un utilisateur par username. */
export const getUserByUsername = query({
  args: { username: v.string() },
  handler: async (ctx, args) => {
    const actor = await getCurrentUser(ctx);
    if (!actor) throw new Error("Non authentifié.");

    const normalized = args.username.replace(/\s+/g, "").toLowerCase();
    const user = await ctx.db
      .query("users")
      .withIndex("by_username", (q) => q.eq("username", normalized))
      .first();

    return user;
  },
});

/** Récupère les sessions du user courant. */
export const mySessions = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) return [];

    return ctx.db
      .query("sessions")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .order("desc")
      .take(20);
  },
});
