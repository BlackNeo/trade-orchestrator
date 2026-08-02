/**
 * Module de permissions RBAC.
 *
 * Hiérarchie : super_admin (4) > admin (3) > moderator (2) > viewer (1)
 *
 * Règles :
 * - super_admin : tout peut tout faire, jamais supprimable
 * - admin : gère tous les users sauf super_admin
 * - moderator : lecture + modération, pas de gestion de rôles
 * - viewer : lecture seule, démo uniquement
 */
import { Doc, Id } from "../_generated/dataModel";
import { ROLES, ROLE_RANK, type Role } from "../schema";

// ---- Types ----

export type PermissionCheck = {
  allowed: boolean;
  reason?: string;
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

// ---- Permission Guards ----

/**
 * Un utilisateur peut-il éditer le profil d'un autre ?
 * - super_admin peut éditer tout le monde (y compris lui-même)
 * - admin peut éditer tout le monde sauf super_admin
 * - moderator/viewer ne peuvent éditer personne d'autre
 */
export function canEditUser(
  actor: { role: Role; _id: Id<"users"> },
  target: { role: Role; _id: Id<"users"> },
): PermissionCheck {
  if (actor._id === target._id) return { allowed: true };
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
 * - super_admin peut tout changer
 * - admin peut changer admin → moderator/viewer, moderator → viewer
 * - personne ne peut promouvoir au-dessus de son propre rang
 */
export function canChangeRole(
  actor: { role: Role; _id: Id<"users"> },
  target: { role: Role; _id: Id<"users"> },
  newRole: Role,
): PermissionCheck {
  // On ne peut pas modifier le super_admin
  if (target.role === ROLES.SUPER_ADMIN && actor.role !== ROLES.SUPER_ADMIN) {
    return { allowed: false, reason: "Le super_admin ne peut être modifié que par lui-même." };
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
 * - super_admin peut tout supprimer sauf lui-même
 * - admin peut supprimer moderator/viewer/admin (pas super_admin)
 * - moderator/viewer ne peuvent rien supprimer
 */
export function canDeleteUser(
  actor: { role: Role; _id: Id<"users"> },
  target: { role: Role; _id: Id<"users"> },
): PermissionCheck {
  if (actor._id === target._id) {
    return { allowed: false, reason: "Vous ne pouvez pas supprimer votre propre compte." };
  }
  if (target.role === ROLES.SUPER_ADMIN) {
    return { allowed: false, reason: "Le compte super_admin ne peut jamais être supprimé." };
  }
  if (actor.role === ROLES.SUPER_ADMIN) return { allowed: true };
  if (actor.role === ROLES.ADMIN) return { allowed: true };
  return {
    allowed: false,
    reason: "Seuls admin et super_admin peuvent supprimer des comptes.",
  };
}

/**
 * Un utilisateur peut-il changer le PIN/mot de passe d'un autre ?
 * - super_admin peut tout
 * - admin peut changer pour moderator/viewer
 * - les autres uniquement leur propre compte
 */
export function canChangePin(
  actor: { role: Role; _id: Id<"users"> },
  target: { role: Role; _id: Id<"users"> },
): PermissionCheck {
  if (actor._id === target._id) return { allowed: true };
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

// ---- Assert helpers (throw si refusé) ----

export function assertCanEditUser(
  actor: { role: Role; _id: Id<"users"> },
  target: { role: Role; _id: Id<"users"> },
): void {
  const check = canEditUser(actor, target);
  if (!check.allowed) throw new Error(check.reason ?? "Accès refusé.");
}

export function assertCanChangeRole(
  actor: { role: Role; _id: Id<"users"> },
  target: { role: Role; _id: Id<"users"> },
  newRole: Role,
): void {
  const check = canChangeRole(actor, target, newRole);
  if (!check.allowed) throw new Error(check.reason ?? "Accès refusé.");
}

export function assertCanDeleteUser(
  actor: { role: Role; _id: Id<"users"> },
  target: { role: Role; _id: Id<"users"> },
): void {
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
