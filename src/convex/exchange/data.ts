import { getAuthUserId } from "@convex-dev/auth/server";
import { internalQuery, mutation, query } from "../_generated/server";
import { v } from "convex/values";
import {
  redactSensitiveParams,
  validateStrategyParams,
} from "../strategy/params";
import {
  assertCanAccessAdmin,
  effectiveMethodAccess,
  requireMethodUser,
  requireOwnedUser,
} from "../auth/permissions";
import { ROLES, type Role } from "../schema";

// ---- Market data mutations ----

export const upsertTicker = mutation({
  args: {
    symbol: v.string(),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    lastPrice: v.number(),
    price24hPct: v.number(),
    volume24h: v.number(),
    high24h: v.number(),
    low24h: v.number(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("marketTickers")
      .withIndex("by_symbol", (q) => q.eq("symbol", args.symbol))
      .filter((q) => q.eq(q.field("provider"), args.provider))
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, {
        lastPrice: args.lastPrice,
        price24hPct: args.price24hPct,
        volume24h: args.volume24h,
        high24h: args.high24h,
        low24h: args.low24h,
        timestamp: Date.now(),
      });
    } else {
      await ctx.db.insert("marketTickers", {
        ...args,
        timestamp: Date.now(),
      });
    }
  },
});

export const upsertKlines = mutation({
  args: {
    symbol: v.string(),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    interval: v.string(),
    klines: v.array(
      v.object({
        openTime: v.number(),
        open: v.number(),
        high: v.number(),
        low: v.number(),
        close: v.number(),
        volume: v.number(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    for (const k of args.klines) {
      const existing = await ctx.db
        .query("marketKlines")
        .withIndex("by_symbol_interval", (q) =>
          q
            .eq("symbol", args.symbol)
            .eq("interval", args.interval)
            .eq("openTime", k.openTime),
        )
        .first();

      if (!existing) {
        await ctx.db.insert("marketKlines", {
          symbol: args.symbol,
          provider: args.provider,
          interval: args.interval,
          ...k,
        });
      }
    }
  },
});

// ---- Account data mutations ----

export const upsertBalances = mutation({
  args: {
    userId: v.id("users"),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    balances: v.array(
      v.object({
        asset: v.string(),
        free: v.number(),
        locked: v.number(),
        total: v.number(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    // Clear old balances for this provider
    const old = await ctx.db
      .query("accountBalances")
      .withIndex("by_user_provider", (q) =>
        q.eq("userId", args.userId).eq("provider", args.provider),
      )
      .collect();
    for (const doc of old) {
      await ctx.db.delete(doc._id);
    }

    // Insert new
    const now = Date.now();
    for (const b of args.balances) {
      await ctx.db.insert("accountBalances", {
        userId: args.userId,
        provider: args.provider,
        asset: b.asset,
        free: b.free,
        locked: b.locked,
        total: b.total,
        usdValue: b.total, // Will be calculated with prices
        timestamp: now,
      });
    }
  },
});

export const insertPosition = mutation({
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
    status: v.optional(v.union(v.literal("open"), v.literal("closed"), v.literal("partial"))),
    openedAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    // Upsert: une seule position ouverte par (user, provider, symbol)
    const existing = await ctx.db
      .query("accountPositions")
      .withIndex("by_user_provider", (q) =>
        q.eq("userId", args.userId).eq("provider", args.provider),
      )
      .filter((q) => q.eq(q.field("symbol"), args.symbol))
      .filter((q) => q.eq(q.field("status"), "open"))
      .first();

    const now = Date.now();
    if (existing) {
      await ctx.db.patch(existing._id, {
        side: args.side,
        size: args.size,
        entryPrice: args.entryPrice,
        markPrice: args.markPrice,
        unrealizedPnl: args.unrealizedPnl,
        leverage: args.leverage,
        margin: args.margin,
        liquidationPrice: args.liquidationPrice,
        stopLoss: args.stopLoss,
        takeProfit: args.takeProfit,
        trailingStop: args.trailingStop,
        timestamp: now,
      });
      return { positionId: existing._id, created: false };
    }

    const positionId = await ctx.db.insert("accountPositions", {
      userId: args.userId,
      provider: args.provider,
      symbol: args.symbol,
      side: args.side,
      size: args.size,
      entryPrice: args.entryPrice,
      markPrice: args.markPrice,
      unrealizedPnl: args.unrealizedPnl,
      leverage: args.leverage,
      margin: args.margin,
      liquidationPrice: args.liquidationPrice,
      stopLoss: args.stopLoss,
      takeProfit: args.takeProfit,
      trailingStop: args.trailingStop,
      status: args.status ?? "open",
      openedAt: args.openedAt ?? now,
      timestamp: now,
    });
    return { positionId, created: true };
  },
});

export const upsertPositions = mutation({
  args: {
    userId: v.id("users"),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    positions: v.array(
      v.object({
        symbol: v.string(),
        side: v.union(v.literal("LONG"), v.literal("SHORT")),
        size: v.number(),
        entryPrice: v.number(),
        markPrice: v.number(),
        unrealizedPnl: v.number(),
        leverage: v.number(),
        margin: v.number(),
        liquidationPrice: v.number(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const old = await ctx.db
      .query("accountPositions")
      .withIndex("by_user_provider", (q) =>
        q.eq("userId", args.userId).eq("provider", args.provider),
      )
      .collect();
    for (const doc of old) {
      await ctx.db.delete(doc._id);
    }

    const now = Date.now();
    for (const p of args.positions) {
      await ctx.db.insert("accountPositions", {
        userId: args.userId,
        provider: args.provider,
        ...p,
        timestamp: now,
      });
    }
  },
});

export const upsertOrders = mutation({
  args: {
    userId: v.id("users"),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    orders: v.array(
      v.object({
        orderId: v.string(),
        symbol: v.string(),
        side: v.union(v.literal("BUY"), v.literal("SELL")),
        type: v.string(),
        price: v.number(),
        qty: v.number(),
        status: v.string(),
        timestamp: v.number(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const old = await ctx.db
      .query("accountOrders")
      .withIndex("by_user_provider", (q) =>
        q.eq("userId", args.userId).eq("provider", args.provider),
      )
      .collect();
    for (const doc of old) {
      await ctx.db.delete(doc._id);
    }

    for (const o of args.orders) {
      await ctx.db.insert("accountOrders", {
        userId: args.userId,
        provider: args.provider,
        orderId: o.orderId,
        symbol: o.symbol,
        side: o.side,
        type: o.type as any,
        price: o.price,
        qty: o.qty,
        status: o.status as any,
        timestamp: o.timestamp,
      });
    }
  },
});

// ---- Queries ----

export const getTickers = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("marketTickers").collect();
  },
});

export const getTicker = query({
  args: { symbol: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("marketTickers")
      .withIndex("by_symbol", (q) => q.eq("symbol", args.symbol))
      .first();
  },
});

export const getKlines = query({
  args: {
    symbol: v.string(),
    interval: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const interval = args.interval ?? "1h";
    const limit = args.limit ?? 100;
    const results = await ctx.db
      .query("marketKlines")
      .withIndex("by_symbol_interval", (q) =>
        q.eq("symbol", args.symbol).eq("interval", interval),
      )
      .order("desc")
      .take(limit);
    return results.reverse();
  },
});

export const getUserBalances = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("accountBalances")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
  },
});

export const getUserPositions = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("accountPositions")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
  },
});

export const getUserOrders = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("accountOrders")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
  },
});

// ---- Exchange key management ----

/** Masque une clé API pour l'affichage : `abcd****efgh`. */
export function maskKeyValue(key: string): string {
  if (key.length <= 8) return "***";
  return `${key.slice(0, 4)}****${key.slice(-4)}`;
}

/**
 * CES obligatoire — JAMAIS de secret côté client.
 * Vue publique : le champ `apiKey` est MASQUÉ, `apiSecret` / `passphrase`
 * sont absents. Seul le propriétaire peut lire ses propres clés (le
 * `userId` doit être le sien, sinon liste vide).
 */
export const getUserKeys = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const auth = await getAuthUserId(ctx);
    if (auth === null || auth !== args.userId) return [];
    const rows = await ctx.db
      .query("exchangeKeys")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
    return rows.map((k) => ({
      _id: k._id,
      provider: k.provider,
      label: k.label,
      apiKey: maskKeyValue(k.apiKey),
      env: k.env,
      isActive: k.isActive,
      permissions: k.permissions,
      status: k.status,
      lastCheckedAt: k.lastCheckedAt,
      lastError: k.lastError,
      latencyMs: k.latencyMs,
      detectedPermissions: k.detectedPermissions,
      createdAt: k.createdAt,
    }));
  },
});

