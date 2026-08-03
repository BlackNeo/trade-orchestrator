import { describe, it, expect } from "vitest";
import { STRATEGY_PARAM_FIELDS, visibleParamFields } from "./trading-data";

/* ============================================================
   Tests unitaires — Masquage fin des paramètres sensibles (Phase 4)
   Indicateurs de confirmation (Swift Custom Améliorée) visibles
   uniquement à partir du seuil 85 (super_admin / god).
   ============================================================ */

describe("STRATEGY_PARAM_FIELDS — champs sensibles", () => {
  it("les filtres de confirmation de la Swift Custom Améliorée sont marqués sensitive", () => {
    const enhanced = STRATEGY_PARAM_FIELDS["swift-custom-enhanced"];
    const sensitiveKeys = enhanced.filter((f) => f.sensitive).map((f) => f.key);
    expect(sensitiveKeys).toContain("rsi_enabled");
    expect(sensitiveKeys).toContain("macd_enabled");
    expect(sensitiveKeys).toContain("bollinger_enabled");
    expect(sensitiveKeys).toContain("vol_confirm_enabled");
  });

  it("aucun champ des stratégies de base n'est marqué sensitive", () => {
    for (const type of ["momentum", "trend-following", "breakout", "ema-atr", "swift-custom"] as const) {
      expect(STRATEGY_PARAM_FIELDS[type].some((f) => f.sensitive)).toBe(false);
    }
  });
});

describe("visibleParamFields — masquage par seuil", () => {
  it("sans revealSensitive, les indicateurs de confirmation sont masqués", () => {
    const fields = visibleParamFields("swift-custom-enhanced");
    expect(fields.some((f) => f.sensitive)).toBe(false);
    expect(fields.some((f) => f.key === "rsi_enabled")).toBe(false);
    expect(fields.some((f) => f.key === "macd_fast")).toBe(false);
    // L'ossature Swift Custom reste visible
    expect(fields.some((f) => f.key === "ema_fast")).toBe(true);
  });

  it("avec revealSensitive, les indicateurs de confirmation sont exposés", () => {
    const fields = visibleParamFields("swift-custom-enhanced", { revealSensitive: true });
    expect(fields.some((f) => f.key === "rsi_enabled")).toBe(true);
    expect(fields.some((f) => f.key === "vol_confirm_mult")).toBe(true);
  });

  it("les champs hidden restent toujours masqués, même avec revealSensitive", () => {
    const fields = visibleParamFields("swift-custom-enhanced", { revealSensitive: true });
    expect(fields.some((f) => f.hidden)).toBe(false);
  });
});
