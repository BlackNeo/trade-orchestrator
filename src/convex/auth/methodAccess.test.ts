import { describe, it, expect } from "vitest";
import { METHOD_ACCESS_BY_ROLE, defaultMethodAccess, ROLE_RANK } from "../schema";

/* ============================================================
   Tests unitaires — Méthode d'accès par rôle (Phase 1 : masquage)
   ============================================================
   Plan de masquage v3 : viewer 20% · moderator 30% · admin 40% ·
   master 55% · super_admin 85% · god 100%.
   ============================================================ */

describe("METHOD_ACCESS_BY_ROLE — valeurs par défaut", () => {
  it("god expose 100% de la méthode", () => {
    expect(METHOD_ACCESS_BY_ROLE.god).toBe(100);
  });
  it("super_admin expose 85% (accès total sauf indicateurs finaux + copilot)", () => {
    expect(METHOD_ACCESS_BY_ROLE.super_admin).toBe(85);
  });
  it("master expose 55%", () => {
    expect(METHOD_ACCESS_BY_ROLE.master).toBe(55);
  });
  it("admin expose 40%", () => {
    expect(METHOD_ACCESS_BY_ROLE.admin).toBe(40);
  });
  it("moderator expose 30%", () => {
    expect(METHOD_ACCESS_BY_ROLE.moderator).toBe(30);
  });
  it("viewer expose 20%", () => {
    expect(METHOD_ACCESS_BY_ROLE.viewer).toBe(20);
  });
});

describe("defaultMethodAccess", () => {
  it("retourne la valeur du rôle", () => {
    expect(defaultMethodAccess("viewer")).toBe(20);
    expect(defaultMethodAccess("god")).toBe(100);
  });
  it("repli sécurisé à 20% si rôle inconnu", () => {
    expect(defaultMethodAccess("ghost" as any)).toBe(20);
  });
});

describe("cohérence rang ↔ méthode exposée", () => {
  it("plus le rang est élevé, plus la méthode exposée augmente (au sens large)", () => {
    const byRank = (Object.keys(ROLE_RANK) as (keyof typeof ROLE_RANK)[]).sort(
      (a, b) => ROLE_RANK[a] - ROLE_RANK[b],
    );
    const accesses = byRank.map((r) => METHOD_ACCESS_BY_ROLE[r]);
    // La séquence doit être non décroissante quand on monte en rang.
    for (let i = 1; i < accesses.length; i++) {
      expect(accesses[i]).toBeGreaterThanOrEqual(accesses[i - 1]);
    }
  });
});
