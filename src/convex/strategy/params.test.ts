import { describe, it, expect } from "vitest";
import { SENSITIVE_PARAM_KEYS, redactSensitiveParams } from "./params";

/* ============================================================
   Tests unitaires — Redaction serveur des paramètres sensibles
   (Phase 6 : guards backend — miroir de src/lib/access.ts)
   ============================================================ */

describe("SENSITIVE_PARAM_KEYS — indicateurs de confirmation", () => {
  it("contient les 18 clés sensibles de la Swift Custom Améliorée", () => {
    // 15 indicateurs de confirmation (RSI/MACD/Bollinger/Volume)
    // + 3 garde-fous profonds (Phase 7) : euphorie + marché calme.
    const expected = [
      "rsi_enabled", "rsi_period", "rsi_buy_min", "rsi_buy_max",
      "rsi_sell_min", "rsi_sell_max",
      "macd_enabled", "macd_fast", "macd_slow", "macd_signal",
      "bollinger_enabled", "bb_period", "bb_mult",
      "vol_confirm_enabled", "vol_confirm_mult",
      "euphoria_cap_atr", "calm_adx_floor", "calm_atr_floor_pct",
    ];
    expect(SENSITIVE_PARAM_KEYS.size).toBe(expected.length);
    for (const k of expected) expect(SENSITIVE_PARAM_KEYS.has(k)).toBe(true);
  });
  it("ne contient pas les paramètres de base (EMA/RSI zone classique)", () => {
    expect(SENSITIVE_PARAM_KEYS.has("ema_fast")).toBe(false);
    expect(SENSITIVE_PARAM_KEYS.has("ema_slow")).toBe(false);
    expect(SENSITIVE_PARAM_KEYS.has("rsi_zone")).toBe(false);
    expect(SENSITIVE_PARAM_KEYS.has("volume_mult")).toBe(false);
  });
});

describe("redactSensitiveParams", () => {
  const params = [
    { key: "ema_fast", value: "9" },
    { key: "ema_slow", value: "21" },
    { key: "macd_fast", value: "12" },
    { key: "macd_slow", value: "26" },
    { key: "bb_mult", value: "2.0" },
    { key: "vol_confirm_mult", value: "1.2" },
  ];

  it("reveal=true → liste rendue telle quelle", () => {
    expect(redactSensitiveParams(params, true)).toEqual(params);
  });

  it("reveal=false → retire les clés sensibles, garde le reste", () => {
    const out = redactSensitiveParams(params, false);
    expect(out.map((p) => p.key)).toEqual(["ema_fast", "ema_slow"]);
  });

  it("reveal=false → liste vide si tout est sensible", () => {
    const allSensitive = [
      { key: "macd_enabled", value: "on" },
      { key: "rsi_buy_min", value: "30" },
    ];
    expect(redactSensitiveParams(allSensitive, false)).toEqual([]);
  });

  it("gère une liste vide", () => {
    expect(redactSensitiveParams([], false)).toEqual([]);
    expect(redactSensitiveParams([], true)).toEqual([]);
  });
});
