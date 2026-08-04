/* ============================================================
   STRATOS — V3.3 — IRC-Server Glue
   Glue Convex entre le module pur `ircScheduler.ts` / `mlLearner.ts`
   et la base. Cette couche :
     1. Parcourt les comptes démo actifs (mode "demo" par défaut).
     2. Clôture les sessions IRC dont la fenêtre est échue et
        extrait un SessionSample depuis les ordres / equity curve
        tombés pendant la fenêtre.
     3. Vérifie l'arrêt d'urgence (emergencyBrake) sur la session
        en cours : si déclenché, on la coupe (halted).
     4. Si une session vient de se finir, on passe le ML Learner
        et on écrit le patch proposé dans `ircAutoTuneLog`.
     5. Démarre une nouvelle session si la dernière date de plus
        de IRC_MIN_GAP_SEC ; durée tirée dans [30 min, 4 h].
     6. Capital de référence : tier "small" (250 USD) recommandé
        pour petits porteurs (paramétrable en argument).
   Appelée par cron `irc-cycle` (5 min) et par la mutation manuelle
   `startIrcSessionForUser` pour un déclenchement ad-hoc.
   ============================================================ */

import { internalMutation, internalAction, mutation, query } from "../_generated/server";
import { internal as internalApi } from "../_generated/api";
import { v } from "convex/values";
import {
  IRC_DEFAULT_CAPITAL_POLICY,
  IRC_MIN_GAP_SEC,
  planIrcSession,
  shouldHaltIrcSession,
  ircRandomSessionDuration,
  ircRandomPair,
  decideIrcAutotune,
  type IrcCapitalPolicy,
  type IrcSessionPlan,
} from "./ircScheduler";
import {
  FULL_CONTROL_MIN_CONFIDENCE,
  learnFromSessions,
  suggestLearnedPatch,
  type SessionSample,
} from "./mlLearner";
import { TIER_LIMITS, type InvestorTier } from "./manage";
import type { MacroRegime } from "./regime";
import type { StrategyType, TradeHorizon } from "../../lib/trading-data";

// ─────────────────────────────────────────────────────────────
// UTILITAIRES PARTAGÉS
// ─────────────────────────────────────────────────────────────

function fixedRandom(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 1_000_000) / 1_000_000;
  };
}

function buildPlan(
  rand: () => number,
  now: number,
  policy: IrcCapitalPolicy,
  overrides: {
    durationSec?: number;
    pair?: string;
    strategy?: StrategyType;
    horizon?: TradeHorizon;
  } = {},
): IrcSessionPlan {
  const duration = overrides.durationSec ?? ircRandomSessionDuration(rand());
  return planIrcSession({
    rand,
    durationSec: duration,
    pair: overrides.pair ?? ircRandomPair(rand),
    strategyType: overrides.strategy ?? "momentum",
    horizon: overrides.horizon ?? "court",
    regime: "neutral",
    initialParams: [],
    capitalPolicy: policy,
    origin: "demo",
    nowMs: now,
  });
}

// ─────────────────────────────────────────────────────────────
// POINT D'ENTRÉE CRON : tick toutes les 5 min
// ─────────────────────────────────────────────────────────────

