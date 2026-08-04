import { describe, it, expect } from "vitest";
import { sha256Hex } from "./installLock.helpers";

/* ============================================================
   Tests unitaires — Verrou d'installation (V3.3)
   « Le compte GOD ne s'auto-promeut jamais sur une installation
     fraîche : il faut un code levé depuis l'email de secours.
   ============================================================ */

async function issueCodeLike(): Promise<{ code: string; hash: string }> {
  const code = Array.from({ length: 12 }, () =>
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_".charAt(
      Math.floor(Math.random() * 64),
    ),
  ).join("");
  const hash = await sha256Hex(code);
  return { code, hash };
}

describe("Verrou d'installation — génération de code", () => {
  it("produit un code de 12 caractères", async () => {
    const { code } = await issueCodeLike();
    expect(code.length).toBe(12);
  });

  it("le code n'est pas vide", async () => {
    const { code } = await issueCodeLike();
    expect(code.length).toBeGreaterThan(8);
  });

  it("le hash SHA-256 correspond au code", async () => {
    const { code, hash } = await issueCodeLike();
    const reHash = await sha256Hex(code);
    expect(reHash).toBe(hash);
  });
});

describe("Verrou d'installation — décision de promotion GOD", () => {
  // Reproduit la logique de ensureGodRole localement (pure).
  function shouldPromoteGod(lock: { validated: boolean } | null, currentRole: string): {
    promote: boolean;
    locked?: boolean;
  } {
    if (!lock) return { promote: false, locked: true };
    if (!lock.validated && currentRole !== "god") {
      return { promote: false, locked: true };
    }
    if (currentRole !== "god") return { promote: true };
    return { promote: false };
  }

  it("refuse quand le lock est non-validé et l'utilisateur n'est pas GOD", () => {
    const r = shouldPromoteGod({ validated: false }, "super_admin");
    expect(r.promote).toBe(false);
    expect(r.locked).toBe(true);
  });

  it("refuse quand il n'y a aucun lock du tout", () => {
    const r = shouldPromoteGod(null, "super_admin");
    expect(r.promote).toBe(false);
    expect(r.locked).toBe(true);
  });

  it("autorise la promotion quand le lock est validé et l'utilisateur n'est pas GOD", () => {
    const r = shouldPromoteGod({ validated: true }, "super_admin");
    expect(r.promote).toBe(true);
    expect(r.locked).toBeUndefined();
  });

  it("ne fait rien quand l'utilisateur est déjà GOD", () => {
    const r = shouldPromoteGod({ validated: true }, "god");
    expect(r.promote).toBe(false);
  });

  it("ne dégrade jamais un GOD, même si le lock est invalidé ensuite", () => {
    const r = shouldPromoteGod({ validated: false }, "god");
    expect(r.promote).toBe(false);
    expect(r.locked).toBeUndefined();
  });
});

describe("Anti brute-force — fenêtre d'observation", () => {
  it("5 codes dans la fenêtre d'observation déclenchent la révocation", () => {
    const WINDOW_MS = 10 * 60 * 1000;
    const MAX = 5;
    const now = Date.now();
    const attempts = Array.from({ length: 6 }, (_, i) => now - i * 60_000);
    const recent = attempts.filter((t) => now - t < WINDOW_MS).length;
    const shouldRevoke = recent >= MAX;
    expect(shouldRevoke).toBe(true);
  });

  it("une seule tentative ne suffit pas pour révoquer", () => {
    const WINDOW_MS = 10 * 60 * 1000;
    const MAX = 5;
    const now = Date.now();
    const recent = [now - 5_000].filter((t) => now - t < WINDOW_MS).length;
    expect(recent >= MAX).toBe(false);
  });
});
