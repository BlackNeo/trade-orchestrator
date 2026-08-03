import { describe, it, expect, beforeEach } from "vitest";
import {
  executePaper,
  validateOrderBasic,
  calculatePositionSize,
  generateIdempotencyKey,
  checkIdempotency,
  _resetIdempotencyCache,
  type ExecOrder,
} from "./executor";

/* ============================================================
   Tests unitaires — Order Executor
   Couvre : validation, sizing, paper execution, idempotency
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
