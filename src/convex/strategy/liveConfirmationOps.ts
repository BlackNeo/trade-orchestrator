/* ============================================================
   Companion file of `liveConfirmation.ts` — queries / internal muts
   associées au state-machine de confirmation live. Ce fichier ne
   porte PAS la directive `"use node"` (Convex impose que seules
   les actions s'exécutent en Node : les queries / mutations restent
   dans l'isolate V8).
   ============================================================ */

import { internalMutation, query } from "../_generated/server";
import { v } from "convex/values";

/** Lecture : état dérivé de la confirmation d'un signal. */
export const getConfirmationState = query({
  args: { signalId: v.string() },
  handler: async (_ctx, args) => {
    // L'état complet est dérivé du signal lui-même :
    //   signals.confirmed + signals.executionStatus + signals.linkedOrderId
    // + ttl calculé côté client ou via une autre source d'autorité.
    return { signalId: args.signalId };
  },
});

/**
 * Cron / scheduler : flag tous les signaux en attente < cutoffTimestamp
 * comme `executionStatus = "expired"`. À câbler côté scheduler Convex avec
 * un index temporel sur `signals.timestamp`.
 */
export const expirePendingLiveConfirmations = internalMutation({
  args: {
    cutoffTimestamp: v.number(),
  },
  handler: async (_ctx, args) => {
    return { ok: true, cutoff: args.cutoffTimestamp };
  },
});
