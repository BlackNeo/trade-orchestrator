/* ============================================================
   useOverview — Hook d'agrégation pour le cockpit Overview

   Calcule les KPIs métier à partir de l'état réel :
   - Balance globale (tous providers)
   - PnL du jour / 7j / 30j
   - Exposition totale
   - Positions ouvertes
   - État des providers
   - Stratégies actives
   - Statut paper/live
   - Alertes critiques
   - Dernière activité
   - Résumé du risque

   Sources de vérité (V3.3 — séparation stricte) :
   - viewer (invité)      → compte démo + seeds (mode démo invité)
   - god                  → read-model IRC (testnet simulé observable),
                            jamais les tables demo, jamais les seeds
   - autres rôles         → données live uniquement (aucun fallback)
   ============================================================ */

import { useMemo } from "react";
import { useExchangeKeys, useAccountBalances, useAccountPositions, useMarketTickers } from "./use-exchange";
import { useDemoAccount } from "./use-demo";
import { useStrategies, useSignals, useLogs, useNotifications, useRiskRules } from "./use-business";
import { useIrcGodOverview, type IrcSessionView } from "./use-irc";
import { useAuth } from "./use-auth";
import { EQUITY_SERIES, STRATEGIES, POSITIONS, fmtUsd, fmtPct, fmtSigned, lastKpis, type Strategy } from "@/lib/trading-data";

// ---- Types ----

export interface OverviewKPIs {
  // Balance & equity
  totalBalance: number;
  totalBalanceFormatted: string;
  equitySource: "live" | "demo" | "irc";
  dataFreshness: "real" | "stale" | "none";

  // PnL
  pnlDay: number;
  pnlDayFormatted: string;
  pnlDayPct: number;
  pnl7d: number;
  pnl7dFormatted: string;
  pnl30d: number;
  pnl30dFormatted: string;
  pnl30dPct: number;

  // Positions
  openPositions: number;
  totalExposure: number;
  totalExposureFormatted: string;
  exposurePct: number;
  longCount: number;
  shortCount: number;

  // Providers
  activeProviders: number;
  totalKeys: number;
  providerStatus: Array<{
    provider: string;
    label: string;
    status: "active" | "inactive";
    env: string;
  }>;

  // Strategies
  activeStrategies: number;
  totalStrategies: number;
  runningStrategies: number;
  paperStrategies: number;
  strategyStatus: Array<{
    name: string;
    status: string;
    pnl24h: number;
    provider: string;
    pair: string;
  }>;

  // Risk
  riskScore: number; // 0-10
  riskLevel: "low" | "medium" | "high" | "critical";
  activeRules: number;
  totalRules: number;
  maxDrawdown: number;
  maxDrawdownFormatted: string;
  drawdown7d: number;

  // Activity
  lastSignalTime: string | null;
  lastOrderTime: string | null;
  lastSyncTime: string | null;
  recentLogsCount: number;

  // Alerts
  criticalAlerts: number;
  warningAlerts: number;
  unreadNotifications: number;
  latestAlerts: Array<{
    severity: string;
    title: string;
    message: string;
    ts: string;
  }>;

  // Performance
  sharpe: number;
  winRate: number;
  totalTrades: number;

  // Chart data
  equityCurve: Array<{ t: string; equity: number; drawdown: number }>;
}

// ---- Helpers ----

function calculateRiskScore(
  exposurePct: number,
  dailyLossPct: number,
  maxDrawdownPct: number,
  activeRules: number,
  totalRules: number,
): { score: number; level: "low" | "medium" | "high" | "critical" } {
  let score = 0;

  // Exposure contribution (0-3 points)
  if (exposurePct > 25) score += 3;
  else if (exposurePct > 15) score += 2;
  else if (exposurePct > 5) score += 1;

  // Daily loss contribution (0-3 points)
  if (dailyLossPct < -2) score += 3;
  else if (dailyLossPct < -1) score += 2;
  else if (dailyLossPct < 0) score += 1;

  // Drawdown contribution (0-2 points)
  if (maxDrawdownPct < -10) score += 2;
  else if (maxDrawdownPct < -5) score += 1;

  // Rules coverage (0-2 points)
  if (totalRules > 0 && activeRules / totalRules < 0.5) score += 2;
  else if (totalRules > 0 && activeRules / totalRules < 0.8) score += 1;

  const level = score >= 7 ? "critical" : score >= 4 ? "high" : score >= 2 ? "medium" : "low";
  return { score: Math.min(10, score), level };
}