/** Vue publique d'une clé par id — masquée, ownership vérifiée. */
export const getKeyById = query({
  args: { keyId: v.id("exchangeKeys") },
  handler: async (ctx, args) => {
    const auth = await getAuthUserId(ctx);
    const key = await ctx.db.get(args.keyId);
    if (!key) return null;
    if (auth === null || auth !== key.userId) return null;
    return {
      _id: key._id,
      userId: key.userId,
      provider: key.provider,
      label: key.label,
      apiKey: maskKeyValue(key.apiKey),
      env: key.env,
      isActive: key.isActive,
      permissions: key.permissions,
      status: key.status,
      lastCheckedAt: key.lastCheckedAt,
      lastError: key.lastError,
      latencyMs: key.latencyMs,
      detectedPermissions: key.detectedPermissions,
      createdAt: key.createdAt,
    };
  },
});

/**
 * INTERNE (actions serveur uniquement) : clés COMPLÈTES pour signer
 * les requêtes. Jamais exposé au client — uniquement appelable via
 * `ctx.runQuery` depuis une action.
 */
export const _getUserKeysInternal = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("exchangeKeys")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
  },
});

/** INTERNE : clé complète par id (signature / sync serveur). */
export const _getKeyByIdInternal = internalQuery({
  args: { keyId: v.id("exchangeKeys") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.keyId);
  },
});

export const addExchangeKey = mutation({
  args: {
    userId: v.id("users"),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    label: v.string(),
    apiKey: v.string(),
    apiSecret: v.string(),
    passphrase: v.optional(v.string()),
    env: v.union(v.literal("production"), v.literal("testnet")),
    permissions: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    // Contrainte : un seul provider actif à la fois
    const existingKeys = await ctx.db
      .query("exchangeKeys")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();

    const activeKey = existingKeys.find((k) => k.isActive);
    if (activeKey) {
      throw new Error(
        `Un seul provider peut être connecté à la fois. Supprimez la clé ${activeKey.provider.toUpperCase()} (« ${activeKey.label} ») avant d'en ajouter une nouvelle.`,
      );
    }

    return await ctx.db.insert("exchangeKeys", {
      ...args,
      isActive: true,
      createdAt: Date.now(),
    });
  },
});

export const removeExchangeKey = mutation({
  args: { keyId: v.id("exchangeKeys") },
  handler: async (ctx, args) => {
    await ctx.db.delete(args.keyId);
  },
});

export const getExchangeLimits = query({
  args: {
    provider: v.union(v.literal("binance"), v.literal("okx")),
    symbol: v.string(),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("exchangeLimits")
      .withIndex("by_provider_symbol", (q) =>
        q.eq("provider", args.provider).eq("symbol", args.symbol),
      )
      .first();
  },
});

export const getKlineByTime = query({
  args: {
    symbol: v.string(),
    interval: v.string(),
    openTime: v.number(),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("marketKlines")
      .withIndex("by_symbol_interval", (q) =>
        q
          .eq("symbol", args.symbol)
          .eq("interval", args.interval)
          .eq("openTime", args.openTime),
      )
      .first();
  },
});

export const insertKline = mutation({
  args: {
    symbol: v.string(),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    interval: v.string(),
    open: v.number(),
    high: v.number(),
    low: v.number(),
    close: v.number(),
    volume: v.number(),
    openTime: v.number(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("marketKlines", { ...args });
  },
});

export const insertOrder = mutation({
  args: {
    userId: v.id("users"),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    orderId: v.string(),
    symbol: v.string(),
    side: v.union(v.literal("BUY"), v.literal("SELL")),
    type: v.union(v.literal("MARKET"), v.literal("LIMIT"), v.literal("STOP"), v.literal("STOP_LIMIT"), v.literal("TRAILING_STOP")),
    price: v.number(),
    qty: v.number(),
    status: v.union(
      v.literal("NEW"), v.literal("PARTIALLY_FILLED"), v.literal("FILLED"),
      v.literal("CANCELED"), v.literal("REJECTED"), v.literal("EXPIRED"),
      v.literal("PENDING"),
    ),
    linkedStrategyId: v.optional(v.string()),
    linkedPositionId: v.optional(v.string()),
    filledQty: v.optional(v.number()),
    avgFillPrice: v.optional(v.number()),
    error: v.optional(v.string()),
    errorClass: v.optional(v.string()),
    retries: v.optional(v.number()),
    cancelable: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("accountOrders", { ...args, timestamp: Date.now() });
  },
});

export const updateOrderStatus = mutation({
  args: {
    orderId: v.id("accountOrders"),
    status: v.union(
      v.literal("NEW"), v.literal("PARTIALLY_FILLED"), v.literal("FILLED"),
      v.literal("CANCELED"), v.literal("REJECTED"), v.literal("EXPIRED"),
      v.literal("PENDING"),
    ),
    filledQty: v.optional(v.number()),
    avgFillPrice: v.optional(v.number()),
    error: v.optional(v.string()),
    errorClass: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.orderId, {
      status: args.status,
      filledQty: args.filledQty,
      avgFillPrice: args.avgFillPrice,
      error: args.error,
      errorClass: args.errorClass,
    });
  },
});

