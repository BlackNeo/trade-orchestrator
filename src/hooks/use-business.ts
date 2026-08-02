import { api } from "@/convex/_generated/api";
import { useAuth } from "./use-auth";
import { useAction, useMutation, useQuery } from "convex/react";
import { useCallback } from "react";

// ---- Strategies ----

export function useStrategies() {
  const { user } = useAuth();
  const strategies = useQuery(
    api.exchange.data.getUserStrategies,
    user ? { userId: user._id } : "skip"
  );
  const upsert = useMutation(api.exchange.data.upsertStrategy);
  const updateStatus = useMutation(api.exchange.data.updateStrategyStatus);
  const updateStats = useMutation(api.exchange.data.updateStrategyStats);
  const remove = useMutation(api.exchange.data.deleteStrategy);

  const add = useCallback(
    async (opts: {
      name: string;
      type: "momentum" | "trend-following" | "breakout" | "ema-atr";
      provider: "binance" | "okx";
      pair: string;
      timeframe: string;
      status: "running" | "paused" | "stopped" | "paper";
      mode: "paper" | "live";
      capital: number;
      leverage: number;
      params: Array<{ key: string; value: string }>;
    }) => {
      if (!user) throw new Error("Not authenticated");
      return upsert({ userId: user._id, ...opts });
    },
    [user, upsert]
  );

  const toggleStatus = useCallback(
    async (strategyId: string, currentStatus: string) => {
      const next =
        currentStatus === "running" ? "paused" : currentStatus === "paused" ? "running" : currentStatus;
      if (next !== currentStatus) {
        return updateStatus({ strategyId: strategyId as any, status: next as any });
      }
    },
    [updateStatus]
  );

  return {
    strategies: strategies ?? [],
    isLoading: strategies === undefined,
    add,
    updateStats,
    toggleStatus,
    remove,
  };
}

// ---- Signals ----

export function useSignals(limit?: number) {
  const { user } = useAuth();
  const signals = useQuery(
    api.exchange.data.getUserSignals,
    user ? { userId: user._id, limit } : "skip"
  );
  return {
    signals: signals ?? [],
    isLoading: signals === undefined,
  };
}

// ---- Execution Logs ----

export function useLogs(level?: string, limit?: number) {
  const { user } = useAuth();
  const logs = useQuery(
    api.exchange.data.getUserLogs,
    user ? { userId: user._id, level, limit } : "skip"
  );
  return {
    logs: logs ?? [],
    isLoading: logs === undefined,
  };
}

// ---- Notifications ----

export function useNotifications(limit?: number) {
  const { user } = useAuth();
  const notifications = useQuery(
    api.exchange.data.getUserNotifications,
    user ? { userId: user._id, limit } : "skip"
  );
  const markRead = useMutation(api.exchange.data.markNotificationRead);

  const unreadCount = (notifications ?? []).filter((n) => !n.read).length;

  return {
    notifications: notifications ?? [],
    unreadCount,
    isLoading: notifications === undefined,
    markRead,
  };
}

// ---- Risk Rules ----

export function useRiskRules() {
  const { user } = useAuth();
  const rules = useQuery(
    api.exchange.data.getUserRiskRules,
    user ? { userId: user._id } : "skip"
  );
  const toggleActive = useMutation(api.exchange.data.updateRiskRuleActive);

  return {
    rules: rules ?? [],
    isLoading: rules === undefined,
    toggleActive,
  };
}

// ---- Backtests ----

export function useBacktests() {
  const { user } = useAuth();
  const backtests = useQuery(
    api.exchange.data.getUserBacktests,
    user ? { userId: user._id } : "skip"
  );
  return {
    backtests: backtests ?? [],
    isLoading: backtests === undefined,
  };
}

// ---- Strategy Execution ----

export function useStrategyExecution() {
  const { user } = useAuth();
  const evaluateStrategy = useAction(api.exchange.strategyActions.evaluateStrategy);
  const runPipeline = useAction(api.exchange.strategyActions.runStrategyPipeline);

  const evaluate = useCallback(
    async (opts: {
      strategyId: string;
      strategyType: string;
      provider: string;
      pair: string;
      timeframe: string;
      params: Array<{ key: string; value: string }>;
    }) => {
      return evaluateStrategy(opts);
    },
    [evaluateStrategy]
  );

  const execute = useCallback(
    async (opts: {
      strategyId: string;
      strategyType: string;
      provider: string;
      pair: string;
      timeframe: string;
      params: Array<{ key: string; value: string }>;
      capital: number;
      leverage: number;
      mode: "paper" | "live";
    }) => {
      if (!user) throw new Error("Not authenticated");
      return runPipeline({
        userId: user._id,
        ...opts,
      });
    },
    [user, runPipeline]
  );

  return { evaluate, execute };
}
