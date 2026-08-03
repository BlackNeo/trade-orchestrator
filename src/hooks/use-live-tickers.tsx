/* ============================================================
   STRATOS — Live Market (prix temps réel)
   Provider unique branché sur les flux WebSocket PUBLICS
   (Binance/OKX, zéro clé API) avec repli complet :
   WS → tickers DB (sync provider) → prix démo.
   ============================================================ */

import { api } from "@/convex/_generated/api";
import {
  LIVE_SYMBOLS,
  mergeTickers,
  type LiveTicker,
  type TickerSource,
} from "@/lib/live-tickers";
import { useQuery } from "convex/react";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from "react";
import { useRealtimeFeed } from "./use-ws";

export type WsStatus =
  | "idle"
  | "connecting"
  | "connected"
  | "disconnected"
  | "error";

export interface LiveTickersState {
  /** Map symbole → ticker fusionné (ws > db > démo). */
  tickers: Map<string, LiveTicker>;
  /** Liste dans l'ordre MVP, toujours peuplée (repli démo garanti). */
  list: LiveTicker[];
  /** État de la connexion WebSocket publique. */
  wsStatus: WsStatus;
  /** Source dominante (indicateur de repli). */
  dominantSource: TickerSource;
  /** Provider qui alimente le flux temps réel (repli géographique Binance/OKX). */
  dominantProvider: "binance" | "okx" | null;
  /** Dernière mise à jour reçue (WS). */
  lastUpdate: number;
}

const LiveTickersContext = createContext<LiveTickersState | null>(null);

export function LiveMarketProvider({ children }: { children: ReactNode }) {
  const { tickers: wsTickers, connections, lastUpdate, connect, disconnectAll } =
    useRealtimeFeed();
  const dbTickers = useQuery(api.exchange.data.getTickers);

  // Connexion redondante aux flux PUBLICS (9 paires MVP) — zéro clé API.
  // Binance + OKX en parallèle : si l'un est injoignable (géo-blocage,
  // panne), l'autre couvre les mêmes paires → données réelles garanties.
  useEffect(() => {
    connect("binance", LIVE_SYMBOLS);
    connect("okx", LIVE_SYMBOLS);
    return () => disconnectAll();
  }, [connect, disconnectAll]);

  const value = useMemo<LiveTickersState>(() => {
    const merged = mergeTickers(wsTickers, dbTickers ?? [], LIVE_SYMBOLS);
    const wsState = connections.get("binance");

    let dominant: TickerSource = "demo";
    let dominantProvider: "binance" | "okx" | null = null;
    for (const t of merged.values()) {
      if (t.source === "ws") {
        dominant = "ws";
        dominantProvider = t.provider === "okx" ? "okx" : "binance";
        break;
      }
      if (t.source === "db") dominant = "db";
    }

    return {
      tickers: merged,
      list: LIVE_SYMBOLS.map((s) => merged.get(s)).filter(
        (t): t is LiveTicker => Boolean(t),
      ),
      wsStatus: wsState?.status ?? "idle",
      dominantSource: dominant,
      dominantProvider,
      lastUpdate,
    };
  }, [wsTickers, dbTickers, connections, lastUpdate]);

  return (
    <LiveTickersContext.Provider value={value}>
      {children}
    </LiveTickersContext.Provider>
  );
}

export function useLiveTickers(): LiveTickersState {
  const ctx = useContext(LiveTickersContext);
  if (!ctx) {
    throw new Error("useLiveTickers doit être utilisé sous <LiveMarketProvider>.");
  }
  return ctx;
}