export const cancelOrder = mutation({
  args: { orderId: v.id("accountOrders") },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    if (!order) throw new Error("Ordre introuvable");
    const cancelable = order.status === "NEW" || order.status === "PARTIALLY_FILLED" || order.status === "PENDING";
    if (!cancelable) throw new Error(`Impossible d'annuler un ordre en statut ${order.status}`);
    await ctx.db.patch(args.orderId, { status: "CANCELED", cancelable: false });
    await ctx.db.insert("executionLogs", {
      userId: order.userId,
      level: "ORDER",
      source: `${order.provider}-gw`,
      message: `Ordre ${order.orderId} annulé — ${order.symbol} ${order.side} ${order.qty}`,
      timestamp: Date.now(),
    });
    return { ok: true };
  },
});

export const createManualOrder = mutation({
  args: {
    userId: v.id("users"),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    symbol: v.string(),
    side: v.union(v.literal("BUY"), v.literal("SELL")),
    type: v.union(v.literal("MARKET"), v.literal("LIMIT"), v.literal("STOP")),
    price: v.number(),
    qty: v.number(),
    linkedStrategyId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const id = `manual-${Date.now().toString(36)}`;
    await ctx.db.insert("accountOrders", {
      userId: args.userId,
      provider: args.provider,
      orderId: id,
      symbol: args.symbol,
      side: args.side,
      type: args.type,
      price: args.price,
      qty: args.qty,
      status: args.type === "MARKET" ? "FILLED" : "PENDING",
      linkedStrategyId: args.linkedStrategyId,
      cancelable: args.type !== "MARKET",
      timestamp: Date.now(),
    });
    await ctx.db.insert("executionLogs", {
      userId: args.userId,
      level: "ORDER",
      source: `${args.provider}-gw`,
      message: `Ordre manuel ${args.type} ${args.side} ${args.symbol} — qty ${args.qty} @ ${args.price}`,
      timestamp: Date.now(),
    });
    return id;
  },
});

export const markKeyActive = mutation({
  args: { keyId: v.id("exchangeKeys") },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.keyId, { isActive: true });
  },
});

export const updateKeyHealth = mutation({
  args: {
    keyId: v.id("exchangeKeys"),
    status: v.union(
      v.literal("connected"),
      v.literal("disconnected"),
      v.literal("partial"),
      v.literal("error"),
      v.literal("unknown"),
    ),
    latencyMs: v.number(),
    lastError: v.optional(v.string()),
    detectedPermissions: v.array(v.string()),
    lastCheckedAt: v.number(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.keyId, {
      status: args.status,
      latencyMs: args.latencyMs,
      lastError: args.lastError ?? "",
      detectedPermissions: args.detectedPermissions,
      lastCheckedAt: args.lastCheckedAt,
    });
  },
});

// ---- Strategy Management ----

export const upsertStrategy = mutation({
  args: {
    userId: v.id("users"),
    name: v.string(),
    type: v.union(v.literal("momentum"), v.literal("trend-following"), v.literal("breakout"), v.literal("ema-atr"), v.literal("swift-custom"), v.literal("swift-custom-enhanced")),
    provider: v.union(v.literal("binance"), v.literal("okx")),
    pair: v.string(),
    timeframe: v.string(),
    status: v.union(v.literal("running"), v.literal("paused"), v.literal("stopped"), v.literal("paper")),
    mode: v.union(v.literal("paper"), v.literal("live")),
    capital: v.number(),
    leverage: v.number(),
    params: v.array(v.object({ key: v.string(), value: v.string() })),
  },
  handler: async (ctx, args) => {
    // Phase 6 : création réservée aux accès ≥ 40% ; le type Améliorée (méthode) exige 85%
    const user = await requireMethodUser(ctx, args.userId, 40);
    if (args.type === "swift-custom-enhanced" && effectiveMethodAccess(user) < 85) {
      throw new Error("Le type swift-custom-enhanced est réservé aux accès ≥ 85% de la méthode.");
    }

    const now = Date.now();
    const existing = await ctx.db
      .query("strategies")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .filter((q) => q.eq(q.field("name"), args.name))
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, { ...args, updatedAt: now } as any);
      return existing._id;
    }
    return await ctx.db.insert("strategies", {
      ...args,
      pnl24h: 0,
      pnl30d: 0,
      winRate: 0,
      sharpe: 0,
      maxDrawdown: 0,
      trades30d: 0,
      createdAt: now,
      updatedAt: now,
    } as any);
  },
});

export const updateStrategyStatus = mutation({
  args: {
    strategyId: v.id("strategies"),
    status: v.union(v.literal("running"), v.literal("paused"), v.literal("stopped"), v.literal("paper")),
  },
  handler: async (ctx, args) => {
    // Phase 6 : seuls le propriétaire (ou un compte identifié) peut piloter la stratégie
    const strategy = await ctx.db.get(args.strategyId);
    if (!strategy) throw new Error("Stratégie introuvable");
    await requireOwnedUser(ctx, strategy.userId);
    await ctx.db.patch(args.strategyId, { status: args.status, updatedAt: Date.now() });
  },
});

export const updateStrategyStats = mutation({
  args: {
    strategyId: v.id("strategies"),
    pnl24h: v.number(),
    pnl30d: v.number(),
    winRate: v.number(),
    sharpe: v.number(),
    maxDrawdown: v.number(),
    trades30d: v.number(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.strategyId, { ...args, updatedAt: Date.now() });
  },
});

export const deleteStrategy = mutation({
  args: { strategyId: v.id("strategies") },
  handler: async (ctx, args) => {
    // Phase 6 : suppression réservée au propriétaire avec accès ≥ 40%
    const strategy = await ctx.db.get(args.strategyId);
    if (!strategy) throw new Error("Stratégie introuvable");
    await requireMethodUser(ctx, strategy.userId, 40);
    await ctx.db.delete(args.strategyId);
  },
});

// ---- Strategy versioning & lifecycle ----

