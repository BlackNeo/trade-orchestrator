import { authTables } from "@convex-dev/auth/server";
import { defineSchema, defineTable } from "convex/server";
import { Infer, v } from "convex/values";

// Hiérarchie des rôles (RBAC v3) :
//   god (global, compte 0 "admin") > super_admin (groupe) > master > admin > moderator > viewer
// Les rangs 2 (guest) et 1 (disabled) seront ajoutés dans les phases suivantes.
export const ROLES = {
  GOD: "god",
  SUPER_ADMIN: "super_admin",
  MASTER: "master",
  ADMIN: "admin",
  MODERATOR: "moderator",
  VIEWER: "viewer",
} as const;

export const roleValidator = v.union(
  v.literal(ROLES.GOD),
  v.literal(ROLES.SUPER_ADMIN),
  v.literal(ROLES.MASTER),
  v.literal(ROLES.ADMIN),
  v.literal(ROLES.MODERATOR),
  v.literal(ROLES.VIEWER),
);
export type Role = Infer<typeof roleValidator>;

// Rang numérique pour comparer les rôles (plus grand = plus puissant)
export const ROLE_RANK: Record<Role, number> = {
  god: 8,
  super_admin: 7,
  master: 6,
  admin: 5,
  moderator: 4,
  viewer: 3,
};

// % de méthode exposée par défaut selon le rôle (plan de masquage v3) :
//   viewer 20% · moderator 30% · admin 40% · master 55% ·
//   super_admin 85% (tout sauf indicateurs de confirmation finaux + logique copilot) ·
//   god 100% (accès total).
// Valeur surchargeable par utilisateur (users.methodAccess).
export const METHOD_ACCESS_BY_ROLE: Record<Role, number> = {
  god: 100,
  super_admin: 85,
  master: 55,
  admin: 40,
  moderator: 30,
  viewer: 20,
};

/** % de méthode exposé par défaut pour un rôle donné. */
export function defaultMethodAccess(role: Role): number {
  return METHOD_ACCESS_BY_ROLE[role] ?? 20;
}

