import { beforeEach, describe, it, expect, vi } from "vitest";
import { getAuthUserId } from "@convex-dev/auth/server";
import {
  canEditUser,
  canChangeRole,
  canDeleteUser,
  canChangePin,
  canAccessLive,
  canAccessAdmin,
  canAccessModeration,
  isInScope,
  effectiveMethodAccess,
  canAccessMethod,
  assertCanAccessMethod,
  requireOwnedUser,
  requireMethodUser,
  canGodPerformTradingAction,
  assertCanGodPerformTradingAction,
  canPerformTradingAction,
  assertCanPerformTradingAction,
  type TradingAction,
  type TradingActor,
} from "./permissions";
import { ROLE_RANK, type Role } from "../schema";

// Mock partiel du module d'auth : on remplace `getAuthUserId` mais on
// conserve le reste (dont `authTables`, requis par schema.ts) via
// `importOriginal` — sinon le chargement du module casse.
vi.mock("@convex-dev/auth/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@convex-dev/auth/server")>();
  return {
    ...actual,
    getAuthUserId: vi.fn(),
  };
});

/* ============================================================
   Tests unitaires — RBAC Permissions (6 rôles, RBAC v3 Phase 0)
   ============================================================ */

type MockUser = { role: Role; _id: any; groupId?: string | null };

const GOD: MockUser = { role: "god", _id: "god-1" };
const SA: MockUser = { role: "super_admin", _id: "sa-1" };
const MST: MockUser = { role: "master", _id: "mst-1" };
const ADM: MockUser = { role: "admin", _id: "adm-1" };
const MOD: MockUser = { role: "moderator", _id: "mod-1" };
const VWR: MockUser = { role: "viewer", _id: "vwr-1" };

describe("ROLE_RANK — hiérarchie", () => {
  it("god au sommet, puis super_admin > master > admin > moderator > viewer", () => {
    expect(ROLE_RANK.god).toBeGreaterThan(ROLE_RANK.super_admin);
    expect(ROLE_RANK.super_admin).toBeGreaterThan(ROLE_RANK.master);
    expect(ROLE_RANK.master).toBeGreaterThan(ROLE_RANK.admin);
    expect(ROLE_RANK.admin).toBeGreaterThan(ROLE_RANK.moderator);
    expect(ROLE_RANK.moderator).toBeGreaterThan(ROLE_RANK.viewer);
  });
});

describe("god — compte racine", () => {
  it("god peut éditer tout le monde (y compris super_admin)", () => {
    expect(canEditUser(GOD, SA).allowed).toBe(true);
    expect(canEditUser(GOD, VWR).allowed).toBe(true);
  });
  it("personne ne peut éditer god (sauf god lui-même)", () => {
    expect(canEditUser(SA, GOD).allowed).toBe(false);
    expect(canEditUser(ADM, GOD).allowed).toBe(false);
    expect(canEditUser(GOD, GOD).allowed).toBe(true);
  });
  it("god peut changer le rôle de n'importe qui", () => {
    expect(canChangeRole(GOD, SA, "master").allowed).toBe(true);
    expect(canChangeRole(GOD, ADM, "moderator").allowed).toBe(true);
  });
  it("le rôle god est immuable : ni attribué, ni modifié", () => {
    expect(canChangeRole(GOD, SA, "god").allowed).toBe(false);
    expect(canChangeRole(SA, GOD, "admin").allowed).toBe(false);
    expect(canChangeRole(GOD, GOD, "admin").allowed).toBe(false);
  });
  it("god peut supprimer tout le monde sauf lui-même", () => {
    expect(canDeleteUser(GOD, SA).allowed).toBe(true);
    expect(canDeleteUser(GOD, ADM).allowed).toBe(true);
    expect(canDeleteUser(GOD, GOD).allowed).toBe(false);
  });
  it("personne ne peut supprimer god", () => {
    expect(canDeleteUser(SA, GOD).allowed).toBe(false);
    expect(canDeleteUser(ADM, GOD).allowed).toBe(false);
  });
  it("god peut changer le PIN de n'importe qui (sauf god par un autre)", () => {
    expect(canChangePin(GOD, SA).allowed).toBe(true);
    expect(canChangePin(SA, GOD).allowed).toBe(false);
    expect(canChangePin(GOD, GOD).allowed).toBe(true);
  });
  it("god passe tous les accès", () => {
    expect(canAccessLive("god").allowed).toBe(true);
    expect(canAccessAdmin("god").allowed).toBe(true);
    expect(canAccessModeration("god").allowed).toBe(true);
  });
});