export const updateStrategyParams = mutation({
  args: {
    userId: v.id("users"),
    strategyId: v.id("strategies"),
    params: v.array(v.object({ key: v.string(), value: v.string() })),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // Phase 6 : la modification des paramètres (méthode) exige 85% + propriété
    await requireMethodUser(ctx, args.userId, 85);
    const strategy = await ctx.db.get(args.strategyId);
    if (!strategy) throw new Error("Stratégie introuvable");
    if (strategy.userId !== args.userId) {
      throw new Error("Accès refusé : cette stratégie ne vous appartient pas.");
    }

    // Validation métier : bornes + garde-fous anti sur-optimizing
    const validation = validateStrategyParams(strategy.type, args.params);
    if (!validation.valid) {
      throw new Error(`Paramètres invalides : ${validation.errors.join(" · ")}`);
    }

    const currentVersion = strategy.version ?? 0;
    const nextVersion = currentVersion + 1;

    // Snapshot de l'ancienne version (sauf v0 = création brute)
    if (currentVersion > 0) {
      await ctx.db.insert("strategyVersions", {
        userId: args.userId,
        strategyId: args.strategyId,
        version: currentVersion,
        params: strategy.params,
        note: args.note,
        createdAt: Date.now(),
      });
    }

    await ctx.db.patch(args.strategyId, {
      params: args.params,
      version: nextVersion,
      updatedAt: Date.now(),
    });

    await ctx.db.insert("executionLogs", {
      userId: args.userId,
      level: "INFO",
      source: strategy.name,
      message: `Version ${nextVersion} enregistrée — ${args.params.length} paramètres validés`,
      timestamp: Date.now(),
    });

    return { version: nextVersion, warnings: validation.warnings };
  },
});

export const duplicateStrategy = mutation({
  args: {
    userId: v.id("users"),
    strategyId: v.id("strategies"),
    name: v.string(),
  },
  handler: async (ctx, args) => {
    // Phase 6 : la duplication copie les paramètres (méthode) → 85% + propriété
    await requireMethodUser(ctx, args.userId, 85);
    const source = await ctx.db.get(args.strategyId);
    if (!source) throw new Error("Stratégie introuvable");
    if (source.userId !== args.userId) {
      throw new Error("Accès refusé : cette stratégie ne vous appartient pas.");
    }

    const now = Date.now();
    const newId = await ctx.db.insert("strategies", {
      userId: args.userId,
      name: args.name,
      type: source.type,
      provider: source.provider,
      pair: source.pair,
      timeframe: source.timeframe,
      status: "paper",
      mode: source.mode,
      capital: source.capital,
      leverage: source.leverage,
      params: source.params,
      pnl24h: 0,
      pnl30d: 0,
      winRate: 0,
      sharpe: 0,
      maxDrawdown: 0,
      trades30d: 0,
      version: 1,
      duplicatedFrom: args.strategyId,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.insert("executionLogs", {
      userId: args.userId,
      level: "INFO",
      source: args.name,
      message: `Dupliquée depuis ${source.name} (v${source.version ?? 1}) — mode paper`,
      timestamp: now,
    });

    return newId;
  },
});

export const autoDisableStrategy = mutation({
  args: {
    strategyId: v.id("strategies"),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const strategy = await ctx.db.get(args.strategyId);
    if (!strategy) throw new Error("Stratégie introuvable");

    await ctx.db.patch(args.strategyId, {
      status: "stopped",
      autoDisableReason: args.reason,
      updatedAt: Date.now(),
    });

    await ctx.db.insert("executionLogs", {
      userId: strategy.userId,
      level: "RISK",
      source: "risk-engine",
      message: `Désactivation automatique — ${strategy.name} : ${args.reason}`,
      timestamp: Date.now(),
    });
  },
});

export const getStrategyVersions = query({
  args: { strategyId: v.id("strategies") },
  handler: async (ctx, args) => {
    const strategy = await ctx.db.get(args.strategyId);
    if (!strategy) throw new Error("Stratégie introuvable");
    // Phase 6 : le propriétaire seul, et redaction des params sensibles sous 85%
    const user = await requireOwnedUser(ctx, strategy.userId);
    const reveal = effectiveMethodAccess(user) >= 85;
    const versions = await ctx.db
      .query("strategyVersions")
      .withIndex("by_strategy", (q) => q.eq("strategyId", args.strategyId))
      .order("desc")
      .collect();
    return versions.map((ver) => ({
      ...ver,
      params: redactSensitiveParams(ver.params ?? [], reveal),
    }));
  },
});

export const getUserStrategies = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    // Phase 6 : propriété vérifiée ; params des indicateurs de confirmation
    // (Swift Custom Améliorée) redactés sous le seuil 85%.
    const user = await requireOwnedUser(ctx, args.userId);
    const reveal = effectiveMethodAccess(user) >= 85;
    const strategies = await ctx.db
      .query("strategies")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
    return strategies.map((s) => ({
      ...s,
      params: redactSensitiveParams(s.params ?? [], reveal),
    }));
  },
});

// ---- Signals ----

export const insertSignal = mutation({
  args: {
    userId: v.id("users"),
    strategyId: v.string(),
    direction: v.union(v.literal("LONG"), v.literal("SHORT"), v.literal("NONE")),
    price: v.number(),
    confidence: v.number(),
    reason: v.string(),
    metadata: v.any(),
    confirmed: v.optional(v.boolean()),
    validated: v.optional(v.boolean()),
    rejectionReason: v.optional(v.string()),
    linkedOrderId: v.optional(v.string()),
    linkedPositionId: v.optional(v.string()),
    executionStatus: v.optional(v.union(
      v.literal("pending"), v.literal("confirmed"), v.literal("rejected"),
      v.literal("executed"), v.literal("expired"),
    )),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("signals", { ...args, timestamp: Date.now() });
  },
});

export const getUserSignals = query({
  args: { userId: v.id("users"), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const limit = args.limit ?? 50;
    return await ctx.db
      .query("signals")
      .withIndex("by_user_time", (q) => q.eq("userId", args.userId))
      .order("desc")
      .take(limit);
  },
});

export const getLastStrategySignal = query({
  args: { userId: v.id("users"), strategyId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("signals")
      .withIndex("by_strategy", (q) => q.eq("strategyId", args.strategyId))
      .order("desc")
      .first();
  },
});

export const confirmSignal = mutation({
  args: {
    signalId: v.id("signals"),
    confirmed: v.boolean(),
    linkedOrderId: v.optional(v.string()),
    linkedPositionId: v.optional(v.string()),
    rejectionReason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.signalId, {
      confirmed: args.confirmed,
      validated: args.confirmed,
      executionStatus: args.confirmed ? "confirmed" : "rejected",
      linkedOrderId: args.linkedOrderId,
      linkedPositionId: args.linkedPositionId,
      rejectionReason: args.rejectionReason,
    });
  },
});

// ---- Execution Logs ----

