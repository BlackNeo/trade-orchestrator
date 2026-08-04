/* ============================================================
   STRATOS — Staff Maintenance & Workspace Reset

   Deux mécanismes de propreté des données pour l'exploitation :

   1. `staffLoginSelfHeal` (internalMutation, déclenché au login du
      compte god / super_admin) :
      - purge les données démo legacy du staff — la DÉMO EST INVITÉ ONLY,
        aucune position/ordre/compte démo ne doit survivre sur un compte
        staff (c'est l'origine des « positions résiduelles ») ;
      - referme les positions IRC orphelines (session clôturée) ;
      - force `ircState = "auto"` pour le staff (simulation testnet) ;
      - planifie un tick IRC immédiat → la vue d'ensemble GOD se peuple
        sans attendre le cron toutes les 5 min (manqué quand le
        déploiement dev est recyclé avant — symptôme « vue vide »).

   2. `adminResetWorkspace` (mutation, GOD only) :
      - purge TOUTE la donnée de test/paper de la base : démo (comptes,
        positions, ordres, courbes), IRC (sessions, événements, auto-tune),
        backtests, signaux, logs, notifications, traces, runs de
        maintenance, snapshots de régime, overrides, versions de stratégie,
        confirmations live en attente ;
      - conserve : comptes, sessions, clés API, paramètres, règles de
        risque, données marché publiques et données de comptes réels.
      = « flush la BDD » en un clic, sans manipulation manuelle.
   ============================================================ */

import { internalMutation, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getCurrentUser } from "./users";
import { internal } from "./_generated/api";

const STAFF_ROLES = new Set(["god", "super_admin"]);

/**
 * Self-heal exécuté à chaque connexion d'un compte staff (god / super_admin).
 * Voir auth/pin.ts — planifié juste après la création de session.
 */
export const staffLoginSelfHeal = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.userId);
    if (!user) return { ok: false, reason: "user-not-found" };
    const role = (user.role ?? "viewer") as string;
    if (!STAFF_ROLES.has(role)) return { ok: false, reason: "not-staff" };

    const now = Date.now();
    const counters = {
      demoOrdersDeleted: 0,
      demoEquityDeleted: 0,
      demoAccountsDeleted: 0,
      legacyDemoPositionsDeleted: 0,
      orphanIrcPositionsClosed: 0,
      ircStateSet: false,
      ircTickScheduled: false,
    };

    // 1. Ordres démo — résidu de test pur pour le staff → suppression.
    const orders = await ctx.db
      .query("demoOrders")
      .withIndex("by_user_time", (q) => q.eq("userId", args.userId))
      .collect();
    for (const o of orders) {
      await ctx.db.delete(o._id);
      counters.demoOrdersDeleted += 1;
    }

    // 2. Courbes d'equity démo → suppression.
    const equity = await ctx.db
      .query("demoEquityCurve")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
    for (const e of equity) {
      await ctx.db.delete(e._id);
      counters.demoEquityDeleted += 1;
    }

    // 3. Comptes démo — la démo est INVITÉ ONLY : le staff n'en a jamais besoin.
    const accounts = await ctx.db
      .query("demoAccounts")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
    for (const a of accounts) {
      await ctx.db.delete(a._id);
      counters.demoAccountsDeleted += 1;
    }

    // 4. Sessions IRC encore ouvertes → pour distinguer les positions légitimes.
    const openSessions = new Set(
      (
        await ctx.db
          .query("ircSessions")
          .withIndex("by_user", (q) => q.eq("userId", args.userId))
          .collect()
      )
        .filter((s) => s.closedAt === undefined)
        .map((s) => s._id.toString()),
    );

    // 5. Positions démo du staff :
    //    - strategyId ne commence pas par "irc:" → legacy démo → SUPPRESSION
    //      (c'est elle qui fait réapparaître les « 6 positions ») ;
    //    - strategyId "irc:<session>" avec session clôturée → orpheline → fermeture.
    const positions = await ctx.db
      .query("demoPositions")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
    for (const p of positions) {
      const strategyId = (p as any).strategyId ?? "";
      if (!strategyId.startsWith("irc:")) {
        await ctx.db.delete(p._id);
        counters.legacyDemoPositionsDeleted += 1;
        continue;
      }
      const sessionId = strategyId.slice(4);
      if (!openSessions.has(sessionId) && p.status === "open") {
        await ctx.db.patch(p._id, {
          status: "closed",
          realizedPnl: p.unrealizedPnl ?? 0,
          closedAt: now,
          closePrice: p.markPrice,
        });
        counters.orphanIrcPositionsClosed += 1;
      }
    }

    // 6. Settings : démo off, IRC auto (simulation testnet du staff).
    const settings = await ctx.db
      .query("userSettings")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .first();
    if (settings) {
      await ctx.db.patch(settings._id, {
        demoMode: false,
        ircState: "auto",
        updatedAt: now,
      });
      counters.ircStateSet = true;
    }

    // 7. Tick IRC immédiat : la vue d'ensemble GOD se peuple en quelques
    //    secondes, sans dépendre du cron (déploiement dev recyclé ~2 min).
    await ctx.scheduler.runAfter(5_000, internal.strategy.ircActions.runForceTickAction, {
      nowMs: now + 5_000,
      mode: "fullcontrol",
      capitalPolicyTier: "small",
    });
    counters.ircTickScheduled = true;

    return { ok: true, role, counters };
  },
});

