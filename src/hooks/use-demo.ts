import { api } from "@/convex/_generated/api";
import { useAuth } from "./use-auth";
import { useAction, useMutation, useQuery } from "convex/react";
import { useCallback } from "react";

// ---- Demo Account ----

export function useDemoAccount() {
  const { user } = useAuth();
  const account = useQuery(
    api.demo.accounts.getDemoAccount,
    user ? { userId: user._id } : "skip"
  );
  const activate = useMutation(api.demo.accounts.activateDemo);
  const deactivate = useMutation(api.demo.accounts.deactivateDemo);
  const reset = useMutation(api.demo.accounts.resetDemo);

  const activateDemo = useCallback(
    async (opts: {
      initialCapital: number;
      maxDrawdownPct: number;
      dailyLossLimit: number;
      provider?: "binance" | "okx";
    }) => {
      if (!user) throw new Error("Not authenticated");
      return activate({ userId: user._id, ...opts });
    },
    [user, activate]
  );

  const deactivateDemo = useCallback(async () => {
    if (!user) throw new Error("Not authenticated");
    return deactivate({ userId: user._id });
  }, [user, deactivate]);

  const resetDemo = useCallback(async () => {
    if (!user) throw new Error("Not authenticated");
    return reset({ userId: user._id });
  }, [user, reset]);

  return {
    account: account ?? null,
    isLoading: account === undefined,
    isActive: account?.isActive ?? false,
    activateDemo,
    deactivateDemo,
    resetDemo,
  };
}

// ---- Demo Positions ----

export function useDemoPositions(status?: "open" | "closed") {
  const { user } = useAuth();
  const positions = useQuery(
    api.demo.accounts.getDemoPositions,
    user ? { userId: user._id, status } : "skip"
  );
  return {
    positions: positions ?? [],
    isLoading: positions === undefined,
  };
}

// ---- Demo Orders ----

export function useDemoOrders(limit?: number) {
  const { user } = useAuth();
  const orders = useQuery(
    api.demo.accounts.getDemoOrders,
    user ? { userId: user._id, limit } : "skip"
  );
  return {
    orders: orders ?? [],
    isLoading: orders === undefined,
  };
}

// ---- Demo Equity Curve ----

export function useDemoEquityCurve(limit?: number) {
  const { user } = useAuth();
  const curve = useQuery(
    api.demo.accounts.getDemoEquityCurve,
    user ? { userId: user._id, limit } : "skip"
  );
  return {
    curve: curve ?? [],
    isLoading: curve === undefined,
  };
}

// ---- Demo Engine (E2E pipeline) ----

export function useDemoExecution() {
  const { user } = useAuth();
  const runPipeline = useAction(api.demo.engine.runDemoPipeline);
  const runCycle = useAction(api.demo.engine.runDemoCycle);
  const closePos = useAction(api.demo.engine.closeDemoPosition);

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
    }) => {
      if (!user) throw new Error("Not authenticated");
      return runPipeline({ userId: user._id, ...opts });
    },
    [user, runPipeline]
  );

  const runAll = useCallback(async () => {
    if (!user) throw new Error("Not authenticated");
    return runCycle({ userId: user._id });
  }, [user, runCycle]);

  const closePosition = useCallback(
    async (positionId: string) => {
      if (!user) throw new Error("Not authenticated");
      return closePos({ userId: user._id, positionId });
    },
    [user, closePos]
  );

  return { execute, runAll, closePosition };
}