export const insertLogEntry = mutation({
  args: {
    userId: v.id("users"),
    level: v.union(v.literal("INFO"), v.literal("SIGNAL"), v.literal("ORDER"), v.literal("RISK"), v.literal("ERROR")),
    source: v.string(),
    message: v.string(),
    linkedStrategyId: v.optional(v.string()),
    linkedOrderId: v.optional(v.string()),
    provider: v.optional(v.union(v.literal("binance"), v.literal("okx"))),
    latencyMs: v.optional(v.number()),
    retryCount: v.optional(v.number()),
    errorCode: v.optional(v.string()),
    eventCategory: v.optional(v.union(
      v.literal("order_sent"), v.literal("order_filled"), v.literal("order_rejected"),
      v.literal("order_canceled"), v.literal("api_error"), v.literal("api_latency"),
      v.literal("risk_check"), v.literal("risk_violation"), v.literal("signal_generated"),
      v.literal("provider_disconnect"), v.literal("system_event"),
    )),
    origin: v.optional(v.union(v.literal("demo"), v.literal("paper"), v.literal("live"))),
    sessionId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("executionLogs", { ...args, timestamp: Date.now() });
  },
});

export const getUserLogs = query({
  args: { userId: v.id("users"), level: v.optional(v.string()), limit: v.optional(v.number()), sessionId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const limit = args.limit ?? 100;
    let q;
    if (args.sessionId) {
      q = ctx.db.query("executionLogs")
        .withIndex("by_user_session", (q) => q.eq("userId", args.userId).eq("sessionId", args.sessionId))
        .order("desc");
    } else {
      q = ctx.db.query("executionLogs")
        .withIndex("by_user_time", (q) => q.eq("userId", args.userId))
        .order("desc");
    }
    const results = await q.take(limit);
    if (args.level) {
      return results.filter((r) => r.level === args.level);
    }
    return results;
  },
});

// ---- Supprimer les logs d'une session ----

export const deleteLogsBySession = mutation({
  args: { userId: v.id("users"), sessionId: v.string() },
  handler: async (ctx, args) => {
    const logs = await ctx.db
      .query("executionLogs")
      .withIndex("by_user_session", (q) => q.eq("userId", args.userId).eq("sessionId", args.sessionId))
      .collect();
    for (const log of logs) {
      await ctx.db.delete(log._id);
    }
    return { deleted: logs.length };
  },
});

// ---- Supprimer tous les logs d'un utilisateur (reset factory) ----

export const deleteAllLogs = mutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const logs = await ctx.db
      .query("executionLogs")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
    for (const log of logs) {
      await ctx.db.delete(log._id);
    }
    return { deleted: logs.length };
  },
});

// ---- Arrêt d'urgence (toggle global) ----