const schema = defineSchema(
  {
    // default auth tables using convex auth.
    ...authTables, // do not remove or modify

    // the users table is the default users table that is brought in by the authTables
    users: defineTable({
      name: v.optional(v.string()), // name of the user. do not remove
      image: v.optional(v.string()), // image of the user. do not remove
      email: v.optional(v.string()), // email of the user. do not remove
      emailVerificationTime: v.optional(v.number()), // email verification time. do not remove
      isAnonymous: v.optional(v.boolean()), // is the user anonymous. do not remove
      username: v.optional(v.string()), // username for PIN auth. do not remove

      role: v.optional(roleValidator), // role of the user. do not remove
      groupId: v.optional(v.id("userGroups")), // groupe (scoping) du user
      nominatedBy: v.optional(v.id("users")), // qui a nommé / promu ce compte
      methodAccess: v.optional(v.number()), // % de méthode exposé (20/30/40/55/100)
      contactEmail: v.optional(v.string()), // admin contact (hidden from viewer signup)
      disabledAt: v.optional(v.number()), // soft-delete timestamp
      disabledBy: v.optional(v.id("users")), // who disabled this user
      disabledReason: v.optional(v.string()),
    })
      .index("email", ["email"]) // index for the email. do not remove or modify
      .index("by_username", ["username"]) // index for the username. do not remove or modify
      .index("by_role", ["role"]),

    // --- Exchange API Keys ---
    exchangeKeys: defineTable({
      userId: v.id("users"),
      provider: v.union(v.literal("binance"), v.literal("okx")),
      label: v.string(),
      apiKey: v.string(),
      apiSecret: v.string(),
      passphrase: v.optional(v.string()), // OKX only
      env: v.union(v.literal("production"), v.literal("testnet")),
      permissions: v.array(v.string()), // permissions declared by the user (intent)
      isActive: v.boolean(),
      createdAt: v.number(),
      // --- Health / diagnostics (filled by diagnoseExchangeConnection) ---
      status: v.optional(
        v.union(
          v.literal("connected"),
          v.literal("disconnected"),
          v.literal("partial"),
          v.literal("error"),
          v.literal("unknown"),
        ),
      ),
      lastCheckedAt: v.optional(v.number()),
      lastError: v.optional(v.string()),
      latencyMs: v.optional(v.number()),
      detectedPermissions: v.optional(v.array(v.string())), // permissions verified against the API
    }).index("by_user", ["userId"])
      .index("by_user_provider", ["userId", "provider"]),

    // --- Cached market data ---
    marketTickers: defineTable({
      symbol: v.string(),
      provider: v.union(v.literal("binance"), v.literal("okx")),
      lastPrice: v.number(),
      price24hPct: v.number(),
      volume24h: v.number(),
      high24h: v.number(),
      low24h: v.number(),
      timestamp: v.number(),
    }).index("by_symbol", ["symbol"])
      .index("by_provider", ["provider"]),

    marketKlines: defineTable({
      symbol: v.string(),
      provider: v.union(v.literal("binance"), v.literal("okx")),
      interval: v.string(),
      open: v.number(),
      high: v.number(),
      low: v.number(),
      close: v.number(),
      volume: v.number(),
      openTime: v.number(),
    }).index("by_symbol_interval", ["symbol", "interval", "openTime"]),

    // --- Exchange execution limits (données publiques, sans clé) ---
    // Limites d'exécution récupérées depuis les endpoints PUBLICS
    // (Binance /fapi/v1/exchangeInfo, OKX /api/v5/public/instruments).
    // Jamais de clé API : le marché est séparé de l'exécution privée.
    exchangeLimits: defineTable({
      provider: v.union(v.literal("binance"), v.literal("okx")),
      symbol: v.string(), // format natif provider (BTCUSDT / BTC-USDT-SWAP)
      tickSize: v.number(),
      stepSize: v.number(),
      minNotional: v.number(),
      pricePrecision: v.number(),
      maxLeverage: v.optional(v.number()),
      updatedAt: v.number(),
    }).index("by_provider_symbol", ["provider", "symbol"]),

    // --- Account data ---
    accountBalances: defineTable({
      userId: v.id("users"),
      provider: v.union(v.literal("binance"), v.literal("okx")),
      asset: v.string(),
      free: v.number(),
      locked: v.number(),
      total: v.number(),
      usdValue: v.number(),
      timestamp: v.number(),
    }).index("by_user", ["userId"])
      .index("by_user_provider", ["userId", "provider"]),

    accountPositions: defineTable({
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
      timestamp: v.number(),
      // --- Gestion des positions (niveau produit) ---
      stopLoss: v.optional(v.number()),
      takeProfit: v.optional(v.number()),
      trailingStop: v.optional(v.number()),
      realizedPnl: v.optional(v.number()),
      status: v.optional(v.union(v.literal("open"), v.literal("closed"), v.literal("partial"))),
      openedAt: v.optional(v.number()),
    }).index("by_user", ["userId"])
      .index("by_user_provider", ["userId", "provider"])
      .index("by_user_status", ["userId", "status"]),

    accountOrders: defineTable({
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
      timestamp: v.number(),
      filledQty: v.optional(v.number()),
      avgFillPrice: v.optional(v.number()),
      linkedStrategyId: v.optional(v.string()),
      linkedPositionId: v.optional(v.string()),
      error: v.optional(v.string()),
      errorClass: v.optional(v.string()),
      retries: v.optional(v.number()),
      cancelable: v.optional(v.boolean()),
    }).index("by_user", ["userId"])
      .index("by_user_provider", ["userId", "provider"])
      .index("by_strategy", ["linkedStrategyId"]),

    // --- Business Tables ---

    strategies: defineTable({
      userId: v.id("users"),
      name: v.string(),
      type: v.union(
        v.literal("momentum"),
        v.literal("trend-following"),
        v.literal("breakout"),
        v.literal("ema-atr"),
        v.literal("swift-custom"),
      ),
      provider: v.union(v.literal("binance"), v.literal("okx")),
      pair: v.string(),
      timeframe: v.string(),
      status: v.union(
        v.literal("running"),
        v.literal("paused"),
        v.literal("stopped"),
        v.literal("paper"),
      ),
      mode: v.union(v.literal("paper"), v.literal("live")),
      capital: v.number(),
      leverage: v.number(),
      params: v.array(v.object({ key: v.string(), value: v.string() })),
      pnl24h: v.number(),
      pnl30d: v.number(),
      winRate: v.number(),
      sharpe: v.number(),
      maxDrawdown: v.number(),
      trades30d: v.number(),
      createdAt: v.number(),
      updatedAt: v.number(),
      // --- Versioning & anomalies ---
      version: v.optional(v.number()),
      autoDisableReason: v.optional(v.string()),
      duplicatedFrom: v.optional(v.string()),
    }).index("by_user", ["userId"])
      .index("by_user_status", ["userId", "status"]),

    // --- Historique des versions de stratégie ---
    strategyVersions: defineTable({
      userId: v.id("users"),
      strategyId: v.id("strategies"),
      version: v.number(),
      params: v.array(v.object({ key: v.string(), value: v.string() })),
      note: v.optional(v.string()),
      createdAt: v.number(),
    }).index("by_strategy", ["strategyId"])
      .index("by_user", ["userId"]),

    signals: defineTable({
      userId: v.id("users"),
      strategyId: v.string(),
      direction: v.union(v.literal("LONG"), v.literal("SHORT"), v.literal("NONE")),
      price: v.number(),
      confidence: v.number(),
      reason: v.string(),
      metadata: v.any(),
      timestamp: v.number(),
      // --- Enriched fields ---
      confirmed: v.optional(v.boolean()),
      validated: v.optional(v.boolean()),
      rejectionReason: v.optional(v.string()),
      linkedOrderId: v.optional(v.string()),
      linkedPositionId: v.optional(v.string()),
      executionStatus: v.optional(v.union(
        v.literal("pending"), v.literal("confirmed"), v.literal("rejected"),
        v.literal("executed"), v.literal("expired"),
      )),
    }).index("by_user", ["userId"])
      .index("by_strategy", ["strategyId"])
      .index("by_user_time", ["userId", "timestamp"]),

    executionLogs: defineTable({
      userId: v.id("users"),
      level: v.union(
        v.literal("INFO"), v.literal("SIGNAL"), v.literal("ORDER"), v.literal("RISK"), v.literal("ERROR"),
      ),
      source: v.string(),
      message: v.string(),
      timestamp: v.number(),
      // --- Enriched fields ---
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
      // --- Quelle source (démo / paper / live) ---
      origin: v.optional(v.union(
        v.literal("demo"), v.literal("paper"), v.literal("live"),
      )),
      // --- Identifiant de session (pour filtrage/suppression par session) ---
      sessionId: v.optional(v.string()),
    }).index("by_user", ["userId"])
      .index("by_user_session", ["userId", "sessionId"])
      .index("by_user_level", ["userId", "level"])
      .index("by_user_time", ["userId", "timestamp"]),

    notifications: defineTable({
      userId: v.id("users"),
      severity: v.union(
        v.literal("critical"),
        v.literal("warning"),
        v.literal("info"),
      ),
      category: v.union(
        v.literal("risk"),
        v.literal("execution"),
        v.literal("system"),
        v.literal("performance"),
      ),
      title: v.string(),
      message: v.string(),
      source: v.string(),
      read: v.boolean(),
      timestamp: v.number(),
    }).index("by_user", ["userId"])
      .index("by_user_read", ["userId", "read"])
      .index("by_user_time", ["userId", "timestamp"]),

    riskRules: defineTable({
      userId: v.id("users"),
      name: v.string(),
      value: v.string(),
      active: v.boolean(),
      kind: v.union(
        v.literal("kill-switch"),
        v.literal("limit"),
        v.literal("guard"),
      ),
      createdAt: v.number(),
    }).index("by_user", ["userId"]),

    riskViolations: defineTable({
      userId: v.id("users"),
      ruleId: v.optional(v.string()),
      ruleName: v.string(),
      severity: v.union(v.literal("critical"), v.literal("warning"), v.literal("info")),
      message: v.string(),
      blocked: v.boolean(),
      simulationMode: v.boolean(),
      metadata: v.optional(v.any()),
      timestamp: v.number(),
    }).index("by_user", ["userId"])
      .index("by_user_time", ["userId", "timestamp"]),

    executionTraces: defineTable({
      userId: v.id("users"),
      strategyId: v.string(),
      strategyName: v.optional(v.string()),
      provider: v.union(v.literal("binance"), v.literal("okx"), v.literal("paper")),
      pair: v.string(),
      mode: v.union(v.literal("demo"), v.literal("paper"), v.literal("live")),
      outcome: v.union(
        v.literal("executed"), v.literal("blocked"),
        v.literal("no-signal"), v.literal("error"),
      ),
      direction: v.union(v.literal("LONG"), v.literal("SHORT"), v.literal("NONE")),
      totalLatencyMs: v.number(),
      steps: v.array(v.any()),
      createdAt: v.number(),
    }).index("by_user", ["userId"])
      .index("by_strategy", ["strategyId"])
      .index("by_user_time", ["userId", "createdAt"]),

    // --- Groupes (admin+ peuvent créer des groupes de membres existants) ---
    userGroups: defineTable({
      ownerId: v.id("users"),
      name: v.string(),
      memberIds: v.array(v.id("users")),
      createdAt: v.number(),
      updatedAt: v.number(),
    }).index("by_owner", ["ownerId"])
      .index("by_member", ["memberIds"]),

    userSettings: defineTable({
      userId: v.id("users"),
      // --- Arrêt d'urgence ---
      emergencyStop: v.optional(v.boolean()),
      emergencyStopReason: v.optional(v.string()),
      emergencyStopAt: v.optional(v.number()),
      // --- Préférences ---
      currency: v.optional(v.string()),
      timezone: v.optional(v.string()),
      denseMode: v.optional(v.boolean()),
      refreshInterval: v.optional(v.number()),
      paperMode: v.optional(v.boolean()),
      defaultStrategyParams: v.optional(v.any()),
      riskConfig: v.optional(v.any()),
      notifConfig: v.optional(v.any()),
      // --- Demo mode config ---
      demoMode: v.optional(v.boolean()),
      demoConfig: v.optional(v.any()),
      // --- IRC (V3.3-FINAL) ---
      // 3 états : stop (off) / auto (spécifié par l'utilisateur) / manual (force manuelle)
      ircState: v.optional(v.union(v.literal("stop"), v.literal("auto"), v.literal("manual"))),
      // Provider par défaut : OKX (toggle manuel possible vers binance)
      ircProvider: v.optional(v.union(v.literal("okx"), v.literal("binance"))),
      // Legacy (conservé pour rétrocompatibilité) :
      ircEnabled: v.optional(v.boolean()),
      ircMode: v.optional(v.union(v.literal("observe"), v.literal("fullcontrol"))),
      ircCapitalTier: v.optional(
        v.union(v.literal("starter"), v.literal("small"), v.literal("standard"), v.literal("large")),
      ),
      ircMinDurationSec: v.optional(v.number()),
      ircMaxDurationSec: v.optional(v.number()),
      ircNotifyOnStart: v.optional(v.boolean()),
      ircNotifyOnStop: v.optional(v.boolean()),
      ircNotifyOnHalt: v.optional(v.boolean()),
      ircNotifyOnAutoTune: v.optional(v.boolean()),
      updatedAt: v.number(),
    }).index("by_user", ["userId"]),

    // ============================================================
    // VERROU D'INSTALLATION — bloque la promotion GOD tant qu'un code
    // de levée envoyé à l'email de secours (recoveryEmail, par
    // défaut general.zsd@…) n'a pas été consommé. Empêche un
    // attaquant ayant accès à l'email admin de s'auto-promouvoir en
    // GOD sur une installation fraîche.
    // ============================================================
    installLock: defineTable({
      validated: v.boolean(),
      validatedAt: v.optional(v.number()),
      validatedByEmail: v.optional(v.string()),
      recoveryEmail: v.string(),
      liftAttempts: v.number(),
      lockedAt: v.number(),
      note: v.optional(v.string()),
    }).index("by_validated", ["validated"]),

    // OTP (ou code de secours) envoyé à l'email de secours pour
    // lever le verrou d'installation. TTL court (<= 30 min).
    installLockLiftCodes: defineTable({
      codeHash: v.string(),
      requestedByEmail: v.string(),
      recoveryEmail: v.string(),
      requestedAt: v.number(),
      expiresAt: v.number(),
      used: v.boolean(),
      usedAt: v.optional(v.number()),
      note: v.optional(v.string()),
    })
      .index("by_expires", ["expiresAt"])
      .index("by_recovery", ["recoveryEmail"]),

    // --- Demo Account (capital virtuel séparé) ---
    demoAccounts: defineTable({
      userId: v.id("users"),
      provider: v.union(v.literal("binance"), v.literal("okx")),
      initialCapital: v.number(),
      currentCapital: v.number(),
      realizedPnl: v.number(),
      unrealizedPnl: v.number(),
      peakCapital: v.number(),
      drawdownPct: v.number(),
      maxDrawdownPct: v.number(),
      dailyPnl: v.number(),
      dailyPnlPct: v.number(),
      totalFees: v.number(),
      totalTrades: v.number(),
      winningTrades: v.number(),
      losingTrades: v.number(),
      isActive: v.boolean(),
      maxDrawdownLimit: v.number(),
      dailyLossLimit: v.number(),
      autoStopTriggered: v.boolean(),
      autoStopReason: v.optional(v.string()),
      createdAt: v.number(),
      updatedAt: v.number(),
    }).index("by_user", ["userId"])
      .index("by_user_active", ["userId", "isActive"]),

    // --- Demo Positions (positions virtuelles séparées) ---
    demoPositions: defineTable({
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
      realizedPnl: v.optional(v.number()),
      status: v.union(v.literal("open"), v.literal("closed"), v.literal("partial")),
      openedAt: v.number(),
      closedAt: v.optional(v.number()),
      closePrice: v.optional(v.number()),
      fees: v.number(),
      strategyId: v.optional(v.string()),
      timestamp: v.number(),
    }).index("by_user", ["userId"])
      .index("by_user_status", ["userId", "status"])
      .index("by_user_provider", ["userId", "provider"]),

    // --- Demo Orders (ordres simulés séparés) ---
    demoOrders: defineTable({
      userId: v.id("users"),
      provider: v.union(v.literal("binance"), v.literal("okx")),
      orderId: v.string(),
      symbol: v.string(),
      side: v.union(v.literal("BUY"), v.literal("SELL")),
      type: v.union(v.literal("MARKET"), v.literal("LIMIT"), v.literal("STOP")),
      price: v.number(),
      qty: v.number(),
      status: v.union(
        v.literal("FILLED"), v.literal("CANCELED"), v.literal("REJECTED"),
      ),
      filledQty: v.number(),
      avgFillPrice: v.number(),
      fees: v.number(),
      slippage: v.number(),
      latencyMs: v.number(),
      linkedStrategyId: v.optional(v.string()),
      linkedPositionId: v.optional(v.string()),
      timestamp: v.number(),
    }).index("by_user", ["userId"])
      .index("by_user_time", ["userId", "timestamp"]),

    // --- Demo Equity Curve (historique equity) ---
    demoEquityCurve: defineTable({
      userId: v.id("users"),
      accountId: v.string(),
      timestamp: v.number(),
      equity: v.number(),
      drawdown: v.number(),
      realizedPnl: v.number(),
      unrealizedPnl: v.number(),
      tradesCount: v.number(),
    }).index("by_user", ["userId"])
      .index("by_account", ["accountId"]),

    // --- Sessions (une seule session active par utilisateur) ---
    sessions: defineTable({
      userId: v.id("users"),
      token: v.string(), // session token unique
      status: v.union(
        v.literal("active"),
        v.literal("expired"),
        v.literal("revoked"),
        v.literal("concurrent"),
        v.literal("disconnected"),
      ),
      ipAddress: v.optional(v.string()),
      userAgent: v.optional(v.string()),
      createdAt: v.number(),
      expiresAt: v.number(),
      revokedAt: v.optional(v.number()),
      revokedReason: v.optional(v.string()),
    }).index("by_user", ["userId"])
      .index("by_user_status", ["userId", "status"])
      .index("by_status", ["status"])
      .index("by_token", ["token"]),

    // --- Auth brute-force guard (CES : verrouillage anti forçage du PIN) ---
    authAttempts: defineTable({
      username: v.string(),
      failedCount: v.number(),
      lockedUntil: v.optional(v.number()), // timestamp ms ; absent = pas de verrou
      lastAttemptAt: v.number(),
    }).index("by_username", ["username"]),

    // --- Constants override (per strategy+pair) ---
    constantsOverrides: defineTable({
      userId: v.id("users"),
      pair: v.string(),
      strategy: v.string(),
      horizon: v.string(),
      provider: v.union(v.literal("binance"), v.literal("okx")),
      regime: v.string(),
      values: v.object({
        emaFast: v.optional(v.number()),
        emaSlow: v.optional(v.number()),
        atrPeriod: v.optional(v.number()),
        atrStopMult: v.optional(v.number()),
        atrTrailMult: v.optional(v.number()),
        breakoutLookback: v.optional(v.number()),
        momentumThreshold: v.optional(v.number()),
        cooldownBars: v.optional(v.number()),
        minVolumeMult: v.optional(v.number()),
        minConfidence: v.optional(v.number()),
        maxRiskPerTradePct: v.optional(v.number()),
        maxDailyLossPct: v.optional(v.number()),
        maxSimultaneousExposurePct: v.optional(v.number()),
      }),
      source: v.string(),
      maintenanceRunId: v.optional(v.string()),
      createdAt: v.number(),
      updatedAt: v.number(),
    }).index("by_user", ["userId"])
      .index("by_user_pair", ["userId", "pair"]),

    // --- Maintenance job runs ---
    maintenanceRuns: defineTable({
      userId: v.id("users"),
      mode: v.string(),
      regime: v.string(),
      regimeConfidence: v.number(),
      changesCount: v.number(),
      skippedCount: v.number(),
      errorsCount: v.number(),
      summary: v.string(),
      details: v.optional(v.any()),
      createdAt: v.number(),
    }).index("by_user", ["userId"])
      .index("by_user_time", ["userId", "createdAt"]),

    // --- Regime snapshots ---
    regimeSnapshots: defineTable({
      userId: v.id("users"),
      pair: v.string(),
      regime: v.string(),
      confidence: v.number(),
      score: v.number(),
      atrPct: v.number(),
      adx: v.number(),
      stability: v.number(),
      transitionWarning: v.boolean(),
      recommendation: v.string(),
      signals: v.optional(v.any()),
      createdAt: v.number(),
    }).index("by_user", ["userId"])
      .index("by_pair_time", ["pair", "createdAt"]),

    backtestResults: defineTable({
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
      createdAt: v.number(),
      // --- Paramètres du run & métriques étendues ---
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
    }).index("by_user", ["userId"])
      .index("by_strategy", ["strategyId"]),

    // P0 — Récupération PIN : codes OTP émis pour le compte god
    pinRecoveryCodes: defineTable({
      requestId: v.string(),
      username: v.string(),
      codeHash: v.string(),
      expiresAt: v.number(),
      used: v.boolean(),
      createdAt: v.number(),
    }).index("by_request", ["requestId"])
      .index("by_username", ["username"]),

    // ─────────────────────────────────────────────────────────────────
    // P0 — VERROU PRODUCTION : exécution live signée
    // ─────────────────────────────────────────────────────────────────
    // `liveOrderRequests` : file d'attente persistante des ordres
    //   signés en attente de confirmation humaine. Source de vérité pour
    //   l'état de confirmation (pending → confirmed / rejected / expired /
    //   executed). Si l'instance Convex tombe, le cron et les clients
    //   voient toujours l'état réel depuis la DB.
    liveOrderRequests: defineTable({
      userId: v.id("users"),
      signalId: v.string(),
      provider: v.union(v.literal("binance"), v.literal("okx")),
      // Snapshot minimal de la demande — pas de secret en clair ici.
      request: v.object({
        symbol: v.string(),
        side: v.union(v.literal("BUY"), v.literal("SELL")),
        type: v.union(v.literal("MARKET"), v.literal("LIMIT"), v.literal("STOP")),
        size: v.number(),
        price: v.number(),
        leverage: v.number(),
        strategyId: v.string(),
        strategyName: v.optional(v.string()),
      }),
      idempotencyKey: v.string(),
      status: v.union(
        v.literal("pending"),
        v.literal("confirmed"),
        v.literal("rejected"),
        v.literal("expired"),
        v.literal("executed"),
        v.literal("error"),
      ),
      requestedAt: v.number(),
      expiresAt: v.number(),
      confirmedAt: v.optional(v.number()),
      rejectedAt: v.optional(v.number()),
      expiredAt: v.optional(v.number()),
      executedAt: v.optional(v.number()),
      confirmedByAccountId: v.optional(v.string()),
      rejectionReason: v.optional(v.string()),
      exchangeOrderId: v.optional(v.string()),
      fillPrice: v.optional(v.number()),
      fillQty: v.optional(v.number()),
      error: v.optional(v.string()),
    })
      .index("by_user", ["userId"])
      .index("by_signal", ["signalId"])
      .index("by_idempotency", ["idempotencyKey"])
      .index("by_status_expires", ["status", "expiresAt"]),

    // `liveOrderIdempotency` : persistance cross-restart du couple
    //   (idempotencyKey, OrderResult). Le cache in-memory dans executor.ts
    //   reste comme fast-path ; cette table garantit qu'on ne re-pose
    //   JAMAIS le même ordre après un restart d'instance.
    liveOrderIdempotency: defineTable({
      idempotencyKey: v.string(),
      userId: v.id("users"),
      provider: v.union(v.literal("binance"), v.literal("okx")),
      signalId: v.string(),
      result: v.object({
        orderId: v.string(),
        provider: v.string(),
        status: v.string(),
        fillPrice: v.number(),
        fillQty: v.number(),
        slippage: v.number(),
        latencyMs: v.number(),
        timestamp: v.number(),
      }),
      createdAt: v.number(),
      // TTL : 24h suffit largement (l'exchange purge ses propres caches
      // au-delà). Indexé pour le GC.
      expiresAt: v.number(),
    })
      .index("by_key", ["idempotencyKey"])
      .index("by_expires", ["expiresAt"]),

    // ─────────────────────────────────────────────────────────────────
    // V3.3 — IRC (Intensive Rehearsal Cycles) : sessions de test auto
    //   pilotées par le Co-pilot ML Learner, durées aléatoires 30 min–4 h.
    // ─────────────────────────────────────────────────────────────────
    ircSessions: defineTable({
      userId: v.id("users"),
      origin: v.union(v.literal("demo"), v.literal("testnet")),
      tier: v.union(
        v.literal("starter"), v.literal("small"),
        v.literal("standard"), v.literal("large"),
      ),
      capitalUsd: v.number(),
      pair: v.string(),
      strategy: v.string(),
      horizon: v.string(),
      regime: v.string(),
      durationSec: v.number(),
      startedAt: v.number(),
      endsAt: v.number(),
      // POC observable : état courant de la simulation et liaison au compte démo.
      provider: v.optional(v.union(v.literal("binance"), v.literal("okx"))),
      demoAccountId: v.optional(v.id("demoAccounts")),
      demoPositionId: v.optional(v.id("demoPositions")),
      currentPrice: v.optional(v.number()),
      currentEquity: v.optional(v.number()),
      currentPnlPct: v.optional(v.number()),
      currentSignal: v.optional(v.string()),
      currentAction: v.optional(v.string()),
      ticksProcessed: v.optional(v.number()),
      lastTickAt: v.optional(v.number()),
      closedAt: v.optional(v.number()),
      outcome: v.optional(v.union(
        v.literal("positive"), v.literal("flat"),
        v.literal("negative"), v.literal("halted"),
      )),
      pnlPct: v.optional(v.number()),
      tradesCount: v.optional(v.number()),
      winRate: v.optional(v.number()),
      profitFactor: v.optional(v.number()),
      expectancyPct: v.optional(v.number()),
      maxDrawdownPct: v.optional(v.number()),
      // Halt reason if killed by emergencyBrake / staleExit
      haltReason: v.optional(v.string()),
      // Random seed (pour debug / rejouer la session)
      seed: v.number(),
      createdAt: v.number(),
    })
      .index("by_user", ["userId"])
      .index("by_user_origin", ["userId", "origin"])
      .index("by_user_time", ["userId", "createdAt"])
      .index("by_time", ["createdAt"]),

    // Timeline observable d'une session IRC (simulation démo/testnet).
    ircEvents: defineTable({
      sessionId: v.id("ircSessions"),
      userId: v.id("users"),
      timestamp: v.number(),
      tickNumber: v.number(),
      kind: v.string(),
      message: v.string(),
      price: v.optional(v.number()),
      signal: v.optional(v.string()),
      action: v.optional(v.string()),
      equity: v.optional(v.number()),
      pnlPct: v.optional(v.number()),
      orderId: v.optional(v.string()),
    })
      .index("by_session_time", ["sessionId", "timestamp"])
      .index("by_user_time", ["userId", "timestamp"]),

    // Journal des auto-tunings proposés par le ML Learner.
    // Lisible côté Audit / Roadmap pour prouver l'apprentissage.
    ircAutoTuneLog: defineTable({
      userId: v.id("users"),
      clusterKey: v.string(),           // "momentum|court|bull"
      mode: v.union(v.literal("observe"), v.literal("fullcontrol")),
      observations: v.number(),
      confidence: v.number(),
      adjustments: v.array(v.object({
        key: v.string(),
        oldValue: v.string(),
        newValue: v.string(),
        rationale: v.string(),
      })),
      apply: v.boolean(),
      reason: v.string(),
      sessionIds: v.array(v.string()),
      createdAt: v.number(),
    })
      .index("by_user", ["userId"])
      .index("by_user_time", ["userId", "createdAt"]),
  },
  {
    schemaValidation: false,
  },
);

export default schema;