export const runIrcTick = internalMutation({
  args: {
    nowMs: v.number(),
    trigger: v.union(v.literal("cron"), v.literal("manual")),
    seed: v.optional(v.number()),
    mode: v.optional(v.union(v.literal("observe"), v.literal("fullcontrol"))),
    capitalPolicyTier: v.optional(
      v.union(v.literal("starter"), v.literal("small"), v.literal("standard"), v.literal("large")),
    ),
  },
  handler: async (ctx, args) => {
    const now = args.nowMs;
    const mode = args.mode ?? "fullcontrol";
    const rand = fixedRandom(args.seed ?? now);
    const tier: InvestorTier = args.capitalPolicyTier ?? "small";
    const policy: IrcCapitalPolicy = {
      ...IRC_DEFAULT_CAPITAL_POLICY,
      tier,
      capitalUsd: TIER_LIMITS[tier].minInvestment,
      rationale: `IRC tick ${args.trigger} · tier ${tier} · ${TIER_LIMITS[tier].minInvestment} USD / session`,
    };

    // 1. Récupère toutes les sessions IRC récentes et sépare les
    //    "en cours" (closedAt absent) puis traite celles expirées.
    const recentSessions = await ctx.db.query("ircSessions").collect();
    const openSessions = recentSessions.filter((s: any) => s.closedAt === undefined);

    let sessionsClosed = 0;
    let sessionsHalted = 0;
    let autoTuneLogged = 0;
    const learnedByUser = new Map<string, SessionSample[]>();

    for (const s of openSessions) {
      if (s.endsAt > now) continue; // encore en cours

      // Lecture des performances sur la fenêtre (ordres et courbe equity)
      const tradesDuring = await ctx.db
        .query("demoOrders")
        .withIndex("by_user_time", (q: any) =>
          q.eq("userId", s.userId).gt("timestamp", s.startedAt).lt("timestamp", s.endsAt),
        )
        .collect();
      const equityRows = await ctx.db
        .query("demoEquityCurve")
        .withIndex("by_user", (q: any) => q.eq("userId", s.userId))
        .collect();
      const inWindow = equityRows.filter(
        (e: any) => e.timestamp >= s.startedAt && e.timestamp <= s.endsAt,
      );
      const startEquity = inWindow.length ? inWindow[0].equity : s.capitalUsd;
      const endEquity = inWindow.length ? inWindow[inWindow.length - 1].equity : s.capitalUsd;
      const pnlPct = startEquity > 0 ? ((endEquity - startEquity) / startEquity) * 100 : 0;
      const winRate = tradesDuring.length
        ? tradesDuring.filter((t: any) => Number(t.avgFillPrice) > 0).length / tradesDuring.length
        : 0;
      const profitFactor = tradesDuring.length
        ? winRate / Math.max(0.01, 1 - winRate)
        : 1;
      const expectancyPct = tradesDuring.length ? pnlPct / tradesDuring.length : 0;
      const maxDdPct = inWindow.reduce(
        (m: number, e: any) =>
          Math.min(m, ((e.equity - s.capitalUsd) / s.capitalUsd) * 100 - (e.drawdown ?? 0)),
        0,
      );

      // Vérifie l'arrêt d'urgence (au cas où l'equity a dévissé avant l'échéance)
      const halt = shouldHaltIrcSession(
        {
          drawdownPct: maxDdPct,
          atrPct: 0,
          dailyLossPct: pnlPct,
          weeklyLossPct: pnlPct,
          consecutiveStopOuts: 0,
        },
        s.capitalUsd,
      );
      const haltedNow = halt.triggered;
      const outcomeFinal: "positive" | "flat" | "negative" | "halted" =
        haltedNow ? "halted" : pnlPct > 1 ? "positive" : pnlPct < -1 ? "negative" : "flat";

      await ctx.db.patch(s._id, {
        closedAt: now,
        outcome: outcomeFinal,
        pnlPct,
        tradesCount: tradesDuring.length,
        winRate,
        profitFactor,
        expectancyPct,
        maxDrawdownPct: maxDdPct,
        haltReason: haltedNow ? halt.reason : undefined,
      });
      sessionsClosed += 1;
      if (haltedNow) sessionsHalted += 1;

      const sample: SessionSample = {
        sessionId: s._id.toString(),
        strategyType: (s.strategy as StrategyType) ?? "momentum",
        pair: s.pair,
        horizon: (s.horizon as TradeHorizon) ?? "court",
        regime: (s.regime as MacroRegime) ?? "neutral",
        params: [],
        winRatePct: winRate * 100,
        avgWinPct: pnlPct > 0 ? pnlPct : 0,
        avgLossPct: pnlPct < 0 ? pnlPct : 0,
        pnlPct,
        maxDrawdownPct: maxDdPct,
        durationSec: s.durationSec,
        origin: s.origin,
      };
      const arr = learnedByUser.get(s.userId) ?? [];
      arr.push(sample);
      learnedByUser.set(s.userId, arr);

      await ctx.db.insert("executionLogs", {
        userId: s.userId as any,
        level: haltedNow ? "RISK" : "INFO",
        source: "irc-scheduler",
        message: haltedNow
          ? `IRC session interrompue — ${halt.reason} (pnl ${pnlPct.toFixed(2)} %)`
          : `IRC session clôturée — ${outcomeFinal} pnl ${pnlPct.toFixed(2)} % sur ${tradesDuring.length} trade(s)`,
        eventCategory: "system_event",
        origin: (s.origin === "testnet" ? "paper" : "demo") as any,
        sessionId: s._id.toString(),
        timestamp: now,
      });

      // Push notifications stop / halt selon toggle utilisateur
      const userSettings = await ctx.db
        .query("userSettings")
        .withIndex("by_user", (q: any) => q.eq("userId", s.userId))
        .first();
      if (haltedNow) {
        if (userSettings?.ircNotifyOnHalt !== false) {
          await ctx.db.insert("notifications", {
            userId: s.userId as any,
            severity: "critical",
            category: "risk",
            title: "IRC — emergency brake",
            message: `Session ${s._id.toString().slice(-6)} coupée : ${halt.reason}.`,
            source: "irc-admin",
            read: false,
            timestamp: now,
          });
        }
      } else if ((userSettings?.ircNotifyOnStop ?? true) && outcomeFinal === "negative") {
        await ctx.db.insert("notifications", {
          userId: s.userId as any,
          severity: "warning",
          category: "performance",
          title: "IRC — session perdante clôturée",
          message: `${s.pair} · ${s.strategy} · pnl ${pnlPct.toFixed(2)} %.`,
          source: "irc-admin",
          read: false,
          timestamp: now,
        });
      } else if ((userSettings?.ircNotifyOnStop ?? true) && outcomeFinal === "positive") {
        await ctx.db.insert("notifications", {
          userId: s.userId as any,
          severity: "info",
          category: "performance",
          title: "IRC — session positive clôturée",
          message: `${s.pair} · ${s.strategy} · pnl +${pnlPct.toFixed(2)} % sur ${tradesDuring.length} trade(s).`,
          source: "irc-admin",
          read: false,
          timestamp: now,
        });
      }
    }

    // 2. ML Learner pass : pour chaque user, agrège et propose un patch.
    for (const [userId, samples] of learnedByUser) {
      const distributions = learnFromSessions(samples);
      const target = samples[samples.length - 1];
      const patch = suggestLearnedPatch(target.params, distributions, {
        strategyType: target.strategyType,
        horizon: target.horizon,
        regime: target.regime,
      });
      const decision = decideIrcAutotune(patch, mode);
      await ctx.db.insert("ircAutoTuneLog", {
        userId: userId as any,
        clusterKey: `${target.strategyType}|${target.horizon}|${target.regime}`,
        mode,
        observations: patch?.observations ?? 0,
        confidence: patch?.confidence ?? 0,
        adjustments: (patch?.adjustments ?? []).map((a) => ({
          key: a.paramKey,
          oldValue: a.oldValue,
          newValue: a.newValue,
          rationale: a.rationale,
        })),
        apply: decision.apply,
        reason: decision.reason,
        sessionIds: samples.map((_s, i) => `${userId}-${i}`),
        createdAt: now,
      });
      autoTuneLogged += 1;

      // En fullcontrol + confiance ≥ seuil : on persiste le patch dans
      // constantsOverrides pour que le copilot le prenne en compte tout de suite.
      const shouldWriteOverride =
        decision.apply &&
        mode === "fullcontrol" &&
        (patch?.confidence ?? 0) >= FULL_CONTROL_MIN_CONFIDENCE &&
        (patch?.adjustments?.length ?? 0) > 0;
      if (shouldWriteOverride && patch) {
        const values: Record<string, number | undefined> = {
          emaFast: undefined,
          emaSlow: undefined,
          atrPeriod: undefined,
          atrStopMult: undefined,
          atrTrailMult: undefined,
          breakoutLookback: undefined,
          momentumThreshold: undefined,
          cooldownBars: undefined,
          minVolumeMult: undefined,
          minConfidence: undefined,
          maxRiskPerTradePct: undefined,
          maxDailyLossPct: undefined,
          maxSimultaneousExposurePct: undefined,
        };
        const overrides: Array<{ key: string; value: string }> = [];
        for (const a of patch.adjustments) {
          const n = Number(a.newValue);
          if (!Number.isNaN(n) && a.paramKey in values) {
            (values as any)[a.paramKey] = n;
          }
          overrides.push({ key: a.paramKey, value: a.newValue });
        }
        const existingOverride = await ctx.db
          .query("constantsOverrides")
          .withIndex("by_user_pair", (q: any) =>
            q.eq("userId", userId).eq("pair", samples[samples.length - 1].strategyType),
          )
          .first();
        if (existingOverride) {
          await ctx.db.patch(existingOverride._id, {
            values: { ...(existingOverride.values ?? {}), ...values },
            updatedAt: now,
            source: `irc-ml@${now.toString(36)}`,
          });
        } else {
          await ctx.db.insert("constantsOverrides", {
            userId: userId as any,
            pair: samples[samples.length - 1].strategyType,
            strategy: samples[samples.length - 1].strategyType,
            horizon: samples[samples.length - 1].horizon,
            provider: "okx" as "okx" | "binance",
            regime: samples[samples.length - 1].regime,
            values,
            source: `irc-ml@${now.toString(36)}`,
            createdAt: now,
            updatedAt: now,
          });
        }

        await ctx.db.insert("executionLogs", {
          userId: userId as any,
          level: "INFO",
          source: "irc-ml-learner",
          message: `ML Learner — ${patch.adjustments.length} ajustement(s) appliqué(s) en fullcontrol (confiance ${(patch.confidence * 100).toFixed(0)} %)`,
          eventCategory: "system_event",
          timestamp: now,
        });
      }
    }

    // 3. Démarre de nouvelles sessions si on est en dessous de IRC_MIN_GAP
    const startableUsers = await ctx.db
      .query("demoAccounts")
      .withIndex("by_user_active", (q: any) => q.eq("isActive", true))
      .collect();

    let startedNow = 0;
    for (const user of startableUsers) {
      // Respect du toggle admin : on lit le userSettings de l'utilisateur.
      const userSettings = await ctx.db
        .query("userSettings")
        .withIndex("by_user", (q: any) => q.eq("userId", user.userId))
        .first();
      const userIrcState = userSettings?.ircState ?? "auto";
      if (userIrcState === "stop") {
        continue; // IRC à l'arrêt
      }
      if (userIrcState === "manual") {
        // En mode manuel, on ne démarre pas automatiquement
        // (l'utilisateur doit cliquer "Force run now")
        continue;
      }
      const userTier =
        (userSettings?.ircCapitalTier as InvestorTier) ?? args.capitalPolicyTier ?? "small";
      const userPolicy: IrcCapitalPolicy = {
        ...IRC_DEFAULT_CAPITAL_POLICY,
        tier: userTier,
        capitalUsd: TIER_LIMITS[userTier].minInvestment,
        rationale: `IRC tick ${args.trigger} · tier ${userTier}`,
      };
      const userMode = userSettings?.ircMode ?? mode;
      const last = await ctx.db
        .query("ircSessions")
        .withIndex("by_user_time", (q: any) => q.eq("userId", user.userId))
        .order("desc")
        .first();
      if (last && now - (last.createdAt ?? 0) < IRC_MIN_GAP_SEC * 1000) continue;
      if (last && !last.closedAt) continue; // déjà en cours

      const plan = buildPlan(rand, now, userPolicy);
      const id = await ctx.db.insert("ircSessions", {
        userId: user.userId as any,
        origin: "demo",
        tier: plan.tier,
        capitalUsd: plan.capitalUsd,
        pair: plan.pair,
        strategy: plan.strategyType,
        horizon: plan.horizon,
        regime: plan.regime,
        durationSec: plan.durationSec,
        startedAt: plan.startAt,
        endsAt: plan.endAt,
        seed: Math.floor(rand() * 1e9),
        createdAt: now,
      });
      startedNow += 1;

      await ctx.db.insert("executionLogs", {
        userId: user.userId as any,
        level: "INFO",
        source: "irc-scheduler",
        message: `IRC session planifiée — ${plan.pair} · ${plan.strategyType} · ${(plan.durationSec / 60).toFixed(0)} min · tier ${plan.tier} · mode ${userMode}`,
        eventCategory: "system_event",
        origin: "demo" as const,
        sessionId: id.toString(),
        timestamp: now,
      });

      // Notifications push (toggle par utilisateur)
      if (userSettings?.ircNotifyOnStart !== false) {
        await ctx.db.insert("notifications", {
          userId: user.userId as any,
          severity: "info",
          category: "system",
          title: "IRC démarrée",
          message: `${plan.pair} · ${plan.strategyType} · ${(plan.durationSec / 60).toFixed(0)} min · mode ${userMode}.`,
          source: "irc-admin",
          read: false,
          timestamp: now,
        });
      }
    }

    return {
      mode,
      sessionsClosed,
      sessionsHalted,
      autoTuneLogged,
      startedNow,
      policyTier: policy.tier,
      policyCapital: policy.capitalUsd,
      ts: now,
    };
  },
});