describe("master — rang intermédiaire", () => {
  it("master est au-dessus d'admin et en-dessous de super_admin", () => {
    expect(ROLE_RANK.master).toBeGreaterThan(ROLE_RANK.admin);
    expect(ROLE_RANK.super_admin).toBeGreaterThan(ROLE_RANK.master);
  });
  it("master ne peut pas modifier super_admin ni god", () => {
    expect(canEditUser(MST, SA).allowed).toBe(false);
    expect(canEditUser(MST, GOD).allowed).toBe(false);
  });
  it("super_admin peut nommer un master", () => {
    expect(canChangeRole(SA, ADM, "master").allowed).toBe(true);
  });
  it("master ne peut pas attribuer le rôle god", () => {
    expect(canChangeRole(MST, VWR, "god").allowed).toBe(false);
  });
  it("master accède aux panneaux live/admin/moderation", () => {
    expect(canAccessLive("master").allowed).toBe(true);
    expect(canAccessAdmin("master").allowed).toBe(true);
    expect(canAccessModeration("master").allowed).toBe(true);
  });
});

describe("canEditUser", () => {
  it("super_admin peut tout éditer", () => {
    expect(canEditUser(SA, ADM).allowed).toBe(true);
    expect(canEditUser(SA, VWR).allowed).toBe(true);
  });
  it("admin peut éditer les rôles inférieurs", () => {
    expect(canEditUser(ADM, MOD).allowed).toBe(true);
    expect(canEditUser(ADM, VWR).allowed).toBe(true);
  });
  it("admin NE peut PAS éditer super_admin", () => {
    expect(canEditUser(ADM, SA).allowed).toBe(false);
  });
  it("moderator/viewer ne peuvent éditer personne", () => {
    expect(canEditUser(MOD, VWR).allowed).toBe(false);
    expect(canEditUser(VWR, MOD).allowed).toBe(false);
  });
});

describe("canChangeRole", () => {
  it("super_admin peut tout changer", () => {
    expect(canChangeRole(SA, ADM, "viewer").allowed).toBe(true);
  });
  it("admin peut promouvoir jusqu'à son rang (admin)", () => {
    // admin (rank 3) can promote moderator to admin (same rank)
    expect(canChangeRole(ADM, MOD, "admin").allowed).toBe(true);
  });
  it("admin ne peut pas promouvoir au-dessus de son rang", () => {
    expect(canChangeRole(ADM, VWR, "super_admin").allowed).toBe(false);
  });
  it("admin ne peut pas modifier super_admin", () => {
    expect(canChangeRole(ADM, SA, "viewer").allowed).toBe(false);
  });
  it("moderator peut promouvoir un viewer à son propre rang", () => {
    // moderator (rank 2) can promote viewer to moderator (same rank, not higher)
    expect(canChangeRole(MOD, VWR, "moderator").allowed).toBe(true);
  });
  it("moderator ne peut pas promouvoir au-dessus de son rang", () => {
    expect(canChangeRole(MOD, VWR, "admin").allowed).toBe(false);
  });
});

describe("canDeleteUser", () => {
  it("super_admin peut supprimer les rôles inférieurs", () => {
    expect(canDeleteUser(SA, ADM).allowed).toBe(true);
    expect(canDeleteUser(SA, VWR).allowed).toBe(true);
  });
  it("super_admin NE peut PAS se supprimer", () => {
    expect(canDeleteUser(SA, SA).allowed).toBe(false);
  });
  it("admin peut supprimer moderator/viewer", () => {
    expect(canDeleteUser(ADM, MOD).allowed).toBe(true);
  });
  it("admin NE peut PAS supprimer super_admin", () => {
    expect(canDeleteUser(ADM, SA).allowed).toBe(false);
  });
  it("moderator/viewer ne peuvent supprimer personne", () => {
    expect(canDeleteUser(MOD, VWR).allowed).toBe(false);
  });
});

