import { describe, it, expect, beforeEach } from "vitest";
import {
  executePaper,
  validateOrderBasic,
  calculatePositionSize,
  generateIdempotencyKey,
  checkIdempotency,
  _resetIdempotencyCache,
  signBinanceOrder,
  signOkxOrder,
  validateCredentials,
  maskCredentials,
  containsSecret,
  assertNoSecretLeak,
  type ExecOrder,
} from "./executor";

/* ============================================================
   Tests unitaires — Order Executor
   Couvre : validation, sizing, paper execution, idempotency,
   HMAC signing (Binance + OKX known vectors), credential
   redaction + non-leak guards.
   ============================================================ */

const baseOrder: ExecOrder = {
  strategyId: "test-strat-1",
  symbol: "ETH/USDT",
  side: "BUY",
  type: "MARKET",
  size: 0.1,
  price: 3000,
  leverage: 3,
};

describe("validateOrderBasic", () => {
  it("accepte un ordre MARKET valide", () => {
    const r = validateOrderBasic(baseOrder);
    expect(r.valid).toBe(true);
  });

  it("rejette taille ≤ 0", () => {
    const r = validateOrderBasic({ ...baseOrder, size: 0 });
    expect(r.valid).toBe(false);
    expect(r.error).toContain("Taille");
  });

  it("rejette prix ≤ 0", () => {
    const r = validateOrderBasic({ ...baseOrder, price: 0 });
    expect(r.valid).toBe(false);
    expect(r.error).toContain("Prix");
  });

  it("rejette levier hors bornes", () => {
    expect(validateOrderBasic({ ...baseOrder, leverage: 0 }).valid).toBe(false);
    expect(validateOrderBasic({ ...baseOrder, leverage: 126 }).valid).toBe(false);
  });

  it("rejette symbole vide", () => {
    const r = validateOrderBasic({ ...baseOrder, symbol: "" });
    expect(r.valid).toBe(false);
    expect(r.error).toContain("Paire");
  });

  it("exige stopPrice pour les ordres STOP", () => {
    const r = validateOrderBasic({ ...baseOrder, type: "STOP", stopPrice: undefined });
    expect(r.valid).toBe(false);
    expect(r.error).toContain("Stop price");
  });

  it("accepte levier 1 (min)", () => {
    expect(validateOrderBasic({ ...baseOrder, leverage: 1 }).valid).toBe(true);
  });

  it("accepte levier 125 (max)", () => {
    expect(validateOrderBasic({ ...baseOrder, leverage: 125 }).valid).toBe(true);
  });
});

describe("calculatePositionSize", () => {
  it("calcule la taille selon le risque", () => {
    // capital=10000, risk=2%, entry=3000, stop=2900 => riskAmount=200, riskPerUnit=100, size=2
    const size = calculatePositionSize(10000, 2, 3000, 2900);
    expect(size).toBeGreaterThan(0);
    expect(size).toBeLessThanOrEqual(5);
  });

  it("retourne 0 si stop == entry", () => {
    const size = calculatePositionSize(10000, 2, 3000, 3000);
    expect(size).toBe(0);
  });

  it("retourne 0 si capital insuffisant", () => {
    const size = calculatePositionSize(1, 1, 3000, 2900);
    // 1 * 0.01 = 0.01 risk amount, / 100 = 0.0001, floor = 0
    expect(size).toBe(0);
  });

  it("taille proportionnelle au capital", () => {
    const s1 = calculatePositionSize(5000, 2, 3000, 2900);
    const s2 = calculatePositionSize(10000, 2, 3000, 2900);
    expect(s2).toBeGreaterThanOrEqual(s1);
  });
});

describe("executePaper", () => {
  it("retourne un résultat rempli pour MARKET", () => {
    const result = executePaper(baseOrder);
    expect(result.status).toBe("filled");
    expect(result.fillQty).toBe(baseOrder.size);
    expect(result.fillPrice).toBeGreaterThan(0);
    expect(result.latencyMs).toBeGreaterThan(0);
    expect(result.orderId).toMatch(/^paper-/);
  });

  it("retourne open pour LIMIT", () => {
    const result = executePaper({ ...baseOrder, type: "LIMIT" });
    expect(result.status).toBe("open");
  });

  it("applique un slippage réaliste", () => {
    const result = executePaper({ ...baseOrder, side: "BUY" });
    // Le slippage d'achat doit être positif (prix d'achat > prix demandé)
    expect(result.slippage).toBeGreaterThan(0);
    expect(result.fillPrice).toBeGreaterThan(baseOrder.price);
  });

  it("produit un orderId unique à chaque appel", () => {
    const r1 = executePaper(baseOrder);
    const r2 = executePaper(baseOrder);
    expect(r1.orderId).not.toBe(r2.orderId);
  });
});