// ─────────────────────────────────────────────────────────────
// POINT D'ENTRÉE UTILISATEUR — démarre une session à la demande
// ─────────────────────────────────────────────────────────────

export const startIrcSessionForUser = mutation({
  args: {
    durationSec: v.optional(v.number()),
    pair: v.optional(v.string()),
    strategy: v.optional(
      v.union(
        v.literal("momentum"), v.literal("trend-following"),
        v.literal("breakout"), v.literal("ema-atr"),
        v.literal("swift-custom"),
      ),
    ),
    horizon: v.optional(v.union(v.literal("court"), v.literal("moyen"), v.literal("long"))),
    capitalPolicyTier: v.optional(
      v.union(v.literal("starter"), v.literal("small"), v.literal("standard"), v.literal("large")),
    ),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Non authentifié");
    const userId = identity.subject as any;
    const tier: InvestorTier = args.capitalPolicyTier ?? "small";
    const policy: IrcCapitalPolicy = {
      ...IRC_DEFAULT_CAPITAL_POLICY,
      tier,
      capitalUsd: TIER_LIMITS[tier].minInvestment,
      rationale: `IRC manuel · tier ${tier}`,
    };
    const now = Date.now();
    const plan = buildPlan(Math.random, now, policy, {
      durationSec: args.durationSec,
      pair: args.pair,
      strategy: args.strategy,
      horizon: args.horizon,
    });
    const id = await ctx.db.insert("ircSessions", {
      userId,
      origin: "demo",
      tier: plan.tier,
      capitalUsd: plan.capitalUsd,
      pair: plan.pair,
      strategy: plan.strategyType,
      horizon: plan.horizon,
      regime: plan.regime,
      durationSec: plan.durationSec,
      startedAt: plan.startAt,
      endsAt: plan.endAt,
      seed: Math.floor(Math.random() * 1e9),
      createdAt: now,
    });
    return { ok: true, sessionId: id, plan };
  },
});

