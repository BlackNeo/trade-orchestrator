/**
 * Hook de session UI persistante via localStorage.
 *
 * Survit aux refreshes de page : mode d'exécution (demo/paper/live),
 * module actif, source de données, dernière visite.
 *
 * Génère automatiquement un sessionId unique qui survit pendant toute
 * la durée de vie du navigateur. Ce sessionId est utilisé pour grouper
 * les logs par « session de trading ». Un nouveau sessionId est généré
 * uniquement si l'ancien est absent (nouveau navigateur ou cache vidé).
 *
 * Utilisation :
 *   const { session, sessionId, setActiveModule, ... } = useSession();
 */

import { useCallback, useEffect, useMemo, useState } from "react";

export type ExecutionMode = "demo" | "paper" | "live";
export type DataSource = "demo" | "paper" | "live" | "testnet";

export interface SessionState {
  /** Dernier module visité dans le dashboard (ex: "strategies", "overview"). */
  activeModule: string;
  /** Mode d'exécution choisi par l'utilisateur. */
  executionMode: ExecutionMode;
  /** Source de données actuelle. */
  dataSource: DataSource;
  /** Timestamp de la dernière visite. */
  lastVisit: number;
  /** Identifiant unique de session de trading (généré au premier accès). */
  sessionId: string;
  /** Timestamp de début de session. */
  sessionStartedAt: number;
}

const STORAGE_KEY = "stratos_session";

/** Génère un ID de session unique (16 caractères alphanumériques + timestamp). */
function generateSessionId(): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let id = "";
  for (let i = 0; i < 16; i++) {
    id += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `${id}-${Date.now().toString(36)}`;
}

const DEFAULT_SESSION: SessionState = {
  activeModule: "",
  executionMode: "demo",
  dataSource: "demo",
  lastVisit: Date.now(),
  sessionId: generateSessionId(),
  sessionStartedAt: Date.now(),
};

function readSession(): SessionState {
  if (typeof window === "undefined") return { ...DEFAULT_SESSION };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SESSION };
    const parsed = JSON.parse(raw) as Partial<SessionState>;
    // Ne régénère le sessionId QUE s'il est absent (nouveau navigateur / cache vidé)
    const existingSessionId = parsed.sessionId ?? generateSessionId();
    return {
      activeModule: parsed.activeModule ?? DEFAULT_SESSION.activeModule,
      executionMode: parsed.executionMode ?? DEFAULT_SESSION.executionMode,
      dataSource: parsed.dataSource ?? DEFAULT_SESSION.dataSource,
      lastVisit: parsed.lastVisit ?? Date.now(),
      sessionId: existingSessionId,
      sessionStartedAt: parsed.sessionStartedAt ?? Date.now(),
    };
  } catch {
    return { ...DEFAULT_SESSION };
  }
}

function writeSession(state: SessionState) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, lastVisit: Date.now() }));
  } catch { /* quota exceeded, ignore */ }
}

export function useSession() {
  const [session, setSession] = useState<SessionState>(() => readSession());

  // Hydrate depuis localStorage au montage (au cas où un autre onglet modifie)
  useEffect(() => {
    const stored = readSession();
    setSession((prev) => {
      if (
        stored.activeModule !== prev.activeModule ||
        stored.executionMode !== prev.executionMode ||
        stored.dataSource !== prev.dataSource
      ) {
        return stored;
      }
      return prev;
    });
  }, []);

  // Écouter les changements cross-tab
  useEffect(() => {
    const handler = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setSession(readSession());
      }
    };
    window.addEventListener("storage", handler);
    return () => window.removeEventListener("storage", handler);
  }, []);

  const setActiveModule = useCallback((module: string) => {
    setSession((prev) => {
      const next = { ...prev, activeModule: module, lastVisit: Date.now() };
      writeSession(next);
      return next;
    });
  }, []);

  const setExecutionMode = useCallback((mode: ExecutionMode) => {
    setSession((prev) => {
      const next = { ...prev, executionMode: mode, lastVisit: Date.now() };
      writeSession(next);
      return next;
    });
  }, []);

  const setDataSource = useCallback((source: DataSource) => {
    setSession((prev) => {
      const next = { ...prev, dataSource: source, lastVisit: Date.now() };
      writeSession(next);
      return next;
    });
  }, []);

  /** Génère une nouvelle session (ex: reset manuel des logs). */
  const regenerateSessionId = useCallback(() => {
    setSession((prev) => {
      const next = {
        ...prev,
        sessionId: generateSessionId(),
        sessionStartedAt: Date.now(),
        lastVisit: Date.now(),
      };
      writeSession(next);
      return next;
    });
  }, []);

  // Extraire le sessionId pour usage direct dans les appels log
  const sessionId = useMemo(() => session.sessionId, [session.sessionId]);

  return {
    session,
    sessionId,
    setActiveModule,
    setExecutionMode,
    setDataSource,
    regenerateSessionId,
  };
}