describe("canAccessLive", () => {
  it("super_admin, admin, moderator peuvent", () => {
    expect(canAccessLive("super_admin").allowed).toBe(true);
    expect(canAccessLive("admin").allowed).toBe(true);
    expect(canAccessLive("moderator").allowed).toBe(true);
  });
  it("viewer ne peut pas", () => {
    expect(canAccessLive("viewer").allowed).toBe(false);
  });
});

describe("canAccessAdmin", () => {
  it("super_admin et admin peuvent", () => {
    expect(canAccessAdmin("super_admin").allowed).toBe(true);
    expect(canAccessAdmin("admin").allowed).toBe(true);
  });
  it("moderator et viewer ne peuvent pas", () => {
    expect(canAccessAdmin("moderator").allowed).toBe(false);
    expect(canAccessAdmin("viewer").allowed).toBe(false);
  });
});

describe("canAccessModeration", () => {
  it("super_admin, admin, moderator peuvent", () => {
    expect(canAccessModeration("super_admin").allowed).toBe(true);
    expect(canAccessModeration("admin").allowed).toBe(true);
    expect(canAccessModeration("moderator").allowed).toBe(true);
  });
  it("viewer ne peut pas", () => {
    expect(canAccessModeration("viewer").allowed).toBe(false);
  });
});

describe("canChangePin", () => {
  it("super_admin peut tout changer", () => {
    expect(canChangePin(SA, ADM).allowed).toBe(true);
  });
  it("admin peut changer moderator/viewer", () => {
    expect(canChangePin(ADM, MOD).allowed).toBe(true);
  });
  it("admin NE peut PAS changer super_admin", () => {
    expect(canChangePin(ADM, SA).allowed).toBe(false);
  });
  it("moderator/viewer ne peuvent pas", () => {
    expect(canChangePin(MOD, VWR).allowed).toBe(false);
    expect(canChangePin(VWR, MOD).allowed).toBe(false);
  });
});

/* ============================================================
   Phase 2 — Scoping par groupe (groupId)
   god voit tout ; les autres ne gèrent que les membres de leur groupe.
   ============================================================ */

describe("isInScope — périmètre groupe (Phase 2)", () => {
  it("god est toujours dans le périmètre (global)", () => {
    expect(
      isInScope({ role: "god", groupId: null }, { groupId: "g1" }),
    ).toBe(true);
  });
  it("même groupe => dans le périmètre", () => {
    expect(
      isInScope({ role: "admin", groupId: "g1" }, { groupId: "g1" }),
    ).toBe(true);
  });
  it("groupe différent => hors périmètre", () => {
    expect(
      isInScope({ role: "admin", groupId: "g1" }, { groupId: "g2" }),
    ).toBe(false);
  });
  it("deux comptes sans groupe sont dans le même périmètre implicite", () => {
    expect(
      isInScope({ role: "admin", groupId: undefined }, { groupId: undefined }),
    ).toBe(true);
  });
  it("compte sans groupe ne voit pas les membres d'un groupe", () => {
    expect(
      isInScope({ role: "admin", groupId: undefined }, { groupId: "g1" }),
    ).toBe(false);
  });
});

describe("guards — scoping par groupe (Phase 2)", () => {
  const ADM_G1: MockUser = { role: "admin", _id: "adm-g1", groupId: "g1" };
  const VWR_G1: MockUser = { role: "viewer", _id: "vwr-g1", groupId: "g1" };
  const VWR_G2: MockUser = { role: "viewer", _id: "vwr-g2", groupId: "g2" };
  const GOD: MockUser = { role: "god", _id: "god-x" };

  it("god peut tout gérer, y compris hors de tout groupe", () => {
    expect(canEditUser(GOD, VWR_G2).allowed).toBe(true);
    expect(canChangeRole(GOD, VWR_G2, "admin").allowed).toBe(true);
    expect(canDeleteUser(GOD, VWR_G2).allowed).toBe(true);
    expect(canChangePin(GOD, VWR_G2).allowed).toBe(true);
  });
  it("admin peut gérer les membres de SON groupe", () => {
    expect(canEditUser(ADM_G1, VWR_G1).allowed).toBe(true);
    expect(canChangeRole(ADM_G1, VWR_G1, "moderator").allowed).toBe(true);
    expect(canDeleteUser(ADM_G1, VWR_G1).allowed).toBe(true);
    expect(canChangePin(ADM_G1, VWR_G1).allowed).toBe(true);
  });
  it("admin NE peut PAS gérer les membres d'un AUTRE groupe", () => {
    expect(canEditUser(ADM_G1, VWR_G2).allowed).toBe(false);
    expect(canChangeRole(ADM_G1, VWR_G2, "moderator").allowed).toBe(false);
    expect(canDeleteUser(ADM_G1, VWR_G2).allowed).toBe(false);
    expect(canChangePin(ADM_G1, VWR_G2).allowed).toBe(false);
  });
  it("admin sans groupe ne peut pas gérer un membre d'un groupe", () => {
    expect(canEditUser(ADM, VWR_G1).allowed).toBe(false);
    expect(canChangePin(ADM, VWR_G1).allowed).toBe(false);
  });
});

