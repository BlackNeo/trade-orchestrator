import { api } from "@/convex/_generated/api";
import { useAuth } from "./use-auth";
import { useAction, useMutation, useQuery } from "convex/react";
import { useCallback, useState } from "react";

// ---- Exchange key management ----

export function useExchangeKeys() {
  const { user } = useAuth();
  const keys = useQuery(
    api.exchange.data.getUserKeys,
    user ? { userId: user._id } : "skip"
  );
  const addKey = useMutation(api.exchange.data.addExchangeKey);
  const removeKey = useMutation(api.exchange.data.removeExchangeKey);
  const diagnoseKey = useAction(api.exchange.sync.diagnoseExchangeConnection);
  const quickTestKey = useAction(api.exchange.sync.testExchangeConnection);

  const add = useCallback(
    async (opts: {
      provider: "binance" | "okx";
      label: string;
      apiKey: string;
      apiSecret: string;
      passphrase?: string;
      env: "production" | "testnet";
    }) => {
      if (!user) throw new Error("Not authenticated");
      return addKey({
        userId: user._id,
        ...opts,
        permissions: ["read", "trade"],
      });
    },
    [user, addKey]
  );

  const remove = useCallback(
    async (keyId: string) => {
      return removeKey({ keyId: keyId as any });
    },
    [removeKey]
  );

  /** Full diagnostic: ping + auth + permission probes, persists health. */
  const diagnose = useCallback(
    async (keyId: string) => {
      if (!user) throw new Error("Not authenticated");
      return diagnoseKey({ keyId: keyId as any, userId: user._id });
    },
    [user, diagnoseKey]
  );

  /** Quick test — legacy action, no health persistence. */
  const test = useCallback(
    async (keyId: string) => {
      return quickTestKey({ keyId: keyId as any });
    },
    [quickTestKey]
  );

  return {
    keys: keys ?? [],
    isLoading: keys === undefined,
    add,
    remove,
    test,
    diagnose,
  };
}

// ---- Market data ----

export function useMarketTickers() {
  const tickers = useQuery(api.exchange.data.getTickers);
  return {
    tickers: tickers ?? [],
    isLoading: tickers === undefined,
  };
}

export function useMarketTicker(symbol: string) {
  const ticker = useQuery(api.exchange.data.getTicker, { symbol });
  return {
    ticker,
    isLoading: ticker === undefined,
  };
}

export function useKlines(symbol: string, interval: string = "1h", limit: number = 100) {
  const klines = useQuery(api.exchange.data.getKlines, { symbol, interval, limit });
  return {
    klines: klines ?? [],
    isLoading: klines === undefined,
  };
}

// ---- Account data ----

export function useAccountBalances() {
  const { user } = useAuth();
  const balances = useQuery(
    api.exchange.data.getUserBalances,
    user ? { userId: user._id } : "skip"
  );
  return {
    balances: balances ?? [],
    isLoading: balances === undefined,
  };
}

export function useAccountPositions() {
  const { user, isViewer, isLoading: authLoading } = useAuth();
  const positions = useQuery(
    api.exchange.data.getUserPositions,
    user ? { userId: user._id } : "skip"
  );
  // Le mode démo (positions paper/IRC stockées dans demoPositions) est
  // réservé aux invités (viewer). Les autres rôles ne voient que les
  // positions réelles — jamais les simulations démo/IRC.
  const demoPositions = useQuery(
    api.demo.accounts.getDemoPositions,
    user && isViewer ? { userId: user._id } : "skip"
  );
  const livePositions = (positions ?? []).map((position: any) => ({
    ...position,
    source: "live" as const,
  }));
  const paperPositions = (demoPositions ?? []).map((position: any) => ({
    ...position,
    // Keep paper rows in the shared view without making them look like
    // exchange positions to callers that use _id as the live marker.
    _id: undefined,
    source: "demo" as const,
    strategy: position.strategyId ?? "irc-paper",
  }));
  // V3.4 — le query "skip" retourne undefined, ce qui fausseait
  // isLoading pour les rôles non-viewer (demoPositions toujours
  // undefined). On ne compte le demo que si on est viewer.
  const demoLoading = isViewer && demoPositions === undefined;
  return {
    positions: [...livePositions, ...paperPositions],
    isLoading: authLoading || positions === undefined || demoLoading,
  };
}

export function useAccountOrders() {
  const { user } = useAuth();
  const orders = useQuery(
    api.exchange.data.getUserOrders,
    user ? { userId: user._id } : "skip"
  );
  return {
    orders: orders ?? [],
    isLoading: orders === undefined,
  };
}

// ---- Sync actions (fetch from exchange and store in Convex) ----

export function useSyncExchangeData() {
  const { user } = useAuth();
  const syncTickersAction = useAction(api.exchange.sync.syncTickers);
  const syncAccountAction = useAction(api.exchange.sync.syncAccountData);
  const [isSyncing, setIsSyncing] = useState(false);

  const syncMarketData = useCallback(
    async (symbols: string[]) => {
      setIsSyncing(true);
      try {
        await syncTickersAction({ symbols });
      } finally {
        setIsSyncing(false);
      }
    },
    [syncTickersAction]
  );

  const syncAccountData = useCallback(
    async (keyId: string) => {
      if (!user) throw new Error("Not authenticated");
      setIsSyncing(true);
      try {
        await syncAccountAction({ userId: user._id, keyId: keyId as any });
      } finally {
        setIsSyncing(false);
      }
    },
    [user, syncAccountAction]
  );

  return {
    syncMarketData,
    syncAccountData,
    isSyncing,
  };
}
