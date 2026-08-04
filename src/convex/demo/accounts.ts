/* ============================================================
   STRATOS — Demo Account
   CRUD + calculs pour le mode démo : capital virtuel,
   PnL, drawdown, garde-fous, métriques de performance.
   ============================================================ */

import { query, mutation, internalMutation } from "../_generated/server";
import { v } from "convex/values";
import { requireOwnedUser } from "../auth/permissions";

// ---- Constants ----

const MIN_DEMO_CAPITAL = 100;
const MAX_DEMO_CAPITAL = 10_000_000;

// ---- Create / Activate Demo ----

export const activateDemo = mutation({
  args: {
    userId: v.id("users"),
    initialCapital: v.number(),
    maxDrawdownPct: v.number(),
    dailyLossLimit: v.number(),
    provider: v.optional(v.union(v.literal("binance"), v.literal("okx"))),
  },
  handler: async (ctx, args) => {
    await requireOwnedUser(ctx, args.userId);
    // Normaliser : l'utilisateur saisit des valeurs positives (ex: 20, 5)
    // On les convertit en négatives en interne.
    const maxDrawdownPct = args.maxDrawdownPct > 0 ? -args.maxDrawdownPct : args.maxDrawdownPct;
    const dailyLossLimit = args.dailyLossLimit > 0 ? -args.dailyLossLimit : args.dailyLossLimit;

    if (args.initialCapital < MIN_DEMO_CAPITAL || args.initialCapital > MAX_DEMO_CAPITAL) {
      throw new Error(
        `Capital démo hors limites (${MIN_DEMO_CAPITAL} – ${MAX_DEMO_CAPITAL} USDT)`,
      );
    }
    if (maxDrawdownPct > 0 || maxDrawdownPct < -100) {
      throw new Error(
        `Drawdown max doit être entre 0 % et 100 %`,
      );
    }
    if (dailyLossLimit > 0 || dailyLossLimit < -50) {
      throw new Error(
        `Perte journalière max doit être entre 0 % et 50 %`,
      );
    }

    // Désactiver tout ancien compte démo actif pour cet utilisateur
    const existing = await ctx.db
      .query("demoAccounts")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
    for (const doc of existing) {
      if (doc.isActive) {
        await ctx.db.patch(doc._id, { isActive: false, updatedAt: Date.now() });
      }
    }

    const now = Date.now();
    const accountId = await ctx.db.insert("demoAccounts", {
      userId: args.userId,
      provider: args.provider ?? "okx", // défaut OKX — Binance futures est souvent géo-bloqué
      initialCapital: args.initialCapital,
      currentCapital: args.initialCapital,
      realizedPnl: 0,
      unrealizedPnl: 0,
      peakCapital: args.initialCapital,
      drawdownPct: 0,
      maxDrawdownPct: 0,
      dailyPnl: 0,
      dailyPnlPct: 0,
      totalFees: 0,
      totalTrades: 0,
      winningTrades: 0,
      losingTrades: 0,
      isActive: true,
      maxDrawdownLimit: maxDrawdownPct,
      dailyLossLimit: dailyLossLimit,
      autoStopTriggered: false,
      createdAt: now,
      updatedAt: now,
    });

    // Equity curve point 0
    await ctx.db.insert("demoEquityCurve", {
      userId: args.userId,
      accountId: accountId as unknown as string,
      timestamp: now,
      equity: args.initialCapital,
      drawdown: 0,
      realizedPnl: 0,
      unrealizedPnl: 0,
      tradesCount: 0,
    });

    // Mettre à jour les settings
    const settings = await ctx.db
      .query("userSettings")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .first();
    if (settings) {
      await ctx.db.patch(settings._id, {
        demoMode: true,
        demoConfig: {
          accountId,
          initialCapital: args.initialCapital,
          maxDrawdownPct: maxDrawdownPct,
          dailyLossLimit: dailyLossLimit,
        },
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("userSettings", {
        userId: args.userId,
        demoMode: true,
        demoConfig: {
          accountId,
          initialCapital: args.initialCapital,
          maxDrawdownPct: maxDrawdownPct,
          dailyLossLimit: dailyLossLimit,
        },
        updatedAt: now,
      });
    }

    return { accountId, initialCapital: args.initialCapital };
  },
});

// ---- Deactivate Demo ----

export const deactivateDemo = mutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    await requireOwnedUser(ctx, args.userId);
    const accounts = await ctx.db
      .query("demoAccounts")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();

    for (const doc of accounts) {
      if (doc.isActive) {
        await ctx.db.patch(doc._id, { isActive: false, updatedAt: Date.now() });
      }
    }

    // Mettre à jour les settings
    const settings = await ctx.db
      .query("userSettings")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .first();
    if (settings) {
      await ctx.db.patch(settings._id, {
        demoMode: false,
        updatedAt: Date.now(),
      });
    }

    return { ok: true };
  },
});