// ─────────────────────────────────────────────────────────────
// ACTION INTERNE — déclenche le tick depuis un cron sans args.
// ─────────────────────────────────────────────────────────────

export const runIrcTickAction = internalAction({
  args: { seed: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const api = await import("../_generated/api");
    await ctx.runMutation(api.internal.strategy.ircActions.runIrcTick, {
      nowMs: Date.now(),
      trigger: "cron" as const,
      seed: args.seed ?? Date.now(),
      mode: "fullcontrol" as const,
    });
  },
});

// ─────────────────────────────────────────────────────────────
// PANNEAU ADMIN — settings + stop/arrêt + dernières exécutions
// ─────────────────────────────────────────────────────────────

const IRC_DEFAULT_SETTINGS = {
  ircState: "auto" as "stop" | "auto" | "manual",
  ircProvider: "okx" as "okx" | "binance",
  // Legacy (conservé pour rétrocompatibilité) :
  ircEnabled: true,
  ircMode: "fullcontrol" as "observe" | "fullcontrol",
  ircCapitalTier: "small" as "starter" | "small" | "standard" | "large",
  ircMinDurationSec: 30 * 60,
  ircMaxDurationSec: 4 * 60 * 60,
  ircNotifyOnStart: true,
  ircNotifyOnStop: true,
  ircNotifyOnHalt: true,
  ircNotifyOnAutoTune: true,
};

