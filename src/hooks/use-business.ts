import { api } from "@/convex/_generated/api";
import { useAuth } from "./use-auth";
import { useAction, useMutation, useQuery } from "convex/react";
import { useCallback, useMemo } from "react";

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
  const updateParamsMut = useMutation(api.exchange.data.updateStrategyParams);
  const duplicateMut = useMutation(api.exchange.data.duplicateStrategy);
  const autoDisableMut = useMutation(api.exchange.data.autoDisableStrategy);

  const add = useCallback(
    async (opts: {
      name: string;
      type: "momentum" | "trend-following" | "breakout" | "ema-atr" | "swift-custom" | "swift-custom-enhanced";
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

  /** Sauvegarde des paramètres validés — incrémente le numéro de version. */
  const updateParams = useCallback(
    async (opts: {
      strategyId: string;
      params: Array<{ key: string; value: string }>;
      note?: string;
    }) => {
      if (!user) throw new Error("Not authenticated");
      return updateParamsMut({
        userId: user._id,
        strategyId: opts.strategyId as any,
        params: opts.params,
        note: opts.note,
      });
    },
    [user, updateParamsMut]
  );

  /** Duplique une stratégie en mode paper, version 1. */
  const duplicate = useCallback(
    async (strategyId: string, name: string) => {
      if (!user) throw new Error("Not authenticated");
      return duplicateMut({ userId: user._id, strategyId: strategyId as any, name });
    },
    [user, duplicateMut]
  );

  /** Désactivation automatique (anomalie) — statut stopped + raison. */
  const autoDisable = useCallback(
    async (strategyId: string, reason: string) => {
      return autoDisableMut({ strategyId: strategyId as any, reason });
    },
    [autoDisableMut]
  );

  return {
    strategies: strategies ?? [],
    isLoading: strategies === undefined,
    add,
    updateStats,
    toggleStatus,
    updateParams,
    duplicate,
    autoDisable,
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

export function useLogs(level?: string, limit?: number, sessionId?: string) {
  const { user } = useAuth();
  const logs = useQuery(
    api.exchange.data.getUserLogs,
    user ? { userId: user._id, level, limit, sessionId } : "skip"
  );
  return {
    logs: logs ?? [],
    isLoading: logs === undefined,
  };
}

export function useDeleteLogsBySession() {
  const { user } = useAuth();
  const del = useMutation(api.exchange.data.deleteLogsBySession);

  return useCallback(
    async (sessionId: string) => {
      if (!user) throw new Error("Not authenticated");
      return del({ userId: user._id, sessionId });
    },
    [user, del]
  );
}

export function useDeleteAllLogs() {
  const { user } = useAuth();
  const del = useMutation(api.exchange.data.deleteAllLogs);

  return useCallback(
    async () => {
      if (!user) throw new Error("Not authenticated");
      return del({ userId: user._id });
    },
    [user, del]
  );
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

/** Lance un backtest réel sur données historiques et sauvegarde le run. */
export function useRunBacktest() {
  const { user } = useAuth();
  const run = useAction(api.exchange.strategyActions.runBacktestAction);

  const launch = useCallback(
    async (opts: {
      strategyType: string;
      provider: string;
      pair: string;
      timeframe: string;
      params: Array<{ key: string; value: string }>;
      capital: number;
      feesBps?: number;
      slippageBps?: number;
      limit?: number;
    }) => {
      if (!user) throw new Error("Not authenticated");
      return run({ userId: user._id, ...opts });
    },
    [user, run]
  );

  return { launch };
}

// ---- Strategy versions ----

export function useStrategyVersions(strategyId?: string) {
  const versions = useQuery(
    api.exchange.data.getStrategyVersions,
    strategyId ? { strategyId: strategyId as any } : "skip"
  );
  return {
    versions: versions ?? [],
    isLoading: versions === undefined,
  };
}

// ---- Position actions (protections + clôture) ----

export function usePositionActions() {
  const { user } = useAuth();
  const setProtection = useMutation(api.exchange.data.updatePositionProtection);
  const close = useMutation(api.exchange.data.closePosition);
  const positionsByStatus = useQuery(
    api.exchange.data.getUserPositionsByStatus,
    user ? { userId: user._id } : "skip"
  );

  const updateProtection = useCallback(
    async (opts: {
      positionId: string;
      stopLoss?: number;
      takeProfit?: number;
      trailingStop?: number;
    }) => {
      const { positionId, ...rest } = opts;
      return setProtection({ positionId: positionId as any, ...rest });
    },
    [setProtection]
  );

  const closePosition = useCallback(
    async (positionId: string, realizedPnl?: number) => {
      return close({ positionId: positionId as any, realizedPnl });
    },
    [close]
  );

  return {
    positionsAll: positionsByStatus ?? [],
    updateProtection,
    closePosition,
  };
}

// ---- Orders (enriched) ----

export function useOrdersEnriched() {
  const { user } = useAuth();
  const orders = useQuery(
    api.exchange.data.getUserOrders,
    user ? { userId: user._id } : "skip"
  );
  const cancelMut = useMutation(api.exchange.data.cancelOrder);
  const updateStatusMut = useMutation(api.exchange.data.updateOrderStatus);
  const createManualMut = useMutation(api.exchange.data.createManualOrder);

  const cancel = useCallback(
    async (orderId: string) => {
      return cancelMut({ orderId: orderId as any });
    },
    [cancelMut]
  );

  const createManual = useCallback(
    async (opts: {
      provider: "binance" | "okx";
      symbol: string;
      side: "BUY" | "SELL";
      type: "MARKET" | "LIMIT" | "STOP";
      price: number;
      qty: number;
      linkedStrategyId?: string;
    }) => {
      if (!user) throw new Error("Not authenticated");
      return createManualMut({ userId: user._id, ...opts });
    },
    [user, createManualMut]
  );

  const stats = useMemo(() => {
    const list = orders ?? [];
    return {
      total: list.length,
      pending: list.filter((o) => o.status === "NEW" || o.status === "PENDING").length,
      partial: list.filter((o) => o.status === "PARTIALLY_FILLED").length,
      filled: list.filter((o) => o.status === "FILLED").length,
      canceled: list.filter((o) => o.status === "CANCELED").length,
      rejected: list.filter((o) => o.status === "REJECTED").length,
      todayCount: list.filter((o) => {
        const d = new Date(o.timestamp);
        const now = new Date();
        return d.toDateString() === now.toDateString();
      }).length,
    };
  }, [orders]);

  return {
    orders: orders ?? [],
    isLoading: orders === undefined,
    stats,
    cancel,
    updateStatus: updateStatusMut,
    createManual,
  };
}

// ---- Allocation ----

export function useAllocation() {
  const { user } = useAuth();
  const allocation = useQuery(
    api.exchange.data.getUserAllocation,
    user ? { userId: user._id } : "skip"
  );
  return {
    allocation,
    isLoading: allocation === undefined,
  };
}

// ---- Risk Violations ----

export function useRiskViolations(limit?: number) {
  const { user } = useAuth();
  const violations = useQuery(
    api.exchange.data.getUserRiskViolations,
    user ? { userId: user._id, limit } : "skip"
  );
  return {
    violations: violations ?? [],
    isLoading: violations === undefined,
  };
}

// ---- Settings ----

export function useSettings() {
  const { user } = useAuth();
  const settings = useQuery(
    api.exchange.data.getUserSettings,
    user ? { userId: user._id } : "skip"
  );
  const upsert = useMutation(api.exchange.data.upsertUserSettings);

  const update = useCallback(
    async (opts: {
      currency?: string;
      timezone?: string;
      denseMode?: boolean;
      refreshInterval?: number;
      paperMode?: boolean;
      defaultStrategyParams?: any;
      riskConfig?: any;
      notifConfig?: any;
    }) => {
      if (!user) throw new Error("Not authenticated");
      return upsert({ userId: user._id, ...opts });
    },
    [user, upsert]
  );

  return {
    settings: settings ?? null,
    isLoading: settings === undefined,
    update,
  };
}

// ---- Emergency Stop ----

export function useEmergencyStop() {
  const { user } = useAuth();
  const toggle = useMutation(api.exchange.data.setEmergencyStop);

  return useCallback(
    async (reason: string) => {
      if (!user) throw new Error("Not authenticated");
      return toggle({ userId: user._id, reason });
    },
    [user, toggle]
  );
}

// ---- Groups ----

export function useGroups() {
  const { user } = useAuth();
  const groups = useQuery(
    api.exchange.data.getUserGroups,
    user ? { ownerId: user._id } : "skip"
  );
  const create = useMutation(api.exchange.data.createGroup);
  const updateMembers = useMutation(api.exchange.data.updateGroupMembers);
  const remove = useMutation(api.exchange.data.deleteGroup);

  const createGroup = useCallback(
    async (opts: { name: string; memberIds: string[] }) => {
      if (!user) throw new Error("Not authenticated");
      return create({ ownerId: user._id, name: opts.name, memberIds: opts.memberIds as any });
    },
    [user, create]
  );

  return {
    groups: groups ?? [],
    isLoading: groups === undefined,
    createGroup,
    updateMembers,
    remove,
  };
}

// ---- Reset Factory (super-admin) ----

export function useResetFactory() {
  const { user } = useAuth();
  const reset = useMutation(api.exchange.data.resetFactory);

  return useCallback(
    async (sessionId?: string) => {
      if (!user) throw new Error("Not authenticated");
      return reset({ userId: user._id, sessionId });
    },
    [user, reset]
  );
}

// ---- Reset Current Session ----

export function useResetCurrentSession() {
  const { user } = useAuth();
  const reset = useMutation(api.exchange.data.resetCurrentSession);

  return useCallback(
    async (sessionId: string) => {
      if (!user) throw new Error("Not authenticated");
      return reset({ userId: user._id, sessionId });
    },
    [user, reset]
  );
}

// ---- Reset Group (admin) ----

export function useResetGroup() {
  const { user } = useAuth();
  const reset = useMutation(api.exchange.data.resetGroup);

  return useCallback(
    async (groupId: string) => {
      if (!user) throw new Error("Not authenticated");
      return reset({ userId: user._id, groupId: groupId as any });
    },
    [user, reset]
  );
}

// ---- Strategy Execution (E2E pipeline) ----

export function useStrategyExecution() {
  const { user } = useAuth();
  const evaluateStrategy = useAction(api.exchange.strategyActions.evaluateStrategy);
  const runPipeline = useAction(api.exchange.strategyActions.runStrategyPipeline);
  const runCycle = useAction(api.exchange.strategyActions.runActiveStrategiesCycle);
  const selectConfigAction = useAction(api.exchange.strategyActions.selectStrategyConfig);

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

  /** Cycle complet E2E : signal → risk → ordre → position → audit. */
  const execute = useCallback(
    async (opts: {
      strategyId: string;
      strategyName?: string;
      strategyType: string;
      provider: string;
      pair: string;
      timeframe: string;
      params: Array<{ key: string; value: string }>;
      capital: number;
      leverage: number;
      mode: "paper" | "live";
      paperOnly?: boolean;
      winRate?: number;
      maxDrawdownPct?: number;
    }) => {
      if (!user) throw new Error("Not authenticated");
      return runPipeline({
        userId: user._id,
        ...opts,
      });
    },
    [user, runPipeline]
  );

  /** Batch : exécute le pipeline pour toutes les stratégies actives. */
  const runAll = useCallback(
    async (opts: { paperOnly?: boolean }) => {
      if (!user) throw new Error("Not authenticated");
      return runCycle({ userId: user._id, ...opts });
    },
    [user, runCycle]
  );

  /** Analyse du régime de marché + cadence Swift Custom recommandée. */
  const selectConfig = useCallback(
    async (opts: {
      provider: string;
      pair: string;
      timeframe: string;
      winRate20?: number;
      drawdownPct?: number;
    }) => {
      return selectConfigAction(opts);
    },
    [selectConfigAction]
  );

  return { evaluate, execute, runAll, selectConfig };
}

// ---- Execution Traces (piste d'audit du pipeline) ----

export function usePipelineTraces(limit?: number) {
  const { user } = useAuth();
  const traces = useQuery(
    api.exchange.data.getExecutionTraces,
    user ? { userId: user._id, limit } : "skip"
  );
  return {
    traces: traces ?? [],
    isLoading: traces === undefined,
  };
}