// ---- Reset Demo (garder l'historique, réinitialiser le capital) ----

export const resetDemo = mutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    await requireOwnedUser(ctx, args.userId);
    const account = await ctx.db
      .query("demoAccounts")
      .withIndex("by_user_active", (q) =>
        q.eq("userId", args.userId).eq("isActive", true),
      )
      .first();

    if (!account) throw new Error("Aucun compte démo actif");

    const now = Date.now();
    await ctx.db.patch(account._id, {
      currentCapital: account.initialCapital,
      realizedPnl: 0,
      unrealizedPnl: 0,
      peakCapital: account.initialCapital,
      drawdownPct: 0,
      maxDrawdownPct: 0,
      dailyPnl: 0,
      dailyPnlPct: 0,
      totalFees: 0,
      totalTrades: 0,
      winningTrades: 0,
      losingTrades: 0,
      autoStopTriggered: false,
      autoStopReason: undefined,
      updatedAt: now,
    });

    // Fermer toutes les positions ouvertes
    const openPositions = await ctx.db
      .query("demoPositions")
      .withIndex("by_user_status", (q) =>
        q.eq("userId", args.userId).eq("status", "open"),
      )
      .collect();
    for (const pos of openPositions) {
      await ctx.db.patch(pos._id, {
        status: "closed",
        realizedPnl: pos.unrealizedPnl,
        closedAt: now,
        closePrice: pos.markPrice,
      });
    }

    // Nouveau point equity
    await ctx.db.insert("demoEquityCurve", {
      userId: args.userId,
      accountId: account._id as unknown as string,
      timestamp: now,
      equity: account.initialCapital,
      drawdown: 0,
      realizedPnl: 0,
      unrealizedPnl: 0,
      tradesCount: 0,
    });

    // Log
    await ctx.db.insert("executionLogs", {
      userId: args.userId,
      level: "INFO",
      source: "demo-engine",
      message: `Compte démo réinitialisé — capital ${account.initialCapital} USDT`,
      timestamp: now,
    });

    return { ok: true, initialCapital: account.initialCapital };
  },
});

// ---- Get active demo account ----

export const getDemoAccount = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    await requireOwnedUser(ctx, args.userId);
    return await ctx.db
      .query("demoAccounts")
      .withIndex("by_user_active", (q) =>
        q.eq("userId", args.userId).eq("isActive", true),
      )
      .first();
  },
});

// ---- Get demo positions ----

export const getDemoPositions = query({
  args: {
    userId: v.id("users"),
    status: v.optional(v.union(v.literal("open"), v.literal("closed"))),
  },
  handler: async (ctx, args) => {
    await requireOwnedUser(ctx, args.userId);
    if (args.status) {
      return await ctx.db
        .query("demoPositions")
        .withIndex("by_user_status", (q) =>
          q.eq("userId", args.userId).eq("status", args.status!),
        )
        .order("desc")
        .collect();
    }
    return await ctx.db
      .query("demoPositions")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .order("desc")
      .collect();
  },
});

// ---- Get demo orders ----

export const getDemoOrders = query({
  args: { userId: v.id("users"), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requireOwnedUser(ctx, args.userId);
    const limit = args.limit ?? 50;
    return await ctx.db
      .query("demoOrders")
      .withIndex("by_user_time", (q) => q.eq("userId", args.userId))
      .order("desc")
      .take(limit);
  },
});

// ---- Get demo equity curve ----

export const getDemoEquityCurve = query({
  args: { userId: v.id("users"), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requireOwnedUser(ctx, args.userId);
    const limit = args.limit ?? 100;
    return await ctx.db
      .query("demoEquityCurve")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .order("desc")
      .take(limit);
  },
});

// ---- Update demo account (after a trade) ----

