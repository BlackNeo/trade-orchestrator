import { describe, it, expect } from "vitest";
import {
  PENDING_CONFIRMATION_TTL_MS,
  CONFIRM_MIN_ACCESS,
  buildConfirmationRequest,
  isConfirmationLive,
  remainingTtlSeconds,
  canConfirmLiveOrder,
  checkCredentials,
  buildMaskedCredentials,
  type LiveOrderRequest,
} from "./liveConfirmation";
import {
  IDEMPOTENCY_DB_TTL_MS,
  isIdempotencyEntryFresh,
  computeIdempotencyExpiry,
} from "./liveConfirmationOps";

/* ============================================================
   Tests — Live Confirmation State Machine
   Couvre : TTL, permissions (master+ et god), masquage des
   credentials, calcul du TTL d'idempotence, transitions d'état.
   Cible le premier verrou de production : HMAC + confirmation
   manuelle + idempotence.
   ============================================================ */

const req: LiveOrderRequest = {
  signalId: "sig-test-123",
  provider: "binance",
  symbol: "ETH/USDT",
  side: "BUY",
  type: "MARKET",
  size: 0.1,
  price: 3000,
  leverage: 3,
  strategyId: "strat-1",
  strategyName: "Momentum BTC",
};

describe("PENDING_CONFIRMATION_TTL_MS / CONFIRM_MIN_ACCESS", () => {
  it("TTL pending = 5 min (marge pour reprise UI)", () => {
    expect(PENDING_CONFIRMATION_TTL_MS).toBe(5 * 60 * 1000);
  });

  it("Seuil minimum de méthode = 55% (= master)", () => {
    // Cohérent avec METHOD_ACCESS_BY_ROLE (master = 55)
    expect(CONFIRM_MIN_ACCESS).toBe(55);
  });
});

describe("buildConfirmationRequest", () => {
  it("statut initial = pending + TTL appliqué", () => {
    const s = buildConfirmationRequest({
      signalId: req.signalId,
      userId: "u1",
      provider: req.provider,
      request: req,
      now: 1_700_000_000_000,
    });
    expect(s.status).toBe("pending");
    expect(s.requestedAt).toBe(1_700_000_000_000);
    expect(s.expiresAt).toBe(1_700_000_000_000 + 5 * 60 * 1000);
  });

  it("idempotencyKey commence par 'stratos-' et non-vide", () => {
    const s = buildConfirmationRequest({
      signalId: req.signalId,
      userId: "u1",
      provider: req.provider,
      request: req,
    });
    expect(s.idempotencyKey).toMatch(/^stratos-/);
  });

  it("deux appels produisent deux clés différentes", () => {
    const a = buildConfirmationRequest({
      signalId: req.signalId,
      userId: "u1",
      provider: req.provider,
      request: req,
    });
    const b = buildConfirmationRequest({
      signalId: req.signalId,
      userId: "u1",
      provider: req.provider,
      request: req,
    });
    expect(a.idempotencyKey).not.toBe(b.idempotencyKey);
  });
});

describe("isConfirmationLive", () => {
  it("true si pending et expiresAt > now", () => {
    expect(
      isConfirmationLive({ status: "pending", expiresAt: Date.now() + 60_000 }),
    ).toBe(true);
  });

  it("false si status !== pending", () => {
    expect(
      isConfirmationLive({ status: "executed", expiresAt: Date.now() + 60_000 }),
    ).toBe(false);
    expect(
      isConfirmationLive({ status: "rejected", expiresAt: Date.now() + 60_000 }),
    ).toBe(false);
  });

  it("false si expiresAt <= now (TTL dépassé)", () => {
    expect(
      isConfirmationLive({ status: "pending", expiresAt: Date.now() - 1 }),
    ).toBe(false);
  });

  it("true à la limite exacte (now === expiresAt)", () => {
    const t = Date.now();
    expect(isConfirmationLive({ status: "pending", expiresAt: t }, t)).toBe(true);
  });

  it("now paramétrable pour les tests déterministes", () => {
    expect(
      isConfirmationLive(
        { status: "pending", expiresAt: 1000 },
        500,
      ),
    ).toBe(true);
    expect(
      isConfirmationLive(
        { status: "pending", expiresAt: 1000 },
        1000,
      ),
    ).toBe(true);
    expect(
      isConfirmationLive(
        { status: "pending", expiresAt: 1000 },
        1001,
      ),
    ).toBe(false);
  });
});

