import { describe, it, expect } from "vitest";
import {
  canEditUser,
  canChangeRole,
  canDeleteUser,
  canChangePin,
  canAccessLive,
  canAccessAdmin,
  canAccessModeration,
  isInScope,
} from "./permissions";
import { ROLE_RANK, type Role } from "../schema";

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