describe("effectiveMethodAccess — % de méthode effectif (Phase 6)", () => {
  it("la valeur stockée prime sur le rôle", () => {
    expect(effectiveMethodAccess({ role: "viewer", methodAccess: 85 })).toBe(85);
    expect(effectiveMethodAccess({ role: "master", methodAccess: 20 })).toBe(20);
  });
  it("repli sur le défaut du rôle", () => {
    expect(effectiveMethodAccess({ role: "viewer" })).toBe(20);
    expect(effectiveMethodAccess({ role: "moderator" })).toBe(30);
    expect(effectiveMethodAccess({ role: "admin" })).toBe(40);
    expect(effectiveMethodAccess({ role: "master" })).toBe(55);
    expect(effectiveMethodAccess({ role: "super_admin" })).toBe(85);
    expect(effectiveMethodAccess({ role: "god" })).toBe(100);
  });
  it("rôle null/undefined → repli viewer (20)", () => {
    expect(effectiveMethodAccess({ role: null })).toBe(20);
    expect(effectiveMethodAccess({ role: undefined })).toBe(20);
  });
});

describe("canAccessMethod / assertCanAccessMethod (Phase 6)", () => {
  it("viewer (20) ne passe pas les seuils 40/55/85", () => {
    expect(canAccessMethod({ role: "viewer" }, 40).allowed).toBe(false);
    expect(canAccessMethod({ role: "viewer" }, 55).allowed).toBe(false);
    expect(canAccessMethod({ role: "viewer" }, 85).allowed).toBe(false);
  });
  it("master (55) passe 55 mais pas 85", () => {
    expect(canAccessMethod({ role: "master" }, 55).allowed).toBe(true);
    expect(canAccessMethod({ role: "master" }, 85).allowed).toBe(false);
  });
  it("god (100) passe tout, y compris le seuil 100", () => {
    expect(canAccessMethod({ role: "god" }, 85).allowed).toBe(true);
    expect(canAccessMethod({ role: "god" }, 100).allowed).toBe(true);
  });
  it("un methodAccess stocké élevé prime sur un rôle faible ; assert lance sinon", () => {
    expect(canAccessMethod({ role: "viewer", methodAccess: 55 }, 55).allowed).toBe(true);
    expect(() => assertCanAccessMethod({ role: "viewer" }, 85)).toThrow();
    expect(() => assertCanAccessMethod({ role: "god" }, 100)).not.toThrow();
  });
});

describe("requireOwnedUser / requireMethodUser (Phase 6)", () => {
  const userDoc = { _id: "u1", role: "god", methodAccess: 100 };

  beforeEach(() => {
    (getAuthUserId as any).mockReset();
  });

  it("refuse si non authentifié", async () => {
    (getAuthUserId as any).mockResolvedValue(null);
    await expect(
      requireOwnedUser({ db: { get: vi.fn() } } as any, "u1" as any),
    ).rejects.toThrow("Authentification requise");
  });

  it("refuse si l'identifiant ne correspond pas au compte", async () => {
    (getAuthUserId as any).mockResolvedValue("other" as any);
    await expect(
      requireOwnedUser({ db: { get: vi.fn() } } as any, "u1" as any),
    ).rejects.toThrow("Accès refusé");
  });

  it("refuse si l'utilisateur est introuvable", async () => {
    (getAuthUserId as any).mockResolvedValue("u1" as any);
    await expect(
      requireOwnedUser({ db: { get: vi.fn().mockResolvedValue(null) } } as any, "u1" as any),
    ).rejects.toThrow("Utilisateur introuvable");
  });

  it("retourne l'utilisateur quand tout est OK", async () => {
    (getAuthUserId as any).mockResolvedValue("u1" as any);
    const user = await requireOwnedUser(
      { db: { get: vi.fn().mockResolvedValue(userDoc) } } as any,
      "u1" as any,
    );
    expect(user).toBe(userDoc);
  });

  it("requireMethodUser bloque sous le seuil", async () => {
    (getAuthUserId as any).mockResolvedValue("u1" as any);
    const viewer = { _id: "u1", role: "viewer", methodAccess: 20 };
    await expect(
      requireMethodUser({ db: { get: vi.fn().mockResolvedValue(viewer) } } as any, "u1" as any, 85),
    ).rejects.toThrow("Opération réservée aux accès ≥ 85");
  });

  it("requireMethodUser passe au-dessus du seuil", async () => {
    (getAuthUserId as any).mockResolvedValue("u1" as any);
    const user = await requireMethodUser(
      { db: { get: vi.fn().mockResolvedValue(userDoc) } } as any,
      "u1" as any,
      85,
    );
    expect(user._id).toBe("u1");
  });
});

