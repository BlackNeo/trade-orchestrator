/**
 * STRATOS — Scheduler (Convex cron jobs).
 *
 * Jobs planifiés qui tournent en arrière-plan :
 *
 *  1. strategy-cycle → toutes les 5 min :
 *     Inventorie les stratégies actives et log l'activité.
 *
 *  2. session-cleanup → toutes les heures :
 *     Nettoie les sessions expirées (> 24h).
 *
 *  3. maintenance-check → toutes les 24h (03:00 UTC) :
 *     Log de maintenance programmé.
 *
 *  4. demo-guardrails → toutes les 5 min :
 *     Vérifie les garde-fous des comptes démo actifs (drawdown, kill switch).
 */

import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// ── Toutes les 5 minutes : inventorie les stratégies actives ──
crons.interval(
  "strategy-cycle",
  { minutes: 5 },
  internal.scheduler.runStrategyCycle,
  { paperOnly: true },
);

// ── Toutes les heures : nettoie les sessions expirées ──
crons.interval(
  "session-cleanup",
  { hours: 1 },
  internal.scheduler.runSessionCleanup,
  {},
);

// ── Tous les jours à 03:00 UTC : check de maintenance ──
crons.cron(
  "maintenance-check",
  "0 3 * * *",
  internal.scheduler.runMaintenanceCheck,
  {},
);

// ── Toutes les 5 minutes : vérifie les garde-fous démo ──
crons.interval(
  "demo-guardrails",
  { minutes: 5 },
  internal.scheduler.runDemoGuardrails,
  {},
);

// ── Toutes les 1 minute : expire les pending live confirmations au TTL ──
//    Premier verrou de production : la file d'attente durable
//    (liveOrderRequests) passe toute demande pending au-delà de sa TTL
//    (5 min par défaut) en statut « expired ». Sans ce cron, un signal
//    jamais confirmé resterait pending indéfiniment après un incident
//    (instance Convex restart, crash UI, etc.).
crons.interval(
  "live-confirmation-expire",
  { minutes: 5 },
  internal.strategy.liveConfirmationOps.expirePendingLiveConfirmations,
  { cutoffTimestamp: Date.now() },
);

// ── Toutes les 24h : GC des idempotency records expirés (> 24h) ──
crons.interval(
  "live-idempotency-gc",
  { hours: 24 },
  internal.strategy.liveConfirmationOps.purgeExpiredIdempotencyRecords,
  { cutoffTimestamp: Date.now() - 24 * 60 * 60 * 1000 },
);

export default crons;