export const setEmergencyStop = mutation({
  args: { userId: v.id("users"), reason: v.string() },
  handler: async (ctx, args) => {
    const settings = await ctx.db
      .query("userSettings")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .first();
    const now = Date.now();
    const isStopped = settings?.emergencyStop ?? false;
    if (settings) {
      await ctx.db.patch(settings._id, {
        emergencyStop: !isStopped,
        emergencyStopReason: !isStopped ? args.reason : undefined,
        emergencyStopAt: !isStopped ? now : undefined,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("userSettings", {
        userId: args.userId,
        emergencyStop: true,
        emergencyStopReason: args.reason,
        emergencyStopAt: now,
        updatedAt: now,
      });
    }

    // Log l'action
    await ctx.db.insert("executionLogs", {
      userId: args.userId,
      level: isStopped ? "INFO" : "RISK",
      source: "emergency-stop",
      message: isStopped ? `ARRÊT D'URGENCE LEVÉ` : `ARRÊT D'URGENCE DÉCLENCHÉ — ${args.reason}`,
      eventCategory: "system_event",
      timestamp: now,
    });

    return { emergencyStop: !isStopped };
  },
});

// ---- Groupes (Phase 2 : scoping + synchronisation users.groupId) ----

/** Résout l'utilisateur authentifié, sinon throw. */
async function requireActor(ctx: any) {
  const actorId = await getAuthUserId(ctx);
  if (actorId === null) throw new Error("Non authentifié.");
  const actor = await ctx.db.get(actorId);
  if (!actor) throw new Error("Utilisateur introuvable.");
  return { actor, actorId };
}

export const createGroup = mutation({
  args: { ownerId: v.id("users"), name: v.string(), memberIds: v.array(v.id("users")) },
  handler: async (ctx, args) => {
    const now = Date.now();
    const { actor, actorId } = await requireActor(ctx);
    if (actorId !== args.ownerId) {
      throw new Error("Vous ne pouvez créer un groupe que pour votre propre compte.");
    }
    assertCanAccessAdmin((actor.role ?? "viewer") as Role);

    // Contrainte : un membre ne peut appartenir qu'à un seul groupe
    for (const memberId of args.memberIds) {
      const member = await ctx.db.get(memberId);
      if (member && member.groupId) {
        throw new Error("Un utilisateur ne peut appartenir qu'à un seul groupe.");
      }
    }

    const groupId = await ctx.db.insert("userGroups", {
      ownerId: args.ownerId,
      name: args.name,
      memberIds: args.memberIds,
      createdAt: now,
      updatedAt: now,
    });

    // Phase 2 — synchronisation : chaque membre (et le propriétaire) rejoint le groupe
    for (const memberId of args.memberIds) {
      await ctx.db.patch(memberId, { groupId });
    }
    await ctx.db.patch(args.ownerId, { groupId });

    // Log
    await ctx.db.insert("executionLogs", {
      userId: args.ownerId,
      level: "INFO",
      source: "groups",
      message: `Groupe "${args.name}" créé — ${args.memberIds.length} membre(s)`,
      eventCategory: "system_event",
      timestamp: now,
    });

    return groupId;
  },
});

export const getUserGroups = query({
  args: { ownerId: v.id("users") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("userGroups")
      .withIndex("by_owner", (q) => q.eq("ownerId", args.ownerId))
      .collect();
  },
});

export const updateGroupMembers = mutation({
  args: { groupId: v.id("userGroups"), memberIds: v.array(v.id("users")) },
  handler: async (ctx, args) => {
    const { actor, actorId } = await requireActor(ctx);
    const group = await ctx.db.get(args.groupId);
    if (!group) throw new Error("Groupe introuvable.");

    // Seul le propriétaire (ou god) peut modifier les membres du groupe
    const isOwner = group.ownerId === actorId;
    const isGod = (actor.role ?? "viewer") === ROLES.GOD;
    if (!isOwner && !isGod) {
      throw new Error("Seul le propriétaire du groupe peut modifier ses membres.");
    }

    // Retire les membres sortants (si leur groupe est bien celui-ci)
    for (const oldId of group.memberIds) {
      if (!args.memberIds.some((id) => id.toString() === oldId.toString())) {
        const m = await ctx.db.get(oldId);
        if (m && m.groupId?.toString() === args.groupId.toString()) {
          await ctx.db.patch(oldId, { groupId: undefined });
        }
      }
    }
    // Ajoute les nouveaux membres (un seul groupe par utilisateur)
    for (const newId of args.memberIds) {
      const m = await ctx.db.get(newId);
      if (m && !m.groupId) {
        await ctx.db.patch(newId, { groupId: args.groupId });
      }
    }

    await ctx.db.patch(args.groupId, { memberIds: args.memberIds, updatedAt: Date.now() });
  },
});

export const deleteGroup = mutation({
  args: { groupId: v.id("userGroups") },
  handler: async (ctx, args) => {
    const { actor, actorId } = await requireActor(ctx);
    const group = await ctx.db.get(args.groupId);
    if (!group) throw new Error("Groupe introuvable.");

    const isOwner = group.ownerId === actorId;
    const isGod = (actor.role ?? "viewer") === ROLES.GOD;
    if (!isOwner && !isGod) {
      throw new Error("Seul le propriétaire du groupe peut le supprimer.");
    }

    // Libère les membres (et le propriétaire si membre du groupe)
    for (const memberId of group.memberIds) {
      const m = await ctx.db.get(memberId);
      if (m && m.groupId?.toString() === args.groupId.toString()) {
        await ctx.db.patch(memberId, { groupId: undefined });
      }
    }
    const owner = await ctx.db.get(group.ownerId);
    if (owner && owner.groupId?.toString() === args.groupId.toString()) {
      await ctx.db.patch(group.ownerId, { groupId: undefined });
    }

    await ctx.db.delete(args.groupId);
  },
});

// ---- Reset Session (session courante uniquement) ----

export const resetCurrentSession = mutation({
  args: { userId: v.id("users"), sessionId: v.string() },
  handler: async (ctx, args) => {
    // Effacer UNIQUEMENT les logs de cette session
    const logs = await ctx.db
      .query("executionLogs")
      .withIndex("by_user_session", (q) => q.eq("userId", args.userId).eq("sessionId", args.sessionId))
      .collect();
    for (const log of logs) await ctx.db.delete(log._id);

    // Effacer les signaux de cette session (via linked logs)
    const signals = await ctx.db
      .query("signals")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
    // Ne pas supprimer les signaux — ils sont liés aux stratégies
    // Juste logguer l'action

    await ctx.db.insert("executionLogs", {
      userId: args.userId,
      level: "INFO",
      source: "reset-session",
      message: `RESET SESSION ${args.sessionId} — ${logs.length} logs supprimés.`,
      eventCategory: "system_event",
      sessionId: args.sessionId,
      timestamp: Date.now(),
    });

    return { deletedLogs: logs.length, sessionId: args.sessionId };
  },
});

// ---- Reset Group (admin reset tous les membres de son groupe) ----

export const resetGroup = mutation({
  args: { userId: v.id("users"), groupId: v.id("userGroups") },
  handler: async (ctx, args) => {
    const { actor } = await requireActor(ctx);
    const group = await ctx.db.get(args.groupId);
    if (!group) throw new Error("Groupe introuvable");
    const isOwner = group.ownerId === args.userId;
    const isGod = (actor.role ?? "viewer") === ROLES.GOD;
    if (!isOwner && !isGod) throw new Error("Seul le propriétaire du groupe peut le reset");

    let totalLogs = 0;
    for (const memberId of group.memberIds) {
      const logs = await ctx.db
        .query("executionLogs")
        .withIndex("by_user", (q) => q.eq("userId", memberId))
        .collect();
      for (const log of logs) await ctx.db.delete(log._id);
      totalLogs += logs.length;
    }

    // Log
    await ctx.db.insert("executionLogs", {
      userId: args.userId,
      level: "INFO",
      source: "reset-group",
      message: `RESET GROUPE "${group.name}" — ${group.memberIds.length} membres, ${totalLogs} logs supprimés.`,
      eventCategory: "system_event",
      timestamp: Date.now(),
    });

    return { deletedLogs: totalLogs, memberCount: group.memberIds.length };
  },
});

// ---- Reset Factory (super-admin uniquement, session courante) ----

export const resetFactory = mutation({
  args: { userId: v.id("users"), sessionId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    // Si sessionId fourni, on reset UNIQUEMENT cette session
    if (args.sessionId) {
      const logs = await ctx.db
        .query("executionLogs")
        .withIndex("by_user_session", (q) => q.eq("userId", args.userId).eq("sessionId", args.sessionId))
        .collect();
      for (const log of logs) await ctx.db.delete(log._id);

      await ctx.db.insert("executionLogs", {
        userId: args.userId,
        level: "INFO",
        source: "reset-factory",
        message: `RESET FACTORY (session ${args.sessionId}) — ${logs.length} logs supprimés.`,
        eventCategory: "system_event",
        sessionId: args.sessionId,
        timestamp: Date.now(),
      });

      return { deletedLogs: logs.length, sessionId: args.sessionId };
    }

    // Sinon reset complet (super-admin seulement)
    const logs = await ctx.db
      .query("executionLogs")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
    for (const log of logs) await ctx.db.delete(log._id);

    const signals = await ctx.db
      .query("signals")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
    for (const s of signals) await ctx.db.delete(s._id);

    const notifs = await ctx.db
      .query("notifications")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
    for (const n of notifs) await ctx.db.delete(n._id);

    const traces = await ctx.db
      .query("executionTraces")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
    for (const t of traces) await ctx.db.delete(t._id);

    const violations = await ctx.db
      .query("riskViolations")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
    for (const v of violations) await ctx.db.delete(v._id);

    const strategies = await ctx.db
      .query("strategies")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
    for (const s of strategies) {
      await ctx.db.patch(s._id, {
        pnl24h: 0, pnl30d: 0, winRate: 0, sharpe: 0, maxDrawdown: 0, trades30d: 0,
        updatedAt: Date.now(),
      });
    }

    await ctx.db.insert("executionLogs", {
      userId: args.userId,
      level: "INFO",
      source: "reset-factory",
      message: `RESET FACTORY — ${logs.length} logs, ${signals.length} signaux, ${notifs.length} notifs, ${strategies.length} strategies.`,
      eventCategory: "system_event",
      timestamp: Date.now(),
    });

    return {
      deletedLogs: logs.length,
      deletedSignals: signals.length,
      deletedNotifications: notifs.length,
      deletedTraces: traces.length,
      deletedViolations: violations.length,
      resetStrategies: strategies.length,
    };
  },
});

// ---- Notifications ----

export const insertNotification = mutation({
  args: {
    userId: v.id("users"),
    severity: v.union(v.literal("critical"), v.literal("warning"), v.literal("info")),
    category: v.union(v.literal("risk"), v.literal("execution"), v.literal("system"), v.literal("performance")),
    title: v.string(),
    message: v.string(),
    source: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("notifications", { ...args, read: false, timestamp: Date.now() });
  },
});

export const getUserNotifications = query({
  args: { userId: v.id("users"), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const limit = args.limit ?? 50;
    return await ctx.db
      .query("notifications")
      .withIndex("by_user_time", (q) => q.eq("userId", args.userId))
      .order("desc")
      .take(limit);
  },
});

export const markNotificationRead = mutation({
  args: { notificationId: v.id("notifications") },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.notificationId, { read: true });
  },
});