async function loadIrcSettings(ctx: any, userId: any) {
  const row = await ctx.db
    .query("userSettings")
    .withIndex("by_user", (q: any) => q.eq("userId", userId))
    .first();
  if (!row) return { ...IRC_DEFAULT_SETTINGS };
  // Migration legacy : ircEnabled → ircState
  let ircState = row.ircState as "stop" | "auto" | "manual" | undefined;
  if (!ircState && row.ircEnabled !== undefined) {
    ircState = row.ircEnabled ? "auto" : "stop";
  }
  if (!ircState) ircState = IRC_DEFAULT_SETTINGS.ircState;
  const ircProvider = (row.ircProvider as "okx" | "binance" | undefined) ?? IRC_DEFAULT_SETTINGS.ircProvider;
  return {
    ircState,
    ircProvider,
    ircEnabled: row.ircEnabled ?? IRC_DEFAULT_SETTINGS.ircEnabled,
    ircMode: row.ircMode ?? IRC_DEFAULT_SETTINGS.ircMode,
    ircCapitalTier: row.ircCapitalTier ?? IRC_DEFAULT_SETTINGS.ircCapitalTier,
    ircMinDurationSec: row.ircMinDurationSec ?? IRC_DEFAULT_SETTINGS.ircMinDurationSec,
    ircMaxDurationSec: row.ircMaxDurationSec ?? IRC_DEFAULT_SETTINGS.ircMaxDurationSec,
    ircNotifyOnStart: row.ircNotifyOnStart ?? IRC_DEFAULT_SETTINGS.ircNotifyOnStart,
    ircNotifyOnStop: row.ircNotifyOnStop ?? IRC_DEFAULT_SETTINGS.ircNotifyOnStop,
    ircNotifyOnHalt: row.ircNotifyOnHalt ?? IRC_DEFAULT_SETTINGS.ircNotifyOnHalt,
    ircNotifyOnAutoTune: row.ircNotifyOnAutoTune ?? IRC_DEFAULT_SETTINGS.ircNotifyOnAutoTune,
  };
}

