/* ============================================================
   TradeYogi — Hook IRC (Intensive Rehearsal Cycles)
   Lit exclusivement le read-model GOD-only `getIrcGodOverview`
   (ircSessions / ircEvents) — jamais les tables demo.
   C'est la simulation testnet observable du GOD mode.
   ============================================================ */

import { api } from "@/convex/_generated/api";
import { useQuery } from "convex/react";

export interface IrcEventView {
  id: string;
  timestamp: number;
  tickNumber: number;
  kind: string;
  message: string;
  price?: number;
  signal?: string;
  action?: string;
  equity?: number;
  pnlPct?: number;
}

export interface IrcSessionView {
  id: string;
  origin: string;
  provider: string;
  pair: string;
  strategy: string;
  horizon: string;
  regime: string;
  capitalUsd: number;
  durationSec: number;
  startedAt: number;
  endsAt: number;
  closedAt?: number;
  outcome?: string;
  currentPrice?: number;
  currentEquity?: number;
  currentPnlPct?: number;
  currentSignal?: string;
  currentAction?: string;
  ticksProcessed: number;
  lastTickAt?: number;
  tradesCount: number;
  pnlPct?: number;
  maxDrawdownPct?: number;
  events: IrcEventView[];
}

export interface IrcGodOverviewView {
  readOnly: true;
  source: "irc";
  generatedAt: number;
  activeCount: number;
  totalCount: number;
  sessions: IrcSessionView[];
}

/**
 * Read-model IRC observable (god only, le backend refuse les autres rôles).
 * Retourne un état stable si la requête échoue ou n'est pas autorisée.
 */
export function useIrcGodOverview(
  enabled: boolean,
  sessionLimit = 12,
  eventLimit = 40,
): {
  overview: IrcGodOverviewView | null;
  sessions: IrcSessionView[];
  activeSessions: IrcSessionView[];
  closedSessions: IrcSessionView[];
  activeCount: number;
  totalCount: number;
  isLoading: boolean;
} {
  const data = useQuery(
    api.strategy.ircActions.getIrcGodOverview,
    enabled ? { sessionLimit, eventLimit } : "skip",
  );

  const sessions: IrcSessionView[] = Array.isArray((data as any)?.sessions)
    ? (data as any).sessions
    : [];
  const activeSessions = sessions.filter((s) => !s.closedAt);
  const closedSessions = sessions.filter((s) => Boolean(s.closedAt));

  return {
    overview: (data as IrcGodOverviewView) ?? null,
    sessions,
    activeSessions,
    closedSessions,
    activeCount: (data as any)?.activeCount ?? 0,
    totalCount: (data as any)?.totalCount ?? 0,
    isLoading: data === undefined,
  };
}