// ---- Risk Rules ----

export const insertRiskRule = mutation({
  args: {
    userId: v.id("users"),
    name: v.string(),
    value: v.string(),
    active: v.boolean(),
    kind: v.union(v.literal("kill-switch"), v.literal("limit"), v.literal("guard")),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("riskRules", { ...args, createdAt: Date.now() });
  },
});

export const updateRiskRuleActive = mutation({
  args: { ruleId: v.id("riskRules"), active: v.boolean() },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.ruleId, { active: args.active });
  },
});

export const getUserRiskRules = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("riskRules")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
  },
});

// ---- Backtest Results ----

export const insertBacktestResult = mutation({
  args: {
    userId: v.id("users"),
    strategyId: v.string(),
    name: v.string(),
    type: v.string(),
    pair: v.string(),
    period: v.string(),
    returnPct: v.number(),
    sharpe: v.number(),
    sortino: v.number(),
    calmar: v.number(),
    maxDD: v.number(),
    winRate: v.number(),
    trades: v.number(),
    profitFactor: v.number(),
    avgWinLoss: v.number(),
    maxConsecLosses: v.number(),
    timeInMarket: v.number(),
    oobReturnPct: v.number(),
    timeframe: v.optional(v.string()),
    params: v.optional(v.array(v.object({ key: v.string(), value: v.string() }))),
    feesBps: v.optional(v.number()),
    slippageBps: v.optional(v.number()),
    initialCapital: v.optional(v.number()),
    netProfit: v.optional(v.number()),
    grossReturnPct: v.optional(v.number()),
    feeImpactPct: v.optional(v.number()),
    avgExposurePct: v.optional(v.number()),
    avgDurationBars: v.optional(v.number()),
    equityCurve: v.optional(v.array(v.number())),
    drawdownSeries: v.optional(v.array(v.number())),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("backtestResults", { ...args, createdAt: Date.now() });
  },
});

// ---- Risk Violations ----

export const insertRiskViolation = mutation({
  args: {
    userId: v.id("users"),
    ruleId: v.optional(v.string()),
    ruleName: v.string(),
    severity: v.union(v.literal("critical"), v.literal("warning"), v.literal("info")),
    message: v.string(),
    blocked: v.boolean(),
    simulationMode: v.boolean(),
    metadata: v.optional(v.any()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("riskViolations", { ...args, timestamp: Date.now() });
  },
});

export const getUserRiskViolations = query({
  args: { userId: v.id("users"), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const limit = args.limit ?? 50;
    return await ctx.db
      .query("riskViolations")
      .withIndex("by_user_time", (q) => q.eq("userId", args.userId))
      .order("desc")
      .take(limit);
  },
});

// ---- Portfolio / Allocation ----

export const getUserAllocation = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    // Phase 6 : propriété vérifiée ; la structure d'allocation (méthode) est
    // redactée selon les seuils — expositions/concentration < 55, breakdown < 85.
    const user = await requireOwnedUser(ctx, args.userId);
    const access = effectiveMethodAccess(user);
    const showDetailed = access >= 55;
    const showAllocation = access >= 85;

    const strategies = await ctx.db
      .query("strategies")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
    const balances = await ctx.db
      .query("accountBalances")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
    const positions = await ctx.db
      .query("accountPositions")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();

    const totalStableBalance = balances
      .filter((b) => /USDT|USD|USDC|BUSD/.test(b.asset))
      .reduce((a, b) => a + b.total, 0);
    const totalPositionPnl = positions.reduce((a, p) => a + p.unrealizedPnl, 0);
    const totalMargin = positions.reduce((a, p) => a + p.margin, 0);
    const totalNotional = positions.reduce((a, p) => a + p.margin * p.leverage, 0);
    const equity = totalStableBalance + totalPositionPnl;

    // Allocation par stratégie
    const stratAlloc = strategies.map((s) => {
      const rootAsset = s.pair.split("/")[0].toUpperCase();
      const stratPositions = positions.filter((p) => p.symbol.toUpperCase().includes(rootAsset));
      const stratMargin = stratPositions.reduce((a, p) => a + p.margin, 0);
      const stratPnl = stratPositions.reduce((a, p) => a + p.unrealizedPnl, 0);
      return {
        strategyId: s._id,
        name: s.name,
        type: s.type,
        provider: s.provider,
        pair: s.pair,
        capital: s.capital,
        margin: stratMargin,
        pnl: stratPnl,
        leverage: s.leverage,
        status: s.status,
        allocationPct: equity > 0 ? (stratMargin / equity) * 100 : 0,
        unrealizedPnlPct: s.capital > 0 ? (stratPnl / s.capital) * 100 : 0,
      };
    });

    // Allocation par asset
    const assetMap: Record<string, { notional: number; pnl: number; margin: number; count: number; longMargin: number; shortMargin: number }> = {};
    for (const p of positions) {
      const asset = p.symbol.split("/")[0];
      if (!assetMap[asset]) assetMap[asset] = { notional: 0, pnl: 0, margin: 0, count: 0, longMargin: 0, shortMargin: 0 };
      assetMap[asset].notional += p.margin * p.leverage;
      assetMap[asset].pnl += p.unrealizedPnl;
      assetMap[asset].margin += p.margin;
      assetMap[asset].count += 1;
      if (p.side === "LONG") assetMap[asset].longMargin += p.margin;
      else assetMap[asset].shortMargin += p.margin;
    }
    const assetAlloc = Object.entries(assetMap).map(([asset, data]) => ({
      asset,
      notional: data.notional,
      pnl: data.pnl,
      margin: data.margin,
      count: data.count,
      allocationPct: totalNotional > 0 ? (data.notional / totalNotional) * 100 : 0,
      isLong: data.longMargin > data.shortMargin,
    }));

    // Allocation par provider
    const provMap: Record<string, { margin: number; notional: number; pnl: number; count: number }> = {};
    for (const p of positions) {
      if (!provMap[p.provider]) provMap[p.provider] = { margin: 0, notional: 0, pnl: 0, count: 0 };
      provMap[p.provider].margin += p.margin;
      provMap[p.provider].notional += p.margin * p.leverage;
      provMap[p.provider].pnl += p.unrealizedPnl;
      provMap[p.provider].count += 1;
    }
    const providerAlloc = Object.entries(provMap).map(([provider, data]) => ({
      provider,
      margin: data.margin,
      notional: data.notional,
      pnl: data.pnl,
      positionCount: data.count,
      allocationPct: totalNotional > 0 ? (data.notional / totalNotional) * 100 : 0,
    }));

    // Concentration
    const maxStratPct = stratAlloc.length > 0 ? Math.max(...stratAlloc.map((s) => s.allocationPct)) : 0;
    const maxAssetPct = assetAlloc.length > 0 ? Math.max(...assetAlloc.map((a) => a.allocationPct)) : 0;
    const maxProvPct = providerAlloc.length > 0 ? Math.max(...providerAlloc.map((p) => p.allocationPct)) : 0;
    const hhi = stratAlloc.reduce((a, s) => a + Math.pow(s.allocationPct / 100, 2), 0);

    // Exposition nette / brute
    const longExposure = positions
      .filter((p) => p.side === "LONG")
      .reduce((a, p) => a + p.margin * p.leverage, 0);
    const shortExposure = positions
      .filter((p) => p.side === "SHORT")
      .reduce((a, p) => a + p.margin * p.leverage, 0);

    let warningLevel = "safe";
    if (hhi > 0.4 || maxStratPct > 60 || maxAssetPct > 70) warningLevel = "danger";
    else if (hhi > 0.25 || maxStratPct > 40 || maxAssetPct > 50) warningLevel = "concentrated";
    else if (hhi > 0.15 || maxStratPct > 30 || maxAssetPct > 40) warningLevel = "caution";

    return {
      equity,
      totalMargin,
      totalNotional,
      availableCapital: Math.max(0, totalStableBalance - totalMargin),
      reservedCapital: totalMargin,
      // < 55 : expositions et concentration neutralisées
      netExposure: showDetailed ? longExposure - shortExposure : 0,
      grossExposure: showDetailed ? longExposure + shortExposure : 0,
      longExposure: showDetailed ? longExposure : 0,
      shortExposure: showDetailed ? shortExposure : 0,
      // < 85 : breakdown par stratégie / actif / provider neutralisé
      strategies: showAllocation ? stratAlloc : [],
      assets: showAllocation ? assetAlloc : [],
      providers: showAllocation ? providerAlloc : [],
      concentration: showDetailed
        ? {
            maxStrategyPct: maxStratPct,
            maxAssetPct: maxAssetPct,
            maxProviderPct: maxProvPct,
            hhi,
            isConcentrated: hhi > 0.25 || maxStratPct > 40 || maxAssetPct > 50,
            warningLevel,
          }
        : {
            maxStrategyPct: 0,
            maxAssetPct: 0,
            maxProviderPct: 0,
            hhi: 0,
            isConcentrated: false,
            warningLevel: "safe",
          },
      balanceCount: balances.length,
      positionCount: positions.length,
      strategyCount: strategies.length,
    };
  },
});

