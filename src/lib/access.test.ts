import { describe, it, expect } from "vitest";
import {
  METHOD_ACCESS_BY_ROLE,
  roleMethodAccess,
  userMethodAccess,
  canAccess,
  canViewSensitive,
  canViewGod,
  canViewDetailed,
  SENSITIVE_ACCESS,
  GOD_ACCESS,
  DETAILED_ACCESS,
  PAGE_MIN_ACCESS,
} from "./access";

/* ============================================================
   Tests unitaires — Masquage UI par methodAccess (Phase 3)
   ============================================================ */

describe("METHOD_ACCESS_BY_ROLE — valeurs", () => {
  it("hiérarchie de la méthode : god 100 > super_admin 85 > master 55 > admin 40 > moderator 30 > viewer 20", () => {
    expect(METHOD_ACCESS_BY_ROLE.god).toBe(100);
    expect(METHOD_ACCESS_BY_ROLE.super_admin).toBe(85);
    expect(METHOD_ACCESS_BY_ROLE.master).toBe(55);
    expect(METHOD_ACCESS_BY_ROLE.admin).toBe(40);
    expect(METHOD_ACCESS_BY_ROLE.moderator).toBe(30);
    expect(METHOD_ACCESS_BY_ROLE.viewer).toBe(20);
  });
});

describe("userMethodAccess", () => {
  it("la valeur stockée prime sur la valeur du rôle", () => {
    expect(userMethodAccess("viewer", 40)).toBe(40);
    expect(userMethodAccess("admin", undefined)).toBe(40);
  });
  it("repli sécurisé à 20% si rôle inconnu", () => {
    expect(roleMethodAccess("ghost" as any)).toBe(20);
  });
});

describe("canViewSensitive — masquage fin (Phase 4)", () => {
  it("seuil SENSITIVE_ACCESS = 85", () => {
    expect(SENSITIVE_ACCESS).toBe(85);
  });
  it("viewer (20) / moderator (30) / admin (40) / master (55) n'y ont pas accès", () => {
    expect(canViewSensitive("viewer", undefined)).toBe(false);
    expect(canViewSensitive("moderator", undefined)).toBe(false);
    expect(canViewSensitive("admin", undefined)).toBe(false);
    expect(canViewSensitive("master", undefined)).toBe(false);
  });
  it("super_admin (85) et god (100) y ont accès", () => {
    expect(canViewSensitive("super_admin", undefined)).toBe(true);
    expect(canViewSensitive("god", undefined)).toBe(true);
  });
  it("un methodAccess stocké >= 85 prime sur un rôle faible", () => {
    expect(canViewSensitive("viewer", 85)).toBe(true);
    expect(canViewSensitive("admin", 40)).toBe(false);
  });
});

describe("canViewDetailed — métriques de performance (Phase 5)", () => {
  it("seuil DETAILED_ACCESS = 55", () => {
    expect(DETAILED_ACCESS).toBe(55);
  });
  it("viewer (20) / moderator (30) / admin (40) n'y ont pas accès", () => {
    expect(canViewDetailed("viewer", undefined)).toBe(false);
    expect(canViewDetailed("moderator", undefined)).toBe(false);
    expect(canViewDetailed("admin", undefined)).toBe(false);
  });
  it("master (55) et au-dessus y ont accès", () => {
    expect(canViewDetailed("master", undefined)).toBe(true);
    expect(canViewDetailed("super_admin", undefined)).toBe(true);
    expect(canViewDetailed("god", undefined)).toBe(true);
  });
  it("un methodAccess stocké >= 55 prime sur un rôle faible", () => {
    expect(canViewDetailed("viewer", 55)).toBe(true);
    expect(canViewDetailed("admin", 40)).toBe(false);
  });
});

describe("canViewGod — internes Constants Engine (Phase 4b)", () => {
  it("seuil GOD_ACCESS = 100", () => {
    expect(GOD_ACCESS).toBe(100);
  });
  it("seul god (100) y a accès", () => {
    expect(canViewGod("god", undefined)).toBe(true);
    expect(canViewGod("super_admin", undefined)).toBe(false);
    expect(canViewGod("master", undefined)).toBe(false);
    expect(canViewGod("admin", undefined)).toBe(false);
    expect(canViewGod("viewer", undefined)).toBe(false);
  });
  it("un methodAccess stocké à 100 prime sur un rôle faible", () => {
    expect(canViewGod("super_admin", 100)).toBe(true);
    expect(canViewGod("super_admin", 85)).toBe(false);
  });
});

describe("canAccess", () => {
  it("viewer (20) accède aux pages de niveau 20 mais pas 30+", () => {
    expect(canAccess(20, "viewer", undefined)).toBe(true);
    expect(canAccess(30, "viewer", undefined)).toBe(false);
    expect(canAccess(85, "viewer", undefined)).toBe(false);
  });
  it("admin (40) accède jusqu'à 40 mais pas aux pages master/super_admin", () => {
    expect(canAccess(40, "admin", undefined)).toBe(true);
    expect(canAccess(55, "admin", undefined)).toBe(false);
    expect(canAccess(85, "admin", undefined)).toBe(false);
  });
  it("god (100) accède à tout", () => {
    expect(canAccess(85, "god", undefined)).toBe(true);
    expect(canAccess(100, "god", undefined)).toBe(true);
  });
  it("un methodAccess stocké élevé prime sur un rôle faible", () => {
    expect(canAccess(55, "viewer", 55)).toBe(true);
  });
});

describe("PAGE_MIN_ACCESS — couverture du dashboard", () => {
  const allPages = [
    "", "strategies", "positions", "orders", "portfolio", "readme",
    "regime", "signals", "logs", "notifications", "roadmap",
    "providers", "risk", "maintenance", "copilot", "settings", "admin",
    "backtests", "analytics", "constants",
  ];
  it("toutes les pages du dashboard ont un seuil défini", () => {
    for (const p of allPages) {
      expect(typeof PAGE_MIN_ACCESS[p]).toBe("number");
    }
  });
  it("l'overview (page d'accueil) est accessible à tous", () => {
    expect(PAGE_MIN_ACCESS[""]).toBeLessThanOrEqual(20);
  });
  it("les pages sensibles (constants, backtests, analytics) exigent master+", () => {
    expect(PAGE_MIN_ACCESS.constants).toBeGreaterThanOrEqual(55);
    expect(PAGE_MIN_ACCESS.backtests).toBeGreaterThanOrEqual(55);
    expect(PAGE_MIN_ACCESS.analytics).toBeGreaterThanOrEqual(55);
  });
  it("aucun seuil au-dessus de 85 (god n'a pas de page dédiée)", () => {
    for (const p of allPages) {
      expect(PAGE_MIN_ACCESS[p]).toBeLessThanOrEqual(85);
    }
  });
});