export const getIrcSettings = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return { authenticated: false as const, defaults: IRC_DEFAULT_SETTINGS };
    const userId = identity.subject;
    const settings = await loadIrcSettings(ctx, userId);
    return { authenticated: true as const, userId, settings };
  },
});

export const setIrcEnabled = mutation({
  args: { enabled: v.boolean() },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Non authentifié");
    const userId = identity.subject as any;
    const now = Date.now();
    const existing = await ctx.db
      .query("userSettings")
      .withIndex("by_user", (q: any) => q.eq("userId", userId))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, {
        ircEnabled: args.enabled,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("userSettings", {
        userId: userId as any,
        ircEnabled: args.enabled,
        updatedAt: now,
      });
    }
    await ctx.db.insert("notifications", {
      userId: userId as any,
      severity: args.enabled ? "info" : "warning",
      category: "system",
      title: args.enabled ? "IRC activé" : "IRC désactivé",
      message: args.enabled
        ? "Le scheduler IRC va planifier ses prochaines sessions à chaque tick."
        : "Le scheduler IRC est mis en pause — aucune nouvelle session ne sera créée.",
      source: "irc-admin",
      read: false,
      timestamp: now,
    });
    await ctx.db.insert("executionLogs", {
      userId: userId as any,
      level: "INFO",
      source: "irc-admin",
      message: `IRC ${args.enabled ? "ON" : "OFF"} depuis le panneau admin`,
      eventCategory: "system_event",
      timestamp: now,
    });
    return { ok: true, enabled: args.enabled };
  },
});