describe("Idempotency", () => {
  beforeEach(() => {
    _resetIdempotencyCache();
  });

  it("generateIdempotencyKey produit une clé unique", () => {
    const k1 = generateIdempotencyKey();
    const k2 = generateIdempotencyKey();
    expect(k1).not.toBe(k2);
    expect(k1).toMatch(/^stratos-/);
  });

  it("checkIdempotency retourne null pour clé inconnue", () => {
    const result = checkIdempotency("inconnue");
    expect(result).toBeNull();
  });

  it("checkIdempotency retourne null pour clé inconnue après nettoyage", () => {
    _resetIdempotencyCache();
    expect(checkIdempotency("jamais-vue")).toBeNull();
  });

  it("generateIdempotencyKey est déterministe en format", () => {
    for (let i = 0; i < 10; i++) {
      expect(generateIdempotencyKey()).toMatch(/^stratos-/);
    }
  });
});

// ---- HMAC signing (P0 production) ----

describe("signBinanceOrder", () => {
  it("produit une signature hex 64 chars (SHA-256)", () => {
    const sig = signBinanceOrder("symbol=BTCUSDT&side=BUY&type=MARKET", "test-secret-key");
    expect(sig).toMatch(/^[a-f0-9]{64}$/);
  });

  it("est déterministe : même input → même signature", () => {
    const queryString =
      "symbol=ETHUSDT&side=SELL&type=MARKET&quantity=0.1&timestamp=1700000000000";
    const a = signBinanceOrder(queryString, "secret-123");
    const b = signBinanceOrder(queryString, "secret-123");
    expect(a).toBe(b);
  });

  it("change avec le secret : même input, secret différent → signature différente", () => {
    const queryString = "symbol=BTCUSDT&side=BUY";
    const a = signBinanceOrder(queryString, "secret-A");
    const b = signBinanceOrder(queryString, "secret-B");
    expect(a).not.toBe(b);
  });

  it("change avec le contenu : secret fixe, body différent → signature différente", () => {
    const secret = "fixed-secret";
    const a = signBinanceOrder("symbol=BTCUSDT", secret);
    const b = signBinanceOrder("symbol=ETHUSDT", secret);
    expect(a).not.toBe(b);
  });

  it("vecteur connu : SHA-256 HMAC(empty body, 'secret')", () => {
    // Référence calculée via `node -e "crypto.createHmac('sha256','secret').update('').digest('hex')"`.
    // Vecteur reproductible — toute régression sur le hash HMAC-SHA256
    // (algos, encodage hex) casse ce test.
    const sig = signBinanceOrder("", "secret");
    expect(sig).toBe(
      "f9e66e179b6747ae54108f82f8ade8b3c25d76fd30afde6c395822c530196169",
    );
  });
});

describe("signOkxOrder", () => {
  it("produit une signature base64 (64 chars typiques pour SHA-256)", () => {
    const sig = signOkxOrder("2024-01-01T00:00:00.000Z", "POST", "/api/v5/trade/order", "{}", "secret");
    // 64 hex chars → 88 chars base64-padding possible
    expect(sig).toMatch(/^[A-Za-z0-9+/=]+$/);
  });

  it("concaténation timestamp + method + path + body (HKDF simplifié par HMAC)", () => {
    // Test du format : le préhash doit inclure tous les 4 champs
    const ts = "2024-08-01T12:00:00.000Z";
    const method = "POST";
    const path = "/api/v5/trade/order";
    const body = '{"instId":"BTC-USDT","side":"buy"}';
    const sig = signOkxOrder(ts, method, path, body, "secret");
    expect(sig).toMatch(/^[A-Za-z0-9+/=]+$/);

    // Modification d'un champ → signature différente
    const altered = signOkxOrder(ts + "x", method, path, body, "secret");
    expect(altered).not.toBe(sig);
  });

  it("est déterministe pour les mêmes paramètres", () => {
    const a = signOkxOrder("2024-01-01T00:00:00.000Z", "POST", "/x", "{}", "secret");
    const b = signOkxOrder("2024-01-01T00:00:00.000Z", "POST", "/x", "{}", "secret");
    expect(a).toBe(b);
  });

  it("sensible au secret", () => {
    const a = signOkxOrder("2024-01-01T00:00:00.000Z", "POST", "/x", "{}", "A");
    const b = signOkxOrder("2024-01-01T00:00:00.000Z", "POST", "/x", "{}", "B");
    expect(a).not.toBe(b);
  });
});

// ---- Credential validation + redaction (P0 production) ----