describe("remainingTtlSeconds", () => {
  it("retourne le delta exact (sans clock skew, via now paramétré)", () => {
    // Pas de clock skew : on passe un `now` déterministe.
    expect(remainingTtlSeconds({ expiresAt: 1_000 }, 0)).toBe(1);
    expect(remainingTtlSeconds({ expiresAt: 30_000 }, 0)).toBe(30);
    expect(
      remainingTtlSeconds({ expiresAt: 5 * 60 * 1000 }, 0),
    ).toBe(300);
  });

  it("arrondi supérieur au plafond (delta = 5min-1s)", () => {
    const now = 0;
    const expiresAt = (5 * 60 * 1000) - 1;
    // 299999 ms restants → ceil  = 300 s (arrondi supérieur utile pour UX
    // qui dit "5 min restantes" et non "4 minutes 59 secondes").
    expect(remainingTtlSeconds({ expiresAt }, now)).toBe(300);
  });

  it("retourne 0 quand expiré", () => {
    expect(remainingTtlSeconds({ expiresAt: -1 }, 0)).toBe(0);
  });

  it("clamp à 0 au lieu de négatif", () => {
    expect(remainingTtlSeconds({ expiresAt: -9_999_999 }, 0)).toBe(0);
  });

  it("now par défaut = Date.now() (cas réel)", () => {
    const before = Date.now();
    const r = remainingTtlSeconds({ expiresAt: before + 2000 });
    expect(r).toBeGreaterThanOrEqual(1);
    expect(r).toBeLessThanOrEqual(3);
  });
});

describe("canConfirmLiveOrder", () => {
  it("god peut toujours confirmer quel que soit l'accès méthode", () => {
    const r = canConfirmLiveOrder({ role: "god", methodAccess: 100 }, true);
    expect(r.allowed).toBe(true);
  });

  it("super_admin (85%) peut confirmer", () => {
    const r = canConfirmLiveOrder({ role: "super_admin" }, true);
    expect(r.allowed).toBe(true);
  });

  it("master (55%) peut confirmer (seuil minimum)", () => {
    const r = canConfirmLiveOrder({ role: "master", methodAccess: 55 }, true);
    expect(r.allowed).toBe(true);
  });

  it("admin (40%) ne peut PAS confirmer (sous le seuil 55%)", () => {
    const r = canConfirmLiveOrder({ role: "admin", methodAccess: 40 }, true);
    expect(r.allowed).toBe(false);
    expect(r.reason).toMatch(/≥\s*55%/);
  });

  it("moderator (30%) ne peut PAS confirmer", () => {
    const r = canConfirmLiveOrder({ role: "moderator", methodAccess: 30 }, true);
    expect(r.allowed).toBe(false);
  });

  it("viewer ne peut PAS confirmer (pas d'accès live)", () => {
    const r = canConfirmLiveOrder({ role: "viewer", methodAccess: 20 }, true);
    expect(r.allowed).toBe(false);
    expect(r.reason).toMatch(/viewers/i);
  });

  it("user sans role = viewer par défaut (refusé)", () => {
    const r = canConfirmLiveOrder({ methodAccess: 100 }, true);
    expect(r.allowed).toBe(false);
  });

  it("ownAccount false = refusé, même pour god (safety guardresnet)", () => {
    // Note : god reste refusé sur ownAccount=false — l'enforcement du
    // propriétaire du signal est transverse et prime sur le rôle.
    const r = canConfirmLiveOrder({ role: "god", methodAccess: 100 }, false);
    expect(r.allowed).toBe(false);
    expect(r.reason).toMatch(/titulaire/i);
  });
});

describe("checkCredentials", () => {
  it("valide des credentials minimaux (apiKey + apiSecret)", () => {
    const r = checkCredentials({
      apiKey: "abcdEFGH1234",
      apiSecret: "aBcDeFgH1234",
    });
    expect(r.ok).toBe(true);
    expect(r.errors).toHaveLength(0);
  });

  it("valide credentials OKX avec passphrase", () => {
    const r = checkCredentials({
      apiKey: "abcdEFGH1234",
      apiSecret: "aBcDeFgH1234",
      passphrase: "secret-passx",
    });
    expect(r.ok).toBe(true);
  });

  it("rejette si complètement absents", () => {
    const r = checkCredentials(null);
    expect(r.ok).toBe(false);
    expect(r.errors.length).toBeGreaterThan(0);
  });

  it("rejette si apiKey trop courte", () => {
    const r = checkCredentials({ apiKey: "ab", apiSecret: "longenough-secret" });
    expect(r.ok).toBe(false);
    expect(r.errors.join(" ")).toMatch(/API key/);
  });

  it("rejette si apiSecret trop court", () => {
    const r = checkCredentials({ apiKey: "longenough-key", apiSecret: "ab" });
    expect(r.ok).toBe(false);
    expect(r.errors.join(" ")).toMatch(/API secret/);
  });
});