export const updateDemoAccount = mutation({
  args: {
    userId: v.id("users"),
    accountId: v.id("demoAccounts"),
    realizedPnl: v.optional(v.number()),
    unrealizedPnl: v.optional(v.number()),
    totalFees: v.optional(v.number()),
    isWin: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireOwnedUser(ctx, args.userId);
    const account = await ctx.db.get(args.accountId);
    if (!account || !account.isActive) throw new Error("Compte démo introuvable ou inactif");

    const now = Date.now();
    const newRealized = account.realizedPnl + (args.realizedPnl ?? 0);
    const newUnrealized = args.unrealizedPnl ?? account.unrealizedPnl;
    const newFees = account.totalFees + (args.totalFees ?? 0);
    const newCapital = account.initialCapital + newRealized + newUnrealized - newFees;
    const peak = Math.max(account.peakCapital, newCapital);
    const dd = peak > 0 ? ((peak - newCapital) / peak) * 100 : 0;
    const maxDD = Math.max(account.maxDrawdownPct, dd);

    await ctx.db.patch(args.accountId, {
      currentCapital: newCapital,
      realizedPnl: newRealized,
      unrealizedPnl: newUnrealized,
      peakCapital: peak,
      drawdownPct: -dd,
      maxDrawdownPct: -maxDD,
      totalFees: newFees,
      totalTrades: account.totalTrades + (args.realizedPnl !== undefined ? 1 : 0),
      winningTrades: account.winningTrades + (args.isWin === true ? 1 : 0),
      losingTrades: account.losingTrades + (args.isWin === false ? 1 : 0),
      updatedAt: now,
    });

    // Equity curve snapshot
    await ctx.db.insert("demoEquityCurve", {
      userId: args.userId,
      accountId: args.accountId as unknown as string,
      timestamp: now,
      equity: newCapital,
      drawdown: -dd,
      realizedPnl: newRealized,
      unrealizedPnl: newUnrealized,
      tradesCount: account.totalTrades + (args.realizedPnl !== undefined ? 1 : 0),
    });

    return { currentCapital: newCapital, drawdownPct: -dd, maxDrawdownPct: -maxDD };
  },
});

// ---- Insert demo order ----

export const insertDemoOrder = mutation({
  args: {
    userId: v.id("users"),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    orderId: v.string(),
    symbol: v.string(),
    side: v.union(v.literal("BUY"), v.literal("SELL")),
    type: v.union(v.literal("MARKET"), v.literal("LIMIT"), v.literal("STOP")),
    price: v.number(),
    qty: v.number(),
    status: v.union(v.literal("FILLED"), v.literal("CANCELED"), v.literal("REJECTED")),
    filledQty: v.number(),
    avgFillPrice: v.number(),
    fees: v.number(),
    slippage: v.number(),
    latencyMs: v.number(),
    linkedStrategyId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireOwnedUser(ctx, args.userId);
    await ctx.db.insert("demoOrders", {
      ...args,
      timestamp: Date.now(),
    });
  },
});

// ---- Insert demo position ----

export const insertDemoPosition = mutation({
  args: {
    userId: v.id("users"),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    symbol: v.string(),
    side: v.union(v.literal("LONG"), v.literal("SHORT")),
    size: v.number(),
    entryPrice: v.number(),
    markPrice: v.number(),
    unrealizedPnl: v.number(),
    leverage: v.number(),
    margin: v.number(),
    liquidationPrice: v.number(),
    stopLoss: v.optional(v.number()),
    takeProfit: v.optional(v.number()),
    trailingStop: v.optional(v.number()),
    status: v.union(v.literal("open"), v.literal("closed"), v.literal("partial")),
    openedAt: v.number(),
    fees: v.number(),
    strategyId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireOwnedUser(ctx, args.userId);
    const positionId = await ctx.db.insert("demoPositions", {
      ...args,
      timestamp: Date.now(),
    });
    return { positionId, created: true };
  },
});

// ---- Close demo position ----

export const closeDemoPosition = mutation({
  args: {
    userId: v.id("users"),
    positionId: v.id("demoPositions"),
    realizedPnl: v.number(),
  },
  handler: async (ctx, args) => {
    await requireOwnedUser(ctx, args.userId);
    const pos = await ctx.db.get(args.positionId);
    if (!pos) throw new Error("Position démo introuvable");

    const now = Date.now();
    await ctx.db.patch(args.positionId, {
      status: "closed",
      realizedPnl: args.realizedPnl,
      closedAt: now,
      closePrice: pos.markPrice,
    });

    // Log
    await ctx.db.insert("executionLogs", {
      userId: args.userId,
      level: "ORDER",
      source: "demo-engine",
      message: `Position démo ${pos.symbol} ${pos.side} clôturée — PnL ${args.realizedPnl >= 0 ? "+" : ""}${args.realizedPnl.toFixed(2)} USDT`,
      timestamp: now,
    });

    return { ok: true };
  },
});

// ---- Check guardrails (kill switch) ----