export const updateIrcSettings = mutation({
  args: {
    state: v.optional(v.union(v.literal("stop"), v.literal("auto"), v.literal("manual"))),
    provider: v.optional(v.union(v.literal("okx"), v.literal("binance"))),
    mode: v.optional(v.union(v.literal("observe"), v.literal("fullcontrol"))),
    capitalTier: v.optional(
      v.union(v.literal("starter"), v.literal("small"), v.literal("standard"), v.literal("large")),
    ),
    minDurationSec: v.optional(v.number()),
    maxDurationSec: v.optional(v.number()),
    notifyOnStart: v.optional(v.boolean()),
    notifyOnStop: v.optional(v.boolean()),
    notifyOnHalt: v.optional(v.boolean()),
    notifyOnAutoTune: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Non authentifié");
    const userId = identity.subject as any;
    const now = Date.now();
    const patch: Record<string, number | string | boolean | undefined> = { updatedAt: now };
    if (args.state !== undefined) patch.ircState = args.state;
    if (args.provider !== undefined) patch.ircProvider = args.provider;
    if (args.mode !== undefined) patch.ircMode = args.mode;
    if (args.capitalTier !== undefined) patch.ircCapitalTier = args.capitalTier;
    if (args.minDurationSec !== undefined) patch.ircMinDurationSec = args.minDurationSec;
    if (args.maxDurationSec !== undefined) patch.ircMaxDurationSec = args.maxDurationSec;
    if (args.notifyOnStart !== undefined) patch.ircNotifyOnStart = args.notifyOnStart;
    if (args.notifyOnStop !== undefined) patch.ircNotifyOnStop = args.notifyOnStop;
    if (args.notifyOnHalt !== undefined) patch.ircNotifyOnHalt = args.notifyOnHalt;
    if (args.notifyOnAutoTune !== undefined) patch.ircNotifyOnAutoTune = args.notifyOnAutoTune;
    const existing = await ctx.db
      .query("userSettings")
      .withIndex("by_user", (q: any) => q.eq("userId", userId))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, patch as any);
    } else {
      await ctx.db.insert("userSettings", { userId: userId as any, ...(patch as any) });
    }
    await ctx.db.insert("executionLogs", {
      userId: userId as any,
      level: "INFO",
      source: "irc-admin",
      message: "Paramètres IRC mis à jour depuis le panneau admin",
      eventCategory: "system_event",
      timestamp: now,
    });
    return { ok: true };
  },
});

// ─────────────────────────────────────────────────────────────
// 3-ÉTATS IRC — Stop / Auto / Manuel
// ─────────────────────────────────────────────────────────────

export const setIrcState = mutation({
  args: { state: v.union(v.literal("stop"), v.literal("auto"), v.literal("manual")) },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Non authentifié");
    const userId = identity.subject as any;
    const now = Date.now();
    const existing = await ctx.db
      .query("userSettings")
      .withIndex("by_user", (q: any) => q.eq("userId", userId))
      .first();
    const label = { stop: "Arrêt", auto: "Auto", manual: "Manuel" }[args.state];
    if (existing) {
      await ctx.db.patch(existing._id, { ircState: args.state, updatedAt: now });
    } else {
      await ctx.db.insert("userSettings", { userId: userId as any, ircState: args.state, updatedAt: now });
    }
    await ctx.db.insert("executionLogs", {
      userId: userId as any,
      level: "INFO",
      source: "irc-admin",
      message: `IRC → ${label} (${args.state})`,
      eventCategory: "system_event",
      timestamp: now,
    });
    return { ok: true, state: args.state };
  },
});

export const setIrcProvider = mutation({
  args: { provider: v.union(v.literal("okx"), v.literal("binance")) },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Non authentifié");
    const userId = identity.subject as any;
    const now = Date.now();
    const existing = await ctx.db
      .query("userSettings")
      .withIndex("by_user", (q: any) => q.eq("userId", userId))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, { ircProvider: args.provider, updatedAt: now });
    } else {
      await ctx.db.insert("userSettings", { userId: userId as any, ircProvider: args.provider, updatedAt: now });
    }
    await ctx.db.insert("executionLogs", {
      userId: userId as any,
      level: "INFO",
      source: "irc-admin",
      message: `IRC provider → ${args.provider.toUpperCase()}`,
      eventCategory: "system_event",
      timestamp: now,
    });
    return { ok: true, provider: args.provider };
  },
});

