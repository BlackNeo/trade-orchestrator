import { authTables } from "@convex-dev/auth/server";
import { defineSchema, defineTable } from "convex/server";
import { Infer, v } from "convex/values";

// default user roles. can add / remove based on the project as needed
export const ROLES = {
  SUPER_ADMIN: "super_admin",
  ADMIN: "admin",
  USER: "user",
  MEMBER: "member",
} as const;

export const roleValidator = v.union(
  v.literal(ROLES.SUPER_ADMIN),
  v.literal(ROLES.ADMIN),
  v.literal(ROLES.USER),
  v.literal(ROLES.MEMBER),
);
export type Role = Infer<typeof roleValidator>;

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
    })
      .index("email", ["email"]) // index for the email. do not remove or modify
      .index("by_username", ["username"]), // index for the username. do not remove or modify

    // --- Exchange API Keys ---
    exchangeKeys: defineTable({
      userId: v.id("users"),
      provider: v.union(v.literal("binance"), v.literal("okx")),
      label: v.string(),
      apiKey: v.string(),
      apiSecret: v.string(),
      passphrase: v.optional(v.string()), // OKX only
      env: v.union(v.literal("production"), v.literal("testnet")),
      permissions: v.array(v.string()),
      isActive: v.boolean(),
      createdAt: v.number(),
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
    }).index("by_user", ["userId"])
      .index("by_user_provider", ["userId", "provider"]),

    accountOrders: defineTable({
      userId: v.id("users"),
      provider: v.union(v.literal("binance"), v.literal("okx")),
      orderId: v.string(),
      symbol: v.string(),
      side: v.union(v.literal("BUY"), v.literal("SELL")),
      type: v.string(),
      price: v.number(),
      qty: v.number(),
      status: v.string(),
      timestamp: v.number(),
    }).index("by_user", ["userId"])
      .index("by_user_provider", ["userId", "provider"]),
  },
  {
    schemaValidation: false,
  },
);

export default schema;