export const checkDemoGuardrails = mutation({
  args: {
    userId: v.id("users"),
    accountId: v.id("demoAccounts"),
  },
  handler: async (ctx, args) => {
    await requireOwnedUser(ctx, args.userId);
    const account = await ctx.db.get(args.accountId);
    if (!account || !account.isActive) return { triggered: false };

    const now = Date.now();

    // Vérifier drawdown
    if (account.drawdownPct <= account.maxDrawdownLimit) {
      await ctx.db.patch(args.accountId, {
        autoStopTriggered: true,
        autoStopReason: `Drawdown ${account.drawdownPct.toFixed(1)} % ≤ limite ${account.maxDrawdownLimit} %`,
        isActive: false,
        updatedAt: now,
      });

      // Stopper les stratégies démo
      const strategies = await ctx.db
        .query("strategies")
        .withIndex("by_user", (q) => q.eq("userId", args.userId))
        .collect();
      for (const s of strategies) {
        if (s.status === "running" || s.status === "paper") {
          await ctx.db.patch(s._id, {
            status: "stopped",
            autoDisableReason: `Kill switch démo — drawdown ${account.drawdownPct.toFixed(1)} %`,
            updatedAt: now,
          });
        }
      }

      // Notification
      await ctx.db.insert("notifications", {
        userId: args.userId,
        severity: "critical",
        category: "risk",
        title: "Kill switch démo déclenché",
        message: `Drawdown ${account.drawdownPct.toFixed(1)} % ≤ ${account.maxDrawdownLimit} % — toutes les stratégies démo arrêtées.`,
        source: "demo-guardrails",
        read: false,
        timestamp: now,
      });

      // Log
      await ctx.db.insert("executionLogs", {
        userId: args.userId,
        level: "RISK",
        source: "demo-guardrails",
        message: `Kill switch démo — drawdown ${account.drawdownPct.toFixed(1)} %`,
        timestamp: now,
      });

      return {
        triggered: true,
        reason: `Drawdown ${account.drawdownPct.toFixed(1)} %`,
      };
    }

    return { triggered: false };
  },
});

// ---- Démo invité : démarre au login (one-shot, jamais en arrière-plan) ----
//
// Planifié par auth/pin.ts à chaque connexion d'un compte viewer : crée le
// compte démo s'il n'existe pas (paramètres par défaut identiques au launcher),
// sans lancer aucun pipeline en fond. L'exécution reste pilotée par l'utilisateur
// (activation / stratégies), jamais par un job d'arrière-plan global.

export const ensureDemoAtLogin = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.userId);
    if (!user) return { ok: false, reason: "user-not-found" };
    if ((user.role ?? "viewer") !== "viewer") {
      return { ok: false, reason: "not-viewer" };
    }

    const existing = await ctx.db
      .query("demoAccounts")
      .withIndex("by_user_active", (q) =>
        q.eq("userId", args.userId).eq("isActive", true),
      )
      .first();
    if (existing) return { ok: true, alreadyActive: true, accountId: existing._id };

    // Paramètres par défaut (identiques au launcher : 50k USDT / 20 % / 5 % / OKX)
    const now = Date.now();
    const accountId = await ctx.db.insert("demoAccounts", {
      userId: args.userId,
      provider: "okx",
      initialCapital: 50000,
      currentCapital: 50000,
      realizedPnl: 0,
      unrealizedPnl: 0,
      peakCapital: 50000,
      drawdownPct: 0,
      maxDrawdownPct: 0,
      dailyPnl: 0,
      dailyPnlPct: 0,
      totalFees: 0,
      totalTrades: 0,
      winningTrades: 0,
      losingTrades: 0,
      isActive: true,
      maxDrawdownLimit: -20,
      dailyLossLimit: -5,
      autoStopTriggered: false,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.insert("demoEquityCurve", {
      userId: args.userId,
      accountId: accountId as unknown as string,
      timestamp: now,
      equity: 50000,
      drawdown: 0,
      realizedPnl: 0,
      unrealizedPnl: 0,
      tradesCount: 0,
    });

    const settings = await ctx.db
      .query("userSettings")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .first();
    const demoConfig = {
      accountId,
      initialCapital: 50000,
      maxDrawdownPct: -20,
      dailyLossLimit: -5,
    };
    if (settings) {
      await ctx.db.patch(settings._id, {
        demoMode: true,
        demoConfig,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("userSettings", {
        userId: args.userId,
        demoMode: true,
        demoConfig,
        updatedAt: now,
      });
    }

    return { ok: true, created: true, accountId };
  },
});