describe("validateCredentials", () => {
  it("valide des credentials complets", () => {
    expect(
      validateCredentials({
        apiKey: "abcdEFGH1234",
        apiSecret: "aBcDeFgH1234",
        passphrase: "secret-pass",
      }).valid,
    ).toBe(true);
  });

  it("rejette si l'API key est trop courte", () => {
    const r = validateCredentials({ apiKey: "ab", apiSecret: "longenough-secret" });
    expect(r.valid).toBe(false);
    expect(r.errors.some((e) => e.includes("API key"))).toBe(true);
  });

  it("rejette si l'API secret est trop court", () => {
    const r = validateCredentials({ apiKey: "looooong-key", apiSecret: "abc" });
    expect(r.valid).toBe(false);
    expect(r.errors.some((e) => e.includes("API secret"))).toBe(true);
  });

  it("rejette credentials null ou undefined", () => {
    expect(validateCredentials(null).valid).toBe(false);
    expect(validateCredentials(undefined).valid).toBe(false);
  });

  it("la passphrase OKX est optionnelle (Binance n'en a pas)", () => {
    expect(
      validateCredentials({ apiKey: "looooong-key", apiSecret: "loooong-secret" }).valid,
    ).toBe(true);
  });
});

describe("maskCredentials", () => {
  it("masque toujours l'API secret en `***`", () => {
    const masked = maskCredentials({
      apiKey: "abcdEFGH1234",
      apiSecret: "SUPER-SECRET-TOKEN-123",
    });
    expect(masked.apiSecret).toBe("***");
    expect(masked.apiSecret).not.toContain("TOKEN");
  });

  it("tronque l'API key aux 4 premiers + 4 derniers + length", () => {
    const masked = maskCredentials({
      apiKey: "abcdEFGH1234",
      apiSecret: "SUPER-SECRET-TOKEN-123",
    });
    // aBcd...1234 pattern with length 12
    expect(masked.apiKey).toMatch(/^abcd.*1234 \(\d+\)$/);
    expect(masked.apiKey).not.toBe("abcdEFGH1234");
    expect(masked.apiKey).not.toContain("EFGH");
  });

  it("retourne un placeholder sur input null", () => {
    const masked = maskCredentials(null);
    expect(masked.apiSecret).toBe("***");
    expect(masked.apiKey).toBe("***");
  });

  it("inclut la passphrase masquée si présente (jamais en clair, longueur exposée)", () => {
    const masked = maskCredentials({
      apiKey: "abcdEFGH",
      apiSecret: "x-secret-x",
      passphrase: "my-pass", // 7 caractères
    });
    expect(masked.passphrase).toBeDefined();
    expect(masked.passphrase).not.toBe("my-pass");
    expect(masked.passphrase).not.toContain("pass");
    expect(masked.passphrase).toContain("(7)");
    expect(masked.passphrase).toMatch(/^\*{3}…\*{3} \(\d+\)$/);
  });
});

// ---- containsSecret + assertNoSecretLeak (security guards) ----

describe("containsSecret", () => {
  it("détecte un secret en clair dans une string plate", () => {
    expect(containsSecret("voici le token SUPERSECRET1234", "SUPERSECRET1234")).toBe(
      true,
    );
  });

  it("retourne false si le secret est absent", () => {
    expect(containsSecret("rien à signaler ici", "SUPERSECRET")).toBe(false);
  });

  it("explore récursivement les objets", () => {
    const obj = {
      apiKey: "abcdEFGH",
      nested: { url: "https://api.x.com?secret=MYSECRET&x=1" },
    };
    expect(containsSecret(obj, "MYSECRET")).toBe(true);
  });

  it("explore les tableaux", () => {
    expect(containsSecret(["a", "b", "DO-NOT-LEAK"], "DO-NOT-LEAK")).toBe(true);
  });

  it("retourne false pour les non-string primitives", () => {
    expect(containsSecret(42, "42")).toBe(false);
    expect(containsSecret(true, "true")).toBe(false);
  });

  it("retourne false si le secret est la string vide", () => {
    expect(containsSecret("anything", "")).toBe(false);
  });
});

describe("assertNoSecretLeak", () => {
  it("lève une erreur labellisée si le secret fuit", () => {
    expect(() =>
      assertNoSecretLeak("logEntry", { url: "https://x?apiSecret=SUPERSECRET" }, "SUPERSECRET"),
    ).toThrow(/SECURITY: secret leak/);
  });

  it("ne lève rien si le secret est absent", () => {
    expect(() =>
      assertNoSecretLeak("logEntry", { url: "https://x.com" }, "SUPERSECRET"),
    ).not.toThrow();
  });

  it("explore les structures imbriquées", () => {
    expect(() =>
      assertNoSecretLeak(
        "audit",
        {
          step: "ok",
          metadata: { url: "https://x.com" },
        },
        "TOMANY",
      ),
    ).not.toThrow();
    expect(() =>
      assertNoSecretLeak(
        "audit",
        {
          step: "ok",
          metadata: { body: "data with TOMANY inside" },
        },
        "TOMANY",
      ),
    ).toThrow(/SECURITY/);
  });
});
