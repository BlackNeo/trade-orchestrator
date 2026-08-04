/**
 * Masquage UI (Phase 3) — % de méthode exposé selon le rôle.
 *
 * Miroir frontend de `METHOD_ACCESS_BY_ROLE` (src/convex/schema.ts) :
 *   viewer 20% · moderator 30% · admin 40% · master 55% ·
 *   super_admin 85% · god 100%.
 *
 * Ce module est volontairement sans dépendance serveur (importable depuis
 * le bundle React). La valeur de référence reste `users.methodAccess`
 * (définie côté backend) ; le rôle ne sert que de repli pour les comptes
 * hérités sans valeur enregistrée.
 */

export const METHOD_ACCESS_BY_ROLE: Record<string, number> = {
  god: 100,
  super_admin: 85,
  master: 55,
  admin: 40,
  moderator: 30,
  viewer: 20,
};

/** % de méthode par défaut pour un rôle donné (repli sécurisé : 20). */
export function roleMethodAccess(role: string | null | undefined): number {
  return METHOD_ACCESS_BY_ROLE[role ?? "viewer"] ?? 20;
}

/** % effectif : la valeur stockée prime, sinon la valeur du rôle. */
export function userMethodAccess(
  role: string | null | undefined,
  stored: number | null | undefined,
): number {
  // GOD est le propriétaire : il voit toujours 100 % — jamais dégradé par
  // une valeur stockée corrompue ou un rôle hérité.
  if (role === "god") return 100;
  return typeof stored === "number" ? stored : roleMethodAccess(role);
}

/** L'utilisateur a-t-il accès à un niveau de méthode donné ? */
export function canAccess(
  required: number,
  role: string | null | undefined,
  stored: number | null | undefined,
): boolean {
  return userMethodAccess(role, stored) >= required;
}

/**
 * Seuil des métriques de performance détaillées (Phase 5 — masquage fin) :
 * Sharpe, drawdown, expositions, concentration, win rate. Réservé à
 * master (55) et au-dessus.
 */
export const DETAILED_ACCESS = 55;

/** L'utilisateur peut-il voir les métriques de performance détaillées ? */
export function canViewDetailed(
  role: string | null | undefined,
  stored: number | null | undefined,
): boolean {
  return canAccess(DETAILED_ACCESS, role, stored);
}

/**
 * Seuil des garde-fous de gestion (Phase 7 — philosophie zen) :
 * réglages de méthode visibles dès master (55). Le Master garde la main
 * sur la philosophie (Ichimoku, breakeven) ; les profondeurs restent 85+.
 */
export const GUARDRAIL_ACCESS = 55;

/** L'utilisateur peut-il voir/customiser les garde-fous de gestion ? */
export function canViewGuardrails(
  role: string | null | undefined,
  stored: number | null | undefined,
): boolean {
  return canAccess(GUARDRAIL_ACCESS, role, stored);
}

/**
 * Seuil des éléments sensibles de la méthode (Phase 4 — masquage fin) :
 * indicateurs de confirmation récents (Swift Custom Améliorée), logique
 * interne du copilote, structure d'allocation du capital. Réservé à
 * super_admin (85) et god (100).
 */
export const SENSITIVE_ACCESS = 85;

/** L'utilisateur peut-il voir les éléments sensibles de la méthode ? */
export function canViewSensitive(
  role: string | null | undefined,
  stored: number | null | undefined,
): boolean {
  return canAccess(SENSITIVE_ACCESS, role, stored);
}

/**
 * Seuil des éléments internes les plus profonds de la méthode (Phase 4b) :
 * sources de résolution du Constants Engine. Réservé à god uniquement (100).
 */
export const GOD_ACCESS = 100;

/** L'utilisateur peut-il voir les éléments réservés à god (100) ? */
export function canViewGod(
  role: string | null | undefined,
  stored: number | null | undefined,
): boolean {
  return userMethodAccess(role, stored) >= GOD_ACCESS;
}

/**
 * Seuil minimum de méthode requis pour chaque page du dashboard.
 *
 *   20 — viewer      : vue opérationnelle démo (overview, stratégies,
 *                      positions, ordres, portefeuille, readme)
 *   30 — moderator   : + monitoring (régime, journal des signaux, logs,
 *                      notifications, roadmap)
 *   40 — admin       : + système (providers, risk, maintenance, copilot,
 *                      paramètres, administration)
 *   55 — master      : + analyse avancée (backtests, analytics)
 *   85 — super_admin : + Constants Engine (réglages fins de la méthode)
 *  100 — god         : tout (aucune page au-dessus de 85)
 */
export const PAGE_MIN_ACCESS: Record<string, number> = {
  // PRINCIPAL
  "": 20, // overview
  strategies: 20,
  positions: 20,
  orders: 20,
  portfolio: 20,
  readme: 20,
  // MONITORING
  regime: 30,
  signals: 30,
  logs: 30,
  notifications: 30,
  roadmap: 30,
  // SYSTÈME
  providers: 40,
  risk: 40,
  maintenance: 40,
  copilot: 40,
  settings: 40,
  admin: 40,
  // ANALYSE
  backtests: 55,
  analytics: 55,
  // MOTEURS (réglages fins)
  constants: 85,
};