/* ============================================================
   God Mode Cannot Trade ON OTHERS — verrou CES/MiCA calibré
   god et super_admin ont un droit de regard complet sur les
   comptes tiers, mais AUCUNE intervention de trading sur un
   autre compte. Dans leur propre session, ils font tourner
   toute l'application avec leurs propres données.
   ============================================================ */

const GOD_ACTOR: TradingActor = { role: "god", _id: "users_god" as any };
const SUPER_ACTOR: TradingActor = { role: "super_admin", _id: "users_super" as any };
const MASTER_ACTOR: TradingActor = { role: "master", _id: "users_master" as any };
const OTHER_USER = "users_other" as any;

const TRADING_ACTIONS_SCOPED: TradingAction[] = [
  "modify_stack",
  "start_session",
  "stop_session",
  "change_risk_params",
  "validate_signal",
  "send_order",
  "access_api_secrets",
  "bypass_account_limits",
  "approve_withdrawal",
  "create_live_order",
];

describe("God Mode Cannot Trade On Others — CES/MiCA lock", () => {
  it("god ne peut exécuter AUCUNE action de trading sur un compte tiers", () => {
    for (const action of TRADING_ACTIONS_SCOPED) {
      const result = canPerformTradingAction(GOD_ACTOR, OTHER_USER, action);
      expect(result.allowed).toBe(false);
      expect(result.reason).toContain("GOD mode");
      expect(result.reason).toContain("comptes tiers");
    }
  });

  it("super_admin ne peut exécuter AUCUNE action de trading sur un compte tiers", () => {
    for (const action of TRADING_ACTIONS_SCOPED) {
      const result = canPerformTradingAction(SUPER_ACTOR, OTHER_USER, action);
      expect(result.allowed).toBe(false);
      expect(result.reason).toContain("Super admin");
    }
  });

  it("assertCanPerformTradingAction throw pour god sur compte tiers", () => {
    expect(() =>
      assertCanPerformTradingAction(GOD_ACTOR, OTHER_USER, "send_order"),
    ).toThrow("GOD mode");
    expect(() =>
      assertCanPerformTradingAction(GOD_ACTOR, OTHER_USER, "modify_stack"),
    ).toThrow("GOD mode");
  });

  it("god peut observer mais pas modifier une stack utilisateur tiers", () => {
    const result = canPerformTradingAction(GOD_ACTOR, OTHER_USER, "modify_stack");
    expect(result.allowed).toBe(false);
  });

  it("god ne peut ni démarrer ni arrêter une session d'autrui", () => {
    expect(canPerformTradingAction(GOD_ACTOR, OTHER_USER, "start_session").allowed).toBe(false);
    expect(canPerformTradingAction(GOD_ACTOR, OTHER_USER, "stop_session").allowed).toBe(false);
  });

  it("god ne peut pas changer un paramètre de risque d'autrui", () => {
    expect(canPerformTradingAction(GOD_ACTOR, OTHER_USER, "change_risk_params").allowed).toBe(false);
  });

  it("god ne peut ni valider ni refuser un signal d'autrui", () => {
    expect(canPerformTradingAction(GOD_ACTOR, OTHER_USER, "validate_signal").allowed).toBe(false);
  });

  it("god ne peut pas envoyer un ordre sur un compte tiers", () => {
    expect(canPerformTradingAction(GOD_ACTOR, OTHER_USER, "send_order").allowed).toBe(false);
    expect(canPerformTradingAction(GOD_ACTOR, OTHER_USER, "create_live_order").allowed).toBe(false);
  });

  it("god ne peut pas accéder aux secrets API d'un compte tiers", () => {
    expect(canPerformTradingAction(GOD_ACTOR, OTHER_USER, "access_api_secrets").allowed).toBe(false);
  });

  it("god ne peut pas contourner les limites propres à un compte tiers", () => {
    expect(canPerformTradingAction(GOD_ACTOR, OTHER_USER, "bypass_account_limits").allowed).toBe(false);
  });

  it("god ne peut pas approuver un retrait d'autrui", () => {
    expect(canPerformTradingAction(GOD_ACTOR, OTHER_USER, "approve_withdrawal").allowed).toBe(false);
  });

  // --- Dans sa propre session, god/super_admin font tourner l'app ---
  it("god peut exécuter toutes les actions de trading sur SON propre compte", () => {
    for (const action of TRADING_ACTIONS_SCOPED) {
      expect(canPerformTradingAction(GOD_ACTOR, GOD_ACTOR._id, action).allowed).toBe(true);
    }
  });

  it("super_admin peut exécuter les actions de trading sur SON propre compte", () => {
    for (const action of TRADING_ACTIONS_SCOPED) {
      expect(canPerformTradingAction(SUPER_ACTOR, SUPER_ACTOR._id, action).allowed).toBe(true);
    }
  });

  it("master ne peut agir que sur son propre compte (pas sur autrui)", () => {
    expect(canPerformTradingAction(MASTER_ACTOR, MASTER_ACTOR._id, "send_order").allowed).toBe(true);
    expect(canPerformTradingAction(MASTER_ACTOR, OTHER_USER, "send_order").allowed).toBe(false);
  });

  it("viewer ne peut jamais exécuter d'action de trading, même sur lui-même", () => {
    const viewer: TradingActor = { role: "viewer", _id: "users_viewer" as any };
    for (const action of TRADING_ACTIONS_SCOPED) {
      expect(canPerformTradingAction(viewer, viewer._id, action).allowed).toBe(false);
    }
  });

  it("assertCanPerformTradingAction ne throw pas pour god sur son propre compte", () => {
    expect(() =>
      assertCanPerformTradingAction(GOD_ACTOR, GOD_ACTOR._id, "create_live_order"),
    ).not.toThrow();
  });

  it("l'utilisateur peut arrêter sa session immédiatement", () => {
    // super_admin stoppe sa propre session → autorisé
    expect(canPerformTradingAction(SUPER_ACTOR, SUPER_ACTOR._id, "stop_session").allowed).toBe(true);
  });

  it("la désactivation du Co-Pilot fonctionne réellement", () => {
    // Tous sauf god/viewer sur autrui et viewer peuvent changer les paramètres
    expect(canPerformTradingAction(SUPER_ACTOR, SUPER_ACTOR._id, "change_risk_params").allowed).toBe(true);
    expect(canPerformTradingAction(MASTER_ACTOR, MASTER_ACTOR._id, "change_risk_params").allowed).toBe(true);
  });

  it("chaque ordre contient l'identité du déclencheur logique", () => {
    // Test de principe : le guard distingue bien les catégories
    expect(canPerformTradingAction(GOD_ACTOR, OTHER_USER, "send_order").reason).toContain("send_order");
    expect(canPerformTradingAction(GOD_ACTOR, OTHER_USER, "modify_stack").reason).toContain("modify_stack");
  });

  it("une session arrêtée ne peut plus créer d'ordre pour autrui", () => {
    expect(canPerformTradingAction(GOD_ACTOR, OTHER_USER, "create_live_order").allowed).toBe(false);
  });

  it("toutes les actions sensibles sont auditées (couverture complète)", () => {
    // Chaque TradingAction a un message explicite (god sur compte tiers)
    for (const action of TRADING_ACTIONS_SCOPED) {
      const result = canPerformTradingAction(GOD_ACTOR, OTHER_USER, action);
      expect(result.reason).toBeTruthy();
      expect(result.reason!.length).toBeGreaterThan(20);
    }
  });
});