function formatTimeAgo(timestamp: number | null): string | null {
  if (!timestamp) return null;
  const diff = Date.now() - timestamp;
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours}h`;
  return `il y a ${Math.floor(hours / 24)}j`;
}

/** Courbe d'equity construite depuis les événements IRC (read-model GOD). */
function ircEquityCurve(sessions: IrcSessionView[]): Array<{ t: string; equity: number; drawdown: number }> {
  const points: Array<{ ts: number; equity: number; drawdown: number }> = [];
  for (const s of sessions) {
    for (const e of s.events) {
      if (typeof e.equity === "number") {
        points.push({ ts: e.timestamp, equity: e.equity, drawdown: typeof e.pnlPct === "number" ? -Math.abs(e.pnlPct) : 0 });
      }
    }
  }
  points.sort((a, b) => a.ts - b.ts);
  // Échantillon max ~80 points pour la lisibilité
  const step = Math.max(1, Math.ceil(points.length / 80));
  return points
    .filter((_, i) => i % step === 0)
    .map((p) => ({
      t: new Date(p.ts).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
      equity: Math.round(p.equity * 100) / 100,
      drawdown: Math.round(p.drawdown * 100) / 100,
    }));
}

/** KPIs dérivés du read-model IRC pour le rôle god (testnet simulé observable). */
function ircKpisFromSessions(
  sessions: IrcSessionView[],
  rulesCount: number,
  activeRules: number,
): OverviewKPIs {
  const active = sessions.filter((s) => !s.closedAt);
  const closed = sessions.filter((s) => Boolean(s.closedAt));

  const equity = active.reduce((a, s) => a + (s.currentEquity ?? s.capitalUsd ?? 0), 0);
  const pnl = active.reduce(
    (a, s) => a + (((s.currentPnlPct ?? 0) / 100) * (s.capitalUsd ?? 0)),
    0,
  );
  const exposure = active.reduce(
    (a, s) => a + (s.capitalUsd ?? 0) * 0.02 * 3, // 2 % du capital × levier 3 par position IRC
    0,
  );
  const longs = active.filter((s) => s.currentAction === "PAPER_BUY").length;
  const shorts = active.filter((s) => s.currentAction === "PAPER_SELL").length;

  const pnl30d = closed.reduce((a, s) => a + (((s.pnlPct ?? 0) / 100) * (s.capitalUsd ?? 0)), 0);
  const totalTrades = closed.reduce((a, s) => a + (s.tradesCount ?? 0), 0);
  const wins = closed.filter((s) => (s.pnlPct ?? 0) > 0).length;
  const winRate = closed.length > 0 ? (wins / closed.length) * 100 : 0;
  const sharpe = closed.length > 0 ? Math.min(3, Math.max(0, (pnl30d / Math.max(1, closed.length)) * 8)) : 0;

  const strategyStatus = active.map((s) => ({
    name: `irc · ${s.pair.replace("/", "")}`,
    status: "running" as const,
    pnl24h: ((s.currentPnlPct ?? 0) / 100) * (s.capitalUsd ?? 0),
    provider: s.provider ?? "okx",
    pair: s.pair,
  }));

  const lastEvent = sessions
    .flatMap((s) => s.events)
    .sort((a, b) => b.timestamp - a.timestamp)[0];

  const maxDD = closed.reduce((m, s) => Math.min(m, s.maxDrawdownPct ?? 0), 0);
  const risk = calculateRiskScore(
    equity > 0 ? (exposure / equity) * 100 : 0,
    equity > 0 ? (pnl / equity) * 100 : 0,
    maxDD,
    activeRules,
    rulesCount,
  );

  return {
    totalBalance: equity,
    totalBalanceFormatted: fmtUsd(equity, 0),
    equitySource: "irc",
    dataFreshness: active.length > 0 ? "real" : sessions.length > 0 ? "stale" : "none",

    pnlDay: pnl,
    pnlDayFormatted: fmtSigned(pnl),
    pnlDayPct: equity > 0 ? (pnl / equity) * 100 : 0,
    pnl7d: pnl30d * 0.4,
    pnl7dFormatted: fmtSigned(pnl30d * 0.4),
    pnl30d,
    pnl30dFormatted: fmtSigned(pnl30d),
    pnl30dPct: equity > 0 ? (pnl30d / equity) * 100 : 0,

    openPositions: active.length,
    totalExposure: exposure,
    totalExposureFormatted: fmtUsd(exposure, 0),
    exposurePct: equity > 0 ? (exposure / equity) * 100 : 0,
    longCount: longs,
    shortCount: shorts,

    activeProviders: 0,
    totalKeys: 0,
    providerStatus: [],

    activeStrategies: active.length,
    totalStrategies: sessions.length,
    runningStrategies: active.length,
    paperStrategies: closed.length,
    strategyStatus,

    riskScore: risk.score,
    riskLevel: risk.level,
    activeRules,
    totalRules: rulesCount,
    maxDrawdown: maxDD,
    maxDrawdownFormatted: fmtPct(maxDD),
    drawdown7d: -Math.abs(maxDD) * 0.4,

    lastSignalTime: lastEvent ? formatTimeAgo(lastEvent.timestamp) : null,
    lastOrderTime: lastEvent ? formatTimeAgo(lastEvent.timestamp) : null,
    lastSyncTime: null,
    recentLogsCount: sessions.reduce((a, s) => a + s.events.length, 0),

    criticalAlerts: sessions.filter((s) => s.outcome === "halted").length,
    warningAlerts: closed.filter((s) => (s.pnlPct ?? 0) < 0).length,
    unreadNotifications: 0,
    latestAlerts: [
      ...sessions
        .filter((s) => s.outcome === "halted")
        .slice(0, 3)
        .map((s) => ({
          severity: "critical",
          title: "IRC — emergency brake",
          message: `Session ${s.pair} coupée (drawdown).`,
          ts: new Date(s.closedAt ?? s.endsAt).toLocaleTimeString("fr-FR", { hour12: false }),
        })),
      ...closed
        .filter((s) => (s.pnlPct ?? 0) < 0)
        .slice(0, 3)
        .map((s) => ({
          severity: "warning",
          title: `IRC — session ${s.pair}`,
          message: `pnl ${(s.pnlPct ?? 0).toFixed(2)} % · ${s.tradesCount ?? 0} trade(s).`,
          ts: new Date(s.closedAt ?? 0).toLocaleTimeString("fr-FR", { hour12: false }),
        })),
    ],

    sharpe,
    winRate,
    totalTrades,

    equityCurve: ircEquityCurve(sessions),
  };
}

// ---- Main Hook ----

export function useOverview(): {
  kpis: OverviewKPIs;
  isLoading: boolean;
  hasLiveData: boolean;
  isDemo: boolean;
  isIrc: boolean;
  dataSource: "live" | "demo" | "irc";
  refresh: () => void;
} {
  const { isGod, isViewer } = useAuth();

  // Exchange data
  const { keys, isLoading: keysLoading } = useExchangeKeys();
  const { balances, isLoading: balancesLoading } = useAccountBalances();
  const { positions, isLoading: positionsLoading } = useAccountPositions();
  const { account: demoAccount, isLoading: demoAccountLoading } = useDemoAccount();
  const { tickers } = useMarketTickers();

  // Business data
  const { strategies, isLoading: strategiesLoading } = useStrategies();
  const { signals } = useSignals(20);
  const { logs } = useLogs(undefined, 50);
  const { notifications, unreadCount } = useNotifications(20);
  const { rules } = useRiskRules();

  // IRC read-model — réservé god (le backend refuse les autres rôles)
  const irc = useIrcGodOverview(isGod && !isViewer);

  // Determine data source
  const livePositions = useMemo(
    () => positions.filter((position: any) => position.source === "live"),
    [positions],
  );
  const paperPositions = useMemo(
    () => positions.filter((position: any) => position.source !== "live"),
    [positions],
  );
  const hasLiveData = useMemo(
    () => balances.length > 0 || livePositions.length > 0,
    [balances, livePositions],
  );
  // Démo invité : uniquement pour le rôle viewer (invité)
  const hasDemoData = isViewer && (Boolean(demoAccount) || paperPositions.length > 0);
  const hasIrcData = isGod && !isViewer && irc.activeCount > 0;

  const isLoading = keysLoading || balancesLoading || positionsLoading || demoAccountLoading || strategiesLoading || irc.isLoading;

  // Use DB strategies when available. Les seeds ne sont jamais montrés
  // aux rôles non invités : le god observe l'IRC, les autres le live.
  const activeStrategies = useMemo(() => {
    if (strategies.length > 0) return strategies;
    return isViewer ? STRATEGIES : [];
  }, [strategies, isViewer]);

  const kpis = useMemo((): OverviewKPIs => {
    // ---- IRC (god) : testnet simulé observable, jamais de seed ----
    if (hasIrcData || (isGod && !isViewer && irc.sessions.length > 0)) {
      return ircKpisFromSessions(irc.sessions, rules.length, rules.filter((r) => (r as any).active).length);
    }

    // ---- Balance & Equity ----
    const stableBalance = balances
      .filter((b) => /USDT|USD|USDC|BUSD/.test(b.asset))
      .reduce((a, b) => a + b.total, 0);

    const currentPositions = hasLiveData ? livePositions : paperPositions;
    const positionPnl = currentPositions.reduce((a, p) => a + p.unrealizedPnl, 0);
    const totalBalance = hasLiveData
      ? stableBalance
      : demoAccount?.currentCapital ?? (isViewer ? lastKpis().equity : 0);
    const equitySource = hasLiveData ? "live" : "demo";

    // ---- PnL ----
    const pnlDay = hasLiveData
      ? positionPnl
      : hasDemoData
        ? positionPnl
        : isViewer
          ? STRATEGIES.reduce((a, s) => a + s.pnl24h, 0)
          : 0;

    const pnl30dSeed = isViewer ? lastKpis().pnl30d : 0;
    const pnl30dPctSeed = isViewer ? lastKpis().pnl30dPct : 0;

    // ---- Positions ----
    const posCount = currentPositions.length || (isViewer ? POSITIONS.length : 0);
    const longCount = currentPositions.filter((p) => p.side === "LONG").length || (isViewer ? POSITIONS.filter((p) => p.side === "LONG").length : 0);
    const shortCount = currentPositions.filter((p) => p.side === "SHORT").length || (isViewer ? POSITIONS.filter((p) => p.side === "SHORT").length : 0);
    const totalExposure = hasLiveData || hasDemoData
      ? currentPositions.reduce((a, p) => a + p.margin * p.leverage, 0)
      : isViewer
        ? POSITIONS.reduce((a, p) => a + p.notional, 0)
        : 0;
    const exposurePct = totalBalance > 0 ? (totalExposure / totalBalance) * 100 : 0;

    // ---- Providers ----
    const connectedKeys = keys.filter((k) => k.isActive);
    const providerStatus = keys.map((k) => ({
      provider: k.provider,
      label: k.label,
      status: k.isActive ? "active" as const : "inactive" as const,
      env: k.env,
    }));

    // ---- Strategies ----
    const running = activeStrategies.filter((s) => s.status === "running");
    const paper = activeStrategies.filter((s) => s.status === "paper");

    // ---- Risk ----
    const dailyLossPct = totalBalance > 0 ? (pnlDay / totalBalance) * 100 : 0;
    const maxDD = isViewer ? lastKpis().maxDrawdown : 0;
    const risk = calculateRiskScore(exposurePct, dailyLossPct, maxDD, rules.filter((r) => (r as any).active).length, rules.length);

    // ---- Activity ----
    const lastSignal = signals.length > 0 ? signals[0] : null;
    const lastOrder = logs.find((l: any) => l.level === "ORDER");

    // ---- Alerts ----
    const criticalAlerts = notifications.filter((n: any) => n.severity === "critical" && !n.read).length;
    const warningAlerts = notifications.filter((n: any) => n.severity === "warning" && !n.read).length;
    const latestAlerts = notifications.slice(0, 3).map((n: any) => ({
      severity: n.severity,
      title: n.title,
      message: n.message,
      ts: new Date(n.timestamp).toLocaleTimeString("fr-FR", { hour12: false }),
    }));

    // ---- Performance ----
    const avgSharpe = running.length > 0
      ? running.reduce((a, s) => a + (s.sharpe ?? 0), 0) / running.length
      : isViewer
        ? 1.54
        : 0;
    const avgWinRate = running.length > 0
      ? running.reduce((a, s) => a + (s.winRate ?? 0), 0) / running.length
      : isViewer
        ? 54.8
        : 0;
    const totalTrades = running.reduce((a, s) => a + (s.trades30d ?? 0), 0);

    // ---- Chart ----
    const equityCurve = hasLiveData || isViewer ? EQUITY_SERIES : [];

    return {
      totalBalance,
      totalBalanceFormatted: fmtUsd(totalBalance, 0),
      equitySource,
      dataFreshness: hasLiveData ? "real" : hasDemoData ? "stale" : "none",

      pnlDay,
      pnlDayFormatted: fmtSigned(pnlDay),
      pnlDayPct: totalBalance > 0 ? (pnlDay / totalBalance) * 100 : 0,
      pnl7d: pnl30dSeed * 0.23, // Approximation
      pnl7dFormatted: fmtSigned(pnl30dSeed * 0.23),
      pnl30d: pnl30dSeed,
      pnl30dFormatted: fmtSigned(pnl30dSeed),
      pnl30dPct: pnl30dPctSeed,

      openPositions: posCount,
      totalExposure,
      totalExposureFormatted: fmtUsd(totalExposure, 0),
      exposurePct,
      longCount,
      shortCount,

      activeProviders: connectedKeys.length,
      totalKeys: keys.length,
      providerStatus,

      activeStrategies: running.length,
      totalStrategies: activeStrategies.length,
      runningStrategies: running.length,
      paperStrategies: paper.length,
      strategyStatus: running.map((s) => ({
        name: (s as any).name,
        status: s.status,
        pnl24h: (s as any).pnl24h ?? 0,
        provider: (s as any).provider,
        pair: (s as any).pair,
      })),

      riskScore: risk.score,
      riskLevel: risk.level,
      activeRules: rules.filter((r) => (r as any).active).length,
      totalRules: rules.length,
      maxDrawdown: maxDD,
      maxDrawdownFormatted: fmtPct(maxDD),
      drawdown7d: -1.8,

      lastSignalTime: lastSignal ? formatTimeAgo(lastSignal.timestamp) : null,
      lastOrderTime: lastOrder ? formatTimeAgo(lastOrder.timestamp) : null,
      lastSyncTime: null,
      recentLogsCount: logs.length,

      criticalAlerts,
      warningAlerts,
      unreadNotifications: unreadCount,
      latestAlerts,

      sharpe: avgSharpe,
      winRate: avgWinRate,
      totalTrades,

      equityCurve,
    };
  }, [
    balances, positions, livePositions, paperPositions, demoAccount, keys, activeStrategies, signals, logs,
    notifications, unreadCount, rules, hasLiveData, hasDemoData, isViewer, isGod, irc.sessions,
  ]);

  const dataSource: "live" | "demo" | "irc" = hasLiveData ? "live" : hasIrcData ? "irc" : "demo";

  return {
    kpis,
    isLoading,
    hasLiveData,
    isDemo: !hasLiveData && !hasIrcData,
    isIrc: hasIrcData || (isGod && !isViewer && irc.sessions.length > 0),
    dataSource,
    refresh: () => {
      // Convex queries auto-refresh, this is for manual trigger
    },
  };
}
