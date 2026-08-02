"use node";

import { action } from "../_generated/server";
import { v } from "convex/values";
import {
  fetchAccountBalance as binanceBalance,
  fetchPositions as binancePositions,
  fetchOpenOrders as binanceOrders,
} from "./binance";
import {
  fetchAccountBalance as okxBalance,
  fetchPositions as okxPositions,
  fetchOpenOrders as okxOrders,
} from "./okx";

export const fetchBalances = action({
  args: {
    provider: v.union(v.literal("binance"), v.literal("okx")),
    apiKey: v.string(),
    apiSecret: v.string(),
    passphrase: v.optional(v.string()),
    env: v.union(v.literal("production"), v.literal("testnet")),
  },
  returns: v.any(),
  handler: async (_, args) => {
    if (args.provider === "binance") {
      return await binanceBalance(args.apiKey, args.apiSecret, args.env);
    } else {
      if (!args.passphrase) throw new Error("OKX requires a passphrase");
      return await okxBalance(args.apiKey, args.apiSecret, args.passphrase, args.env);
    }
  },
});

export const fetchPositions = action({
  args: {
    provider: v.union(v.literal("binance"), v.literal("okx")),
    apiKey: v.string(),
    apiSecret: v.string(),
    passphrase: v.optional(v.string()),
    env: v.union(v.literal("production"), v.literal("testnet")),
  },
  returns: v.any(),
  handler: async (_, args) => {
    if (args.provider === "binance") {
      return await binancePositions(args.apiKey, args.apiSecret, args.env);
    } else {
      if (!args.passphrase) throw new Error("OKX requires a passphrase");
      return await okxPositions(args.apiKey, args.apiSecret, args.passphrase, args.env);
    }
  },
});

export const fetchOrders = action({
  args: {
    provider: v.union(v.literal("binance"), v.literal("okx")),
    apiKey: v.string(),
    apiSecret: v.string(),
    passphrase: v.optional(v.string()),
    env: v.union(v.literal("production"), v.literal("testnet")),
  },
  returns: v.any(),
  handler: async (_, args) => {
    if (args.provider === "binance") {
      return await binanceOrders(args.apiKey, args.apiSecret, args.env);
    } else {
      if (!args.passphrase) throw new Error("OKX requires a passphrase");
      return await okxOrders(args.apiKey, args.apiSecret, args.passphrase, args.env);
    }
  },
});

export const testConnection = action({
  args: {
    provider: v.union(v.literal("binance"), v.literal("okx")),
    apiKey: v.string(),
    apiSecret: v.string(),
    passphrase: v.optional(v.string()),
    env: v.union(v.literal("production"), v.literal("testnet")),
  },
  returns: v.object({ ok: v.boolean(), message: v.string() }),
  handler: async (_, args) => {
    try {
      if (args.provider === "binance") {
        await binanceBalance(args.apiKey, args.apiSecret, args.env);
      } else {
        if (!args.passphrase) throw new Error("OKX requires a passphrase");
        await okxBalance(args.apiKey, args.apiSecret, args.passphrase, args.env);
      }
      return { ok: true, message: "Connexion réussie — clé API valide." };
    } catch (e: any) {
      return { ok: false, message: e.message || "Erreur de connexion" };
    }
  },
});
