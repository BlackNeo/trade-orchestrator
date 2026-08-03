/**
 * Hook de session UI persistante via localStorage.
 *
 * Survit aux refreshes de page : mode d'exécution (demo/paper/live),
 * module actif, source de données, dernière visite.
 *
 * Utilisation :
 *   const { session, setActiveModule, setExecutionMode, setDataSource } = useSession();
 */

import { useCallback, useEffect, useState } from "react";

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
}

const STORAGE_KEY = "stratos_session";

const DEFAULT_SESSION: SessionState = {
  activeModule: "",
  executionMode: "demo",
  dataSource: "demo",
  lastVisit: Date.now(),
};

function readSession(): SessionState {
  if (typeof window === "undefined") return { ...DEFAULT_SESSION };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SESSION };
    const parsed = JSON.parse(raw) as Partial<SessionState>;
    return {
      activeModule: parsed.activeModule ?? DEFAULT_SESSION.activeModule,
      executionMode: parsed.executionMode ?? DEFAULT_SESSION.executionMode,
      dataSource: parsed.dataSource ?? DEFAULT_SESSION.dataSource,
      lastVisit: parsed.lastVisit ?? Date.now(),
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

  return {
    session,
    setActiveModule,
    setExecutionMode,
    setDataSource,
  };
}