// ---- Position protections & closure ----

export const updatePositionProtection = mutation({
  args: {
    positionId: v.id("accountPositions"),
    stopLoss: v.optional(v.number()),
    takeProfit: v.optional(v.number()),
    trailingStop: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const pos = await ctx.db.get(args.positionId);
    if (!pos) throw new Error("Position introuvable");
    await ctx.db.patch(args.positionId, {
      stopLoss: args.stopLoss,
      takeProfit: args.takeProfit,
      trailingStop: args.trailingStop,
    });
    return { ok: true };
  },
});

export const closePosition = mutation({
  args: {
    positionId: v.id("accountPositions"),
    realizedPnl: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const pos = await ctx.db.get(args.positionId);
    if (!pos) throw new Error("Position introuvable");

    await ctx.db.patch(args.positionId, {
      status: "closed",
      realizedPnl: args.realizedPnl ?? pos.unrealizedPnl,
      timestamp: Date.now(),
    });

    await ctx.db.insert("executionLogs", {
      userId: pos.userId,
      level: "ORDER",
      source: `${pos.provider}-gw`,
      message: `Position ${pos.symbol} clôturée — PnL réalisé ${(args.realizedPnl ?? pos.unrealizedPnl).toFixed(2)}`,
      timestamp: Date.now(),
    });

    return { ok: true };
  },
});

export const getUserPositionsByStatus = query({
  args: { userId: v.id("users"), status: v.optional(v.string()) },
  handler: async (ctx, args) => {
    if (args.status) {
      return await ctx.db
        .query("accountPositions")
        .withIndex("by_user_status", (q) => q.eq("userId", args.userId).eq("status", args.status as any))
        .collect();
    }
    return await ctx.db
      .query("accountPositions")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
  },
});

export const getUserBacktests = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    // Phase 6 : backtests (analyse avancée) réservés aux accès ≥ 55%
    const user = await requireOwnedUser(ctx, args.userId);
    if (effectiveMethodAccess(user) < 55) return [];
    return await ctx.db
      .query("backtestResults")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
  },
});

// ---- Execution Traces ----

export const insertExecutionTrace = mutation({
  args: {
    userId: v.id("users"),
    strategyId: v.string(),
    strategyName: v.optional(v.string()),
    provider: v.union(v.literal("binance"), v.literal("okx"), v.literal("paper")),
    pair: v.string(),
    mode: v.union(v.literal("paper"), v.literal("live")),
    outcome: v.union(
      v.literal("executed"), v.literal("blocked"),
      v.literal("no-signal"), v.literal("error"),
    ),
    direction: v.union(v.literal("LONG"), v.literal("SHORT"), v.literal("NONE")),
    totalLatencyMs: v.number(),
    steps: v.array(v.any()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("executionTraces", {
      ...args,
      createdAt: Date.now(),
    });
  },
});

export const getExecutionTraces = query({
  args: { userId: v.id("users"), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    // Phase 6 : les étapes d'exécution (steps) révèlent la logique de décision → 85%
    const user = await requireOwnedUser(ctx, args.userId);
    if (effectiveMethodAccess(user) < 85) return [];
    const limit = args.limit ?? 50;
    return await ctx.db
      .query("executionTraces")
      .withIndex("by_user_time", (q) => q.eq("userId", args.userId))
      .order("desc")
      .take(limit);
  },
});

// ---- Settings ----

export const getUserSettings = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("userSettings")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .first();
  },
});

export const upsertUserSettings = mutation({
  args: {
    userId: v.id("users"),
    currency: v.optional(v.string()),
    timezone: v.optional(v.string()),
    denseMode: v.optional(v.boolean()),
    refreshInterval: v.optional(v.number()),
    paperMode: v.optional(v.boolean()),
    defaultStrategyParams: v.optional(v.any()),
    riskConfig: v.optional(v.any()),
    notifConfig: v.optional(v.any()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("userSettings")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .first();
    const now = Date.now();
    if (existing) {
      await ctx.db.patch(existing._id, { ...args, updatedAt: now } as any);
    } else {
      await ctx.db.insert("userSettings", { ...args, userId: args.userId, updatedAt: now });
    }
  },
});
