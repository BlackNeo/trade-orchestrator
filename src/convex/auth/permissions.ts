/**
 * Module de permissions RBAC.
 *
 * Hiérarchie (RBAC v3, Phase 0) :
 *   god (8) > super_admin (7) > master (6) > admin (5) > moderator (4) > viewer (3)
 *
 * Règles :
 * - god : compte racine (username "admin"), pouvoir global, jamais modifiable/supprimable
 * - super_admin : tout dans son périmètre, jamais supprimable (sauf par god)
 * - master / admin / moderator / viewer : gérés dans les phases suivantes (scoping groupe)
 *
 * Phase 0 : on ajoute god + master au modèle sans changer la sémantique
 * des 4 rôles existants (les tests existants restent verts).
 *
 * Phase 2 — Scoping par groupe : chaque sujet porte un `groupId` optionnel.
 * - god voit tout (périmètre global, jamais restreint par un groupe).
 * - Tous les autres rôles ne peuvent gérer que les membres de leur propre
 *   groupe (groupId identique). Deux sujets sans groupe sont considérés
 *   dans le même périmètre implicite "sans groupe" (comportement
 *   mono-tenant historique conservé tant qu'aucun groupe n'est configuré).
 */
import { getAuthUserId } from "@convex-dev/auth/server";
import type { QueryCtx, MutationCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import { defaultMethodAccess, ROLES, ROLE_RANK, type Role } from "../schema";

// ---- Types ----

export type PermissionCheck = {
  allowed: boolean;
  reason?: string;
};

/** Sujet RBAC : rôle + identité + groupe optionnel (scoping Phase 2). */
export type ScopeSubject = {
  role: Role;
  _id: Id<"users">;
  groupId?: string | null;
};

// ---- Helpers ----

/** Vérifie que actor a un rang >= required. */
function hasMinRank(actor: Role, required: Role): boolean {
  return ROLE_RANK[actor] >= ROLE_RANK[required];
}

/** Vérifie que actor a un rang > target (strictement supérieur). */
function hasHigherRank(actor: Role, target: Role): boolean {
  return ROLE_RANK[actor] > ROLE_RANK[target];
}

/**
 * Le target est-il dans le périmètre de l'acteur ?
 * - god : oui, toujours (périmètre global).
 * - sinon : uniquement si les deux partagent le même groupe
 *   (null/undefined normalisés — deux "sans groupe" sont dans le même périmètre).
 */
export function isInScope(
  actor: { role: Role; groupId?: string | null },
  target: { groupId?: string | null },
): boolean {
  if (actor.role === ROLES.GOD) return true;
  return (actor.groupId ?? null) === (target.groupId ?? null);
}

/** Refus de périmètre si le target est hors groupe (null si dans le périmètre). */
function scopeCheck(actor: ScopeSubject, target: { groupId?: string | null }): PermissionCheck | null {
  if (!isInScope(actor, target)) {
    return {
      allowed: false,
      reason: "Hors de votre périmètre : cet utilisateur appartient à un autre groupe.",
    };
  }
  return null;
}

// ---- Permission Guards ----

/**
 * Un utilisateur peut-il éditer le profil d'un autre ?
 * - god peut éditer tout le monde (sauf changer le rôle god lui-même)
 * - super_admin peut éditer tout le monde (y compris lui-même)
 * - admin peut éditer tout le monde sauf super_admin et god
 * - moderator/viewer ne peuvent éditer personne d'autre
 * - Phase 2 : sauf god, on ne peut éditer que les membres de son groupe
 */
export function canEditUser(
  actor: ScopeSubject,
  target: ScopeSubject,
): PermissionCheck {
  if (actor._id === target._id) return { allowed: true };
  const out = scopeCheck(actor, target);
  if (out) return out;
  if (target.role === ROLES.GOD && actor.role !== ROLES.GOD) {
    return {
      allowed: false,
      reason: "Le compte god (admin) ne peut être modifié que par lui-même.",
    };
  }
  if (actor.role === ROLES.GOD) return { allowed: true };
  if (actor.role === ROLES.SUPER_ADMIN) return { allowed: true };
  if (actor.role === ROLES.ADMIN && target.role !== ROLES.SUPER_ADMIN)
    return { allowed: true };
  return {
    allowed: false,
    reason: "Seuls admin et super_admin peuvent modifier d'autres utilisateurs.",
  };
}

/**
 * Un utilisateur peut-il changer le rôle d'un autre ?
 * - god peut tout changer sauf le rôle god (immuable, réservé au compte 0 "admin")
 * - super_admin peut tout changer sauf god
 * - admin peut changer admin → moderator/viewer, moderator → viewer
 * - personne ne peut promouvoir au-dessus de son propre rang
 * - Phase 2 : sauf god, on ne peut changer le rôle que des membres de son groupe
 */
export function canChangeRole(
  actor: ScopeSubject,
  target: ScopeSubject,
  newRole: Role,
): PermissionCheck {
  // Le rôle god est immuable et jamais attribuable (réservé au bootstrap "admin")
  if (target.role === ROLES.GOD) {
    return { allowed: false, reason: "Le rôle god est immuable (compte 0 \"admin\")." };
  }
  if (newRole === ROLES.GOD) {
    return { allowed: false, reason: "Le rôle god ne peut être attribué que par le bootstrap." };
  }
  // Phase 2 : périmètre groupe (god passe toujours)
  const out = scopeCheck(actor, target);
  if (out) return out;
  // On ne peut pas modifier le super_admin (sauf god)
  if (target.role === ROLES.SUPER_ADMIN && actor.role !== ROLES.SUPER_ADMIN && actor.role !== ROLES.GOD) {
    return { allowed: false, reason: "Le super_admin ne peut être modifié que par lui-même ou par god." };
  }
  // On ne peut pas promouvoir au-dessus de son propre rang
  if (!hasMinRank(actor.role, newRole)) {
    return {
      allowed: false,
      reason: `Vous ne pouvez pas attribuer un rôle supérieur au vôtre (${actor.role}).`,
    };
  }
  // On ne peut pas rétrograder quelqu'un de rang supérieur
  if (!hasMinRank(actor.role, target.role)) {
    return {
      allowed: false,
      reason: `Vous ne pouvez pas modifier un utilisateur de rang supérieur (${target.role}).`,
    };
  }
  return { allowed: true };
}

/**
 * Un utilisateur peut-il supprimer/désactiver un autre ?
 * - god ne peut jamais être supprimé (compte perpétuel)
 * - god peut tout supprimer sauf lui-même et god
 * - super_admin peut tout supprimer sauf lui-même et god
 * - admin peut supprimer moderator/viewer/admin (pas super_admin ni god)
 * - moderator/viewer ne peuvent rien supprimer
 * - Phase 2 : sauf god, on ne peut supprimer que les membres de son groupe
 */
export function canDeleteUser(
  actor: ScopeSubject,
  target: ScopeSubject,
): PermissionCheck {
  if (actor._id === target._id) {
    return { allowed: false, reason: "Vous ne pouvez pas supprimer votre propre compte." };
  }
  if (target.role === ROLES.GOD) {
    return { allowed: false, reason: "Le compte god (admin) est perpétuel et ne peut jamais être supprimé." };
  }
  // Phase 2 : périmètre groupe (god passe toujours)
  const out = scopeCheck(actor, target);
  if (out) return out;
  if (target.role === ROLES.SUPER_ADMIN && actor.role !== ROLES.GOD) {
    return { allowed: false, reason: "Le compte super_admin ne peut jamais être supprimé." };
  }
  if (actor.role === ROLES.GOD) return { allowed: true };
  if (actor.role === ROLES.SUPER_ADMIN) return { allowed: true };
  if (actor.role === ROLES.ADMIN) return { allowed: true };
  return {
    allowed: false,
    reason: "Seuls admin, super_admin et god peuvent supprimer des comptes.",
  };
}

/**
 * Un utilisateur peut-il changer le PIN/mot de passe d'un autre ?
 * - god peut tout changer (sauf le PIN de god par un autre que god)
 * - super_admin peut tout changer sauf god
 * - admin peut changer pour moderator/viewer
 * - les autres uniquement leur propre compte
 * - Phase 2 : sauf god, on ne peut changer le PIN que des membres de son groupe
 */
export function canChangePin(
  actor: ScopeSubject,
  target: ScopeSubject,
): PermissionCheck {
  if (actor._id === target._id) return { allowed: true };
  const out = scopeCheck(actor, target);
  if (out) return out;
  if (target.role === ROLES.GOD && actor.role !== ROLES.GOD) {
    return { allowed: false, reason: "Le PIN du compte god ne peut être changé que par lui-même." };
  }
  if (actor.role === ROLES.GOD) return { allowed: true };
  if (actor.role === ROLES.SUPER_ADMIN) return { allowed: true };
  if (actor.role === ROLES.ADMIN && target.role !== ROLES.SUPER_ADMIN)
    return { allowed: true };
  return {
    allowed: false,
    reason: "Vous ne pouvez changer que votre propre PIN.",
  };
}

/**
 * Un utilisateur peut-il accéder au mode live (ordres réels) ?
 * - super_admin, admin : oui
 * - moderator : oui
 * - viewer : non (démo seulement)
 */
export function canAccessLive(role: Role): PermissionCheck {
  if (role === ROLES.VIEWER) {
    return {
      allowed: false,
      reason: "Les viewers sont limités au mode démo. Contactez un admin pour obtenir un accès live.",
    };
  }
  return { allowed: true };
}

/**
 * Un utilisateur peut-il accéder au panneau d'administration ?
 * - super_admin, admin : oui
 * - moderator, viewer : non
 */
export function canAccessAdmin(role: Role): PermissionCheck {
  if (!hasMinRank(role, ROLES.ADMIN)) {
    return {
      allowed: false,
      reason: "Accès réservé aux administrateurs.",
    };
  }
  return { allowed: true };
}

/**
 * Un utilisateur peut-il voir/modérer les données d'autres utilisateurs ?
 * - super_admin, admin, moderator : oui
 * - viewer : non
 */
export function canAccessModeration(role: Role): PermissionCheck {
  if (role === ROLES.VIEWER) {
    return {
      allowed: false,
      reason: "Accès réservé aux modérateurs et administrateurs.",
    };
  }
  return { allowed: true };
}

// ---- Method access (Phase 6 — guards backend) ----

/**
 * % de méthode effectif d'un utilisateur : la valeur stockée
 * (`users.methodAccess`) prime, sinon repli sur le défaut du rôle.
 * Miroir serveur de `userMethodAccess` (src/lib/access.ts).
 * `role` est optionnel (champ nullable sur le doc users).
 */
export function effectiveMethodAccess(user: {
  role?: Role | null;
  methodAccess?: number | null;
}): number {
  return typeof user.methodAccess === "number"
    ? user.methodAccess
    : defaultMethodAccess(user.role ?? ROLES.VIEWER);
}

/** L'utilisateur a-t-il accès à un niveau de méthode donné ? */
export function canAccessMethod(
  user: { role?: Role | null; methodAccess?: number | null },
  required: number,
): PermissionCheck {
  if (effectiveMethodAccess(user) >= required) return { allowed: true };
  return {
    allowed: false,
    reason: `Opération réservée aux accès ≥ ${required}% de la méthode (accès actuel : ${effectiveMethodAccess(user)}%).`,
  };
}

export function assertCanAccessMethod(
  user: { role?: Role | null; methodAccess?: number | null },
  required: number,
): void {
  const check = canAccessMethod(user, required);
  if (!check.allowed) throw new Error(check.reason ?? "Accès refusé.");
}

/**
 * Charge l'utilisateur authentifié et vérifie qu'il est bien le propriétaire
 * de `userId` (anti fuite cross-compte sur les endpoints à identité explicite).
 *
 * NB : réservé aux queries/mutations — les actions n'ont pas d'accès direct
 * `ctx.db` ; elles passent par `ctx.runQuery` (voir runBacktestAction).
 */
export async function requireOwnedUser(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
): Promise<Doc<"users">> {
  const authUserId = await getAuthUserId(ctx);
  if (authUserId === null) {
    throw new Error("Authentification requise.");
  }
  if (authUserId !== userId) {
    throw new Error("Accès refusé : cet identifiant ne correspond pas à votre compte.");
  }
  const user = await ctx.db.get(userId);
  if (!user) throw new Error("Utilisateur introuvable.");
  return user;
}

/** `requireOwnedUser` + vérification du seuil methodAccess. */
export async function requireMethodUser(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  required: number,
): Promise<Doc<"users">> {
  const user = await requireOwnedUser(ctx, userId);
  assertCanAccessMethod(user, required);
  return user;
}

// ---- Assert helpers (throw si refusé) ----

export function assertCanEditUser(actor: ScopeSubject, target: ScopeSubject): void {
  const check = canEditUser(actor, target);
  if (!check.allowed) throw new Error(check.reason ?? "Accès refusé.");
}

export function assertCanChangeRole(actor: ScopeSubject, target: ScopeSubject, newRole: Role): void {
  const check = canChangeRole(actor, target, newRole);
  if (!check.allowed) throw new Error(check.reason ?? "Accès refusé.");
}

export function assertCanDeleteUser(actor: ScopeSubject, target: ScopeSubject): void {
  const check = canDeleteUser(actor, target);
  if (!check.allowed) throw new Error(check.reason ?? "Accès refusé.");
}

export function assertCanAccessLive(role: Role): void {
  const check = canAccessLive(role);
  if (!check.allowed) throw new Error(check.reason ?? "Accès refusé.");
}

export function assertCanAccessAdmin(role: Role): void {
  const check = canAccessAdmin(role);
  if (!check.allowed) throw new Error(check.reason ?? "Accès refusé.");
}

// ================================================================
// TRADING ACTION GUARD — verrou de sécurité CES/MiCA
//
// Calibration V3.4 :
// - Chaque action de trading (ordres, sessions, risque, signaux, stack)
//   est SCOPÉE AU COMPTE : on ne peut l'exécuter que sur SA PROPRE
//   session/compte (actor._id === targetUserId).
// - god et super_admin gardent un droit de regard complet (queries,
//   oversight, audit) sur tous les comptes, mais AUCUNE intervention
//   de trading sur un compte tiers — même si l'interface est manipulée.
// - Dans leur propre session, god et super_admin font tourner toute
//   l'application avec leurs propres données (démo, testnet, live).
// - viewer → démo uniquement.
// Ce guard doit être appelé en préfixe de chaque mutation/action
// sensible prenant un `userId` (ordres, signaux, paramètres de risque).
// ================================================================

/** Catégories d'actions de trading sensibles. */
export type TradingAction =
  | "modify_stack"
  | "start_session"
  | "stop_session"
  | "change_risk_params"
  | "validate_signal"
  | "send_order"
  | "access_api_secrets"
  | "bypass_account_limits"
  | "approve_withdrawal"
  | "create_live_order";

/** Acteur d'une action de trading : rôle + identité du compte authentifié. */
export type TradingActor = {
  role: Role;
  _id: Id<"users">;
};

/**
 * Vérifie si un acteur peut exécuter une action de trading sur le
 * compte `targetUserId`.
 * - viewer → toujours refusé (démo seule).
 * - god / super_admin → autorisé UNIQUEMENT sur leur propre compte
 *   (droit de regard sur les comptes tiers, jamais d'intervention).
 * - master/admin/moderator → autorisé uniquement sur leur propre compte.
 */
export function canPerformTradingAction(
  actor: TradingActor,
  targetUserId: Id<"users">,
  action: TradingAction,
): PermissionCheck {
  if (actor.role === ROLES.VIEWER) {
    return {
      allowed: false,
      reason: `Les viewers sont limités au mode démo — l'action "${action}" requiert un compte live.`,
    };
  }
  if (actor._id !== targetUserId) {
    if (actor.role === ROLES.GOD || actor.role === ROLES.SUPER_ADMIN) {
      return {
        allowed: false,
        reason: `${actor.role === ROLES.GOD ? "GOD mode" : "Super admin"} : droit de regard uniquement sur les comptes tiers — l'action "${action}" sur un autre compte est interdite (CES/MiCA).`,
      };
    }
    return {
      allowed: false,
      reason: `Accès refusé : vous ne pouvez exécuter une action de trading que sur votre propre compte ("${action}").`,
    };
  }
  return { allowed: true };
}

/** Assert throw si refusé. */
export function assertCanPerformTradingAction(
  actor: TradingActor,
  targetUserId: Id<"users">,
  action: TradingAction,
): void {
  const check = canPerformTradingAction(actor, targetUserId, action);
  if (!check.allowed) throw new Error(check.reason ?? "Action de trading refusée.");
}

/**
 * Alias conservé (rétrocompat) : un rôle peut-il exécuter une action
 * de trading sur SON PROPRE compte ?
 * - god / super_admin / master / admin / moderator → oui
 * - viewer → non (démo seule)
 */
export function canGodPerformTradingAction(role: Role, action: TradingAction): PermissionCheck {
  if (role === ROLES.VIEWER) {
    return {
      allowed: false,
      reason: `Les viewers sont limités au mode démo — l'action "${action}" requiert un compte live.`,
    };
  }
  return { allowed: true };
}

/** Assert throw si refusé (forme conservée). */
export function assertCanGodPerformTradingAction(role: Role, action: TradingAction): void {
  const check = canGodPerformTradingAction(role, action);
  if (!check.allowed) throw new Error(check.reason ?? "Action de trading refusée.");
}
