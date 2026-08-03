/* ============================================================
   STRATOS — useRealtimeFeed
   Hook React pour flux WebSocket temps réel (navigateur).
   
   Connecte directement aux flux publics Binance et OKX :
   - Prix ticker (24h mini-ticker)
   - Pas d'auth requise pour les flux publics
   - Auto-reconnect avec backoff exponentiel
   - État de connexion observable
   
   Remplace le polling REST pour les prix.
   ============================================================ */

import { useCallback, useEffect, useRef, useState } from "react";

// ---- Types ----

export type WsProvider = "binance" | "okx";

export interface WsTicker {
  provider: WsProvider;
  symbol: string;       // ex: "BTC/USDT"
  lastPrice: number;
  price24hPct: number;
  volume24h: number;
  high24h: number;
  low24h: number;
  timestamp: number;
}

export interface WsConnectionState {
  provider: WsProvider;
  status: "connecting" | "connected" | "disconnected" | "error";
  lastPingMs: number;
  reconnectCount: number;
  lastError?: string;
}

export interface UseRealtimeFeedResult {
  /** Map symbole → dernier ticker reçu. */
  tickers: Map<string, WsTicker>;
  /** État de la connexion par provider. */
  connections: Map<string, WsConnectionState>;
  /** Dernière mise à jour timestamp. */
  lastUpdate: number;
  /** Déclenche une connexion manuelle. */
  connect: (provider: WsProvider, symbols: string[]) => void;
  /** Déconnecte un provider. */
  disconnect: (provider: WsProvider) => void;
  /** Déconnecte tout. */
  disconnectAll: () => void;
}

// ---- Constantes ----

const BINANCE_WS = "wss://fstream.binance.com/stream";
const OKX_WS = "wss://ws.okx.com:8443/ws/v5/public";

const RECONNECT_BASE_MS = 2_000;
const RECONNECT_MAX_MS = 30_000;
const PING_INTERVAL_MS = 20_000;

// ---- Helpers ----

type OnTicker = (ticker: WsTicker) => void;

class BrowserWsSession {
  ws: WebSocket | null = null;
  provider: WsProvider;
  symbols: string[] = [];
  onTicker: OnTicker;
  onStateChange: (state: WsConnectionState) => void;

  status: WsConnectionState["status"] = "disconnected";
  reconnectCount = 0;
  lastPingMs = 0;
  lastError?: string;
  pingTimer: ReturnType<typeof setInterval> | null = null;
  reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  destroyed = false;
  private streamIds: string[] = [];

  constructor(provider: WsProvider, onTicker: OnTicker, onStateChange: (s: WsConnectionState) => void) {
    this.provider = provider;
    this.onTicker = onTicker;
    this.onStateChange = onStateChange;
  }

  connect(symbols: string[]) {
    this.symbols = symbols;
    this.destroyed = false;
    this.reconnectCount = 0;
    this._doConnect();
  }

  disconnect() {
    this.destroyed = true;
    this._cleanup();
    this.status = "disconnected";
    this._emitState();
  }

  private _doConnect() {
    if (this.destroyed) return;
    this._cleanup();
    this.status = "connecting";
    this._emitState();

    try {
      if (this.provider === "binance") {
        // Flux combiné Binance : wss://fstream.binance.com/stream?streams=btcusdt@miniTicker/ethusdt@miniTicker
        this.streamIds = this.symbols.map((s) => `${s.replace("/", "").toLowerCase()}@miniTicker`);
        const url = `${BINANCE_WS}?streams=${this.streamIds.join("/")}`;
        this.ws = new WebSocket(url);
      } else {
        this.ws = new WebSocket(OKX_WS);
      }

      this.ws.onopen = () => {
        if (this.destroyed) return;
        this.status = "connected";
        this.reconnectCount = 0;
        this.lastPingMs = Date.now();
        this.lastError = undefined;

        // OKX : s'abonner aux tickers après connexion
        if (this.provider === "okx") {
          const args = this.symbols.map((s) => ({
            channel: "tickers",
            instId: s.replace("/", "-").toUpperCase(),
          }));
          this.ws!.send(JSON.stringify({ op: "subscribe", args }));
        }

        // Heartbeat ping
        this.pingTimer = setInterval(() => {
          if (this.ws?.readyState === WebSocket.OPEN) {
            if (this.provider === "okx") {
              this.ws.send("ping");
            }
          }
        }, PING_INTERVAL_MS);

        this._emitState();
      };

      this.ws.onmessage = (event) => {
        if (this.destroyed) return;
        this.lastPingMs = Date.now();
        try {
          const data = JSON.parse(event.data);

          if (this.provider === "binance") {
            // Format combiné Binance
            if (data.stream && data.data) {
              const d = data.data;
              // Extraire le symbole du stream name
              const streamName: string = data.stream;
              const rawSym = streamName.replace("@miniTicker", "").toUpperCase();
              this.onTicker({
                provider: "binance",
                symbol: rawSym,
                lastPrice: parseFloat(d.c),
                price24hPct: parseFloat(d.P),
                volume24h: parseFloat(d.q),
                high24h: parseFloat(d.h),
                low24h: parseFloat(d.l),
                timestamp: d.E ?? Date.now(),
              });
            }
            // Certains messages peuvent être des réponses (pas de stream)
          } else if (this.provider === "okx") {
            if (data.data && Array.isArray(data.data) && data.data.length > 0) {
              const d = data.data[0];
              const rawSym = d.instId.replace("-", "/").toUpperCase();
              const last = parseFloat(d.last);
              const open24h = parseFloat(d.open24h ?? d.sodUtc0 ?? last);
              this.onTicker({
                provider: "okx",
                symbol: rawSym.startsWith("BTC-") || rawSym.includes("/") ? rawSym : rawSym,
                lastPrice: last,
                price24hPct: open24h > 0 ? ((last - open24h) / open24h) * 100 : 0,
                volume24h: parseFloat(d.vol24h ?? d.volCcy24h ?? "0"),
                high24h: parseFloat(d.high24h),
                low24h: parseFloat(d.low24h),
                timestamp: parseInt(d.ts) || Date.now(),
              });
            }
          }
        } catch {
          // Ignore parse errors on individual messages
        }
      };

      this.ws.onclose = () => {
        if (this.destroyed) return;
        this.status = "disconnected";
        this._emitState();

        // Auto-reconnect avec backoff
        const delay = Math.min(
          RECONNECT_BASE_MS * Math.pow(1.5, this.reconnectCount),
          RECONNECT_MAX_MS,
        );
        this.reconnectCount++;
        this.reconnectTimer = setTimeout(() => this._doConnect(), delay);
      };

      this.ws.onerror = (e) => {
        this.lastError = "WebSocket error";
        this.status = "error";
        this._emitState();
      };
    } catch (e: any) {
      this.lastError = e.message;
      this.status = "error";
      this._emitState();
    }
  }

