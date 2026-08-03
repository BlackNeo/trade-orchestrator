import { describe, it, expect } from "vitest";
import {
  canEditUser,
  canChangeRole,
  canDeleteUser,
  canChangePin,
  canAccessLive,
  canAccessAdmin,
  canAccessModeration,
} from "./permissions";
import { ROLE_RANK, type Role } from "../schema";

/* ============================================================
   Tests unitaires — RBAC Permissions (4 rôles)
   ============================================================ */

type MockUser = { role: Role; _id: any };

const SA: MockUser = { role: "super_admin", _id: "sa-1" };
const ADM: MockUser = { role: "admin", _id: "adm-1" };
const MOD: MockUser = { role: "moderator", _id: "mod-1" };
const VWR: MockUser = { role: "viewer", _id: "vwr-1" };

describe("ROLE_RANK — hiérarchie", () => {
  it("super_admin au sommet", () => {
    expect(ROLE_RANK.super_admin).toBeGreaterThan(ROLE_RANK.admin);
    expect(ROLE_RANK.admin).toBeGreaterThan(ROLE_RANK.moderator);
    expect(ROLE_RANK.moderator).toBeGreaterThan(ROLE_RANK.viewer);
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