/** Tables entièrement purgées par le reset (données de test / paper uniquement). */
const RESET_TABLES = [
  "demoOrders",
  "demoPositions",
  "demoEquityCurve",
  "demoAccounts",
  "ircEvents",
  "ircSessions",
  "ircAutoTuneLog",
  "backtestResults",
  "signals",
  "executionLogs",
  "executionTraces",
  "notifications",
  "riskViolations",
  "maintenanceRuns",
  "regimeSnapshots",
  "constantsOverrides",
  "strategyVersions",
  "liveOrderRequests",
  "liveOrderIdempotency",
] as const;

/**
 * GOD only — réinitialisation complète de l'espace de travail.
 * Purge toutes les données de test ; conserve comptes, clés, settings,
 * règles de risque, données marché et données de comptes réels.
 */
export const adminResetWorkspace = mutation({
  args: {},
  handler: async (ctx) => {
    const actor = await getCurrentUser(ctx);
    if (!actor) throw new Error("Non authentifié.");
    if ((actor.role ?? "viewer") !== "god") {
      throw new Error("GOD only — réinitialisation de l'espace de travail refusée.");
    }

    const counts: Record<string, number> = {};
    for (const table of RESET_TABLES) {
      const rows = await ctx.db.query(table).collect();
      for (const row of rows) await ctx.db.delete(row._id);
      counts[table] = rows.length;
    }

    // Stratégies : configurations conservées, état et stats remis à zéro.
    let strategiesReset = 0;
    const strategies = await ctx.db.query("strategies").collect();
    for (const s of strategies) {
      await ctx.db.patch(s._id, {
        status: "stopped",
        pnl24h: 0,
        pnl30d: 0,
        winRate: 0,
        sharpe: 0,
        maxDrawdown: 0,
        trades30d: 0,
        autoDisableReason: undefined,
        updatedAt: Date.now(),
      });
      strategiesReset += 1;
    }
    counts.strategiesReset = strategiesReset;

    // Trace de l'opération (après purge des logs).
    await ctx.db.insert("executionLogs", {
      userId: actor._id,
      level: "INFO",
      source: "admin",
      message: `Réinitialisation de l'espace de travail — ${Object.values(counts).reduce(
        (a, b) => a + b,
        0,
      )} documents purgés`,
      eventCategory: "system_event",
      timestamp: Date.now(),
    });

    return { ok: true, at: Date.now(), counts };
  },
});