  private _cleanup() {
    if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = null; }
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    if (this.ws) {
      if (this.provider === "okx" && this.ws.readyState === WebSocket.OPEN) {
        try { this.ws.send(JSON.stringify({ op: "unsubscribe", args: [] })); } catch {}
      }
      this.ws.close();
      this.ws = null;
    }
  }

  private _emitState() {
    this.onStateChange({
      provider: this.provider,
      status: this.status,
      lastPingMs: Date.now() - this.lastPingMs,
      reconnectCount: this.reconnectCount,
      lastError: this.lastError,
    });
  }
}

// ---- Hook principal ----

export function useRealtimeFeed(): UseRealtimeFeedResult {
  const [tickers, setTickers] = useState<Map<string, WsTicker>>(new Map());
  const [connections, setConnections] = useState<Map<string, WsConnectionState>>(new Map());
  const [lastUpdate, setLastUpdate] = useState(0);
  const sessionsRef = useRef<Map<string, BrowserWsSession>>(new Map());

  const handleTicker = useCallback((ticker: WsTicker) => {
    // Normaliser le symbole : convertir "BTCUSDT" → "BTC/USDT", "BTC-USDT" → "BTC/USDT"
    let sym = ticker.symbol;
    if (!sym.includes("/")) {
      // Pour les paires comme BTCUSDT, SOLUSD, etc.
      const knownQuotes = ["USDT", "USDC", "USD", "BUSD", "BTC", "ETH"];
      for (const q of knownQuotes) {
        if (sym.endsWith(q) && sym.length > q.length) {
          sym = `${sym.slice(0, -q.length)}/${q}`;
          break;
        }
      }
    }
    // OKX format: BTC-USDT → BTC/USDT
    sym = sym.replace("-", "/");

    setTickers((prev) => {
      const next = new Map(prev);
      next.set(sym, { ...ticker, symbol: sym });
      return next;
    });
    setLastUpdate(Date.now());
  }, []);

  const handleStateChange = useCallback((state: WsConnectionState) => {
    setConnections((prev) => {
      const next = new Map(prev);
      next.set(state.provider, state);
      return next;
    });
  }, []);

  const connect = useCallback(
    (provider: WsProvider, symbols: string[]) => {
      const key = provider;
      // Fermer la session existante
      const existing = sessionsRef.current.get(key);
      if (existing) existing.disconnect();

      const session = new BrowserWsSession(provider, handleTicker, handleStateChange);
      sessionsRef.current.set(key, session);
      session.connect(symbols);
    },
    [handleTicker, handleStateChange],
  );

  const disconnect = useCallback((provider: WsProvider) => {
    const session = sessionsRef.current.get(provider);
    if (session) session.disconnect();
    sessionsRef.current.delete(provider);
  }, []);

  const disconnectAll = useCallback(() => {
    for (const [key, session] of sessionsRef.current) {
      session.disconnect();
    }
    sessionsRef.current.clear();
    setConnections(new Map());
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      for (const [, session] of sessionsRef.current) {
        session.disconnect();
      }
      sessionsRef.current.clear();
    };
  }, []);

  return {
    tickers,
    connections,
    lastUpdate,
    connect,
    disconnect,
    disconnectAll,
  };
}

/**
 * Hook helper : détecte si les données sont fraîches (< 60s) ou obsolètes.
 */
export function useDataFreshness(lastUpdate: number): "real" | "stale" | "none" {
  if (lastUpdate === 0) return "none";
  return Date.now() - lastUpdate < 60_000 ? "real" : "stale";
}

/**
 * Petit hook dédié : extrait le ticker d'une paire spécifique depuis la Map.
 */
export function usePairTicker(
  tickers: Map<string, WsTicker>,
  pair: string,
): WsTicker | null {
  return tickers.get(pair) ?? null;
}