describe("buildMaskedCredentials", () => {
  it("retourne un masque avec secret = ***", () => {
    const m = buildMaskedCredentials({
      apiKey: "abcdEFGH1234",
      apiSecret: "SUPER-SECRET-TOKEN",
    });
    expect(m.apiSecret).toBe("***");
  });

  it("apiKey tronquée — forme `xxxx…yyyy (N)`, longueur préservée", () => {
    const m = buildMaskedCredentials({
      apiKey: "abcdEFGH1234",
      apiSecret: "SUPER-SECRET-TOKEN",
    });
    // Format documenté de maskKey : `${k.slice(0, 4)}…${k.slice(-4)} (${k.length})`
    // → “abcd…1234 (12)”.
    expect(m.apiKey).toBe("abcd…1234 (12)");
    expect(m.apiKey).not.toBe("abcdEFGH1234");
    // Le mdp du milieu (EFGH56) ne doit jamais apparaître.
    expect(m.apiKey).not.toContain("EFGH");
  });

  it("input null → placeholder *** côté apiKey + apiSecret", () => {
    const m = buildMaskedCredentials(null);
    expect(m.apiKey).toBe("***");
    expect(m.apiSecret).toBe("***");
  });

  it("passphrase masquée si présente", () => {
    const m = buildMaskedCredentials({
      apiKey: "abcdEFGH",
      apiSecret: "secure-secret-1234",
      passphrase: "my-pass-1234",
    });
    expect(m.passphrase).toBeDefined();
    expect(m.passphrase).not.toBe("my-pass-1234");
    expect(m.passphrase).not.toContain("pass");
  });
});

// ---- Idempotency DB-level helpers (liveConfirmationOps) ----

describe("IDEMPOTENCY_DB_TTL_MS", () => {
  it("24h (le cache exchange purge plus vite que nous)", () => {
    expect(IDEMPOTENCY_DB_TTL_MS).toBe(24 * 60 * 60 * 1000);
  });
});

describe("isIdempotencyEntryFresh", () => {
  it("true si expiresAt > now", () => {
    expect(isIdempotencyEntryFresh({ expiresAt: 1000 }, 500)).toBe(true);
    expect(isIdempotencyEntryFresh({ expiresAt: 1001 }, 1000)).toBe(true);
  });

  it("false si expiresAt <= now", () => {
    expect(isIdempotencyEntryFresh({ expiresAt: 1000 }, 1000)).toBe(false);
    expect(isIdempotencyEntryFresh({ expiresAt: 1000 }, 1001)).toBe(false);
  });

  it("now paramétrable pour déterministe", () => {
    expect(isIdempotencyEntryFresh({ expiresAt: 999 }, 999)).toBe(false);
    expect(isIdempotencyEntryFresh({ expiresAt: 1000 }, 999)).toBe(true);
  });
});

describe("computeIdempotencyExpiry", () => {
  it("retourne now + TTL par défaut (24h)", () => {
    expect(computeIdempotencyExpiry(0)).toBe(IDEMPOTENCY_DB_TTL_MS);
    expect(computeIdempotencyExpiry(1000)).toBe(1000 + IDEMPOTENCY_DB_TTL_MS);
  });

  it("TTL custom pris en compte", () => {
    expect(computeIdempotencyExpiry(0, 60_000)).toBe(60_000);
  });
});

describe("Intégration state machine — transition pending → confirmed", () => {
  it("scénario complet : pending, expire, reject, expire", () => {
    const s = buildConfirmationRequest({
      signalId: req.signalId,
      userId: "u1",
      provider: req.provider,
      request: req,
      now: 1_000,
    });
    // Juste créé
    expect(s.status).toBe("pending");
    expect(isConfirmationLive(s, 1_000)).toBe(true);
    expect(remainingTtlSeconds(s, 1_000)).toBeGreaterThan(0);

    // Expiré
    expect(isConfirmationLive(s, s.expiresAt + 1)).toBe(false);
    expect(remainingTtlSeconds(s, s.expiresAt + 1)).toBe(0);
  });
});