/** Force un tick IRC immédiat (mode manuel / ad-hoc).
 *  Planifie l'exécution via l'action interne runForceTickAction. */
export const forceRunIrcTick = mutation({
  args: {
    mode: v.optional(v.union(v.literal("observe"), v.literal("fullcontrol"))),
    capitalPolicyTier: v.optional(
      v.union(v.literal("starter"), v.literal("small"), v.literal("standard"), v.literal("large")),
    ),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Non authentifié");
    const now = Date.now();
    await ctx.scheduler.runAfter(0, internalApi.strategy.ircActions.runForceTickAction, {
      nowMs: now,
      mode: args.mode ?? "fullcontrol",
      capitalPolicyTier: args.capitalPolicyTier ?? "small",
    });
    // Log immédiat : le tick est planifié
    await ctx.db.insert("executionLogs", {
      userId: identity.subject as any,
      level: "INFO",
      source: "irc-admin",
      message: `Force run IRC tick planifié (trigger: manual, mode: ${args.mode ?? "fullcontrol"})`,
      eventCategory: "system_event",
      timestamp: now,
    });
    return { ok: true, scheduled: true, ts: now };
  },
});

/** Action interne — relais pour forceRunIrcTick (ctx.scheduler → runIrcTick). */
export const runForceTickAction = internalAction({
  args: {
    nowMs: v.number(),
    mode: v.optional(v.union(v.literal("observe"), v.literal("fullcontrol"))),
    capitalPolicyTier: v.optional(
      v.union(v.literal("starter"), v.literal("small"), v.literal("standard"), v.literal("large")),
    ),
  },
  handler: async (ctx, args) => {
    await ctx.runMutation(internalApi.strategy.ircActions.runIrcTick, {
      nowMs: args.nowMs,
      trigger: "manual",
      seed: args.nowMs,
      mode: args.mode ?? "fullcontrol",
      capitalPolicyTier: args.capitalPolicyTier ?? "small",
    });
  },
});

export const getIrcLastSessions = query({
  args: { n: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];
    const userId = identity.subject as any;
    const recent = await ctx.db
      .query("ircSessions")
      .withIndex("by_user_time", (q: any) => q.eq("userId", userId))
      .order("desc")
      .take(args.n ?? 10);
    return recent;
  },
});

export const getIrcAutoTuneLog = query({
  args: { n: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];
    const userId = identity.subject as any;
    const recent = await ctx.db
      .query("ircAutoTuneLog")
      .withIndex("by_user_time", (q: any) => q.eq("userId", userId))
      .order("desc")
      .take(args.n ?? 10);
    return recent;
  },
});

/**
 * Marque une notification comme lue (admin notifications panel).
 */
export const markNotificationRead = mutation({
  args: { notificationId: v.string() },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Non authentifié");
    const userId = identity.subject;
    const doc = await ctx.db.get(args.notificationId as any);
    if (!doc || (doc as any).userId !== userId) return { ok: false };
    await ctx.db.patch(args.notificationId as any, { read: true });
    return { ok: true };
  },
});

export const markAllNotificationsRead = mutation({
  args: { category: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Non authentifié");
    const userId = identity.subject;
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_user_read", (q: any) => q.eq("userId", userId).eq("read", false))
      .collect();
    const now = Date.now();
    let count = 0;
    for (const n of unread) {
      if (args.category && n.category !== args.category) continue;
      await ctx.db.patch(n._id, { read: true });
      count += 1;
    }
    await ctx.db.insert("executionLogs", {
      userId: userId as any,
      level: "INFO",
      source: "notifications-admin",
      message: `Notifications marquées lues (${count}${args.category ? ` catégorie ${args.category}` : ""})`,
      eventCategory: "system_event",
      timestamp: now,
    });
    return { ok: true, count };
  },
});
