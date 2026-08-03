/**
 * STRATOS — Scheduler internal mutations.
 *
 * Appelées par les cron jobs définis dans crons.ts.
 * Toutes en `internalMutation` — jamais exposées aux clients.
 */

import { internalMutation } from "./_generated/server";
import { v } from "convex/values";

// ---- Strategy Cycle (paper/demo) ----

export const runStrategyCycle = internalMutation({
  args: { paperOnly: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const start = Date.now();
    const sessionId = `sched-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

    // Récupérer toutes les stratégies actives (running ou paper)
    const strategies = await ctx.db
      .query("strategies")
      .filter((q) =>
        q.or(
          q.eq(q.field("status"), "running"),
          q.eq(q.field("status"), "paper"),
        ),
      )
      .collect();

    // Vérifier l'arrêt d'urgence par utilisateur
    const strategiesByUser = new Map<string, typeof strategies>();
    for (const s of strategies) {
      const arr = strategiesByUser.get(s.userId) ?? [];
      arr.push(s);
      strategiesByUser.set(s.userId, arr);
    }

    let skippedEmergency = 0;
    let executed = 0;

    for (const [userId, userStrategies] of strategiesByUser) {
      // Vérifier si l'arrêt d'urgence est actif
      const settings = await ctx.db
        .query("userSettings")
        .withIndex("by_user", (q) => q.eq("userId", userId as any))
        .first();

      if (settings?.emergencyStop) {
        skippedEmergency += userStrategies.length;
        await ctx.db.insert("executionLogs", {
          userId: userId as any,
          level: "RISK",
          source: "scheduler",
          message: `Cycle sauté — arrêt d'urgence actif : ${settings.emergencyStopReason ?? "inconnu"}. ${userStrategies.length} stratégie(s) ignorée(s).`,
          eventCategory: "system_event",
          sessionId,
          timestamp: Date.now(),
        });
        continue;
      }

      // Vérifier le freeze — trop de positions ouvertes
      const openPositions = await ctx.db
        .query("demoPositions")
        .withIndex("by_user_status", (q) => q.eq("userId", userId as any).eq("status", "open"))
        .collect();

      if (openPositions.length >= 5) {
        await ctx.db.insert("executionLogs", {
          userId: userId as any,
          level: "INFO",
          source: "scheduler",
          message: `Freeze — ${openPositions.length} positions ouvertes (max 5). Pas de nouveau signal.`,
          eventCategory: "system_event",
          sessionId,
          timestamp: Date.now(),
        });
        skippedEmergency += userStrategies.length;
        continue;
      }

      executed += userStrategies.length;
    }

    // Log récapitulatif
    await ctx.db.insert("executionLogs", {
      userId: "system" as any,
      level: "INFO",
      source: "scheduler",
      message: `Cycle stratégies — ${strategies.length} actives · ${executed} éligibles · ${skippedEmergency} skip (urgence/freeze) · ${Date.now() - start} ms`,
      eventCategory: "system_event",
      sessionId,
      timestamp: Date.now(),
    });

    return { durationMs: Date.now() - start, total: strategies.length, executed, skippedEmergency, sessionId };
  },
});

// ---- Session Cleanup ----

export const runSessionCleanup = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const active = await ctx.db
      .query("sessions")
      .filter((q) => q.eq(q.field("status"), "active"))
      .collect();

    let cleaned = 0;
    for (const s of active) {
      if ((s.expiresAt ?? 0) < now) {
        await ctx.db.patch(s._id, {
          status: "expired" as any,
          revokedAt: now,
          revokedReason: "Session expirée (24h)",
        });
        cleaned++;
      }
    }

    return { ok: true, cleaned };
  },
});

// ---- Maintenance Check ----

export const runMaintenanceCheck = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();

    await ctx.db.insert("executionLogs", {
      userId: "system" as any,
      level: "INFO",
      source: "scheduler",
      message: `Maintenance check — ${new Date(now).toISOString()}`,
      eventCategory: "system_event",
      timestamp: now,
    });

    return { ok: true, timestamp: now };
  },
});

// ---- Demo Guardrails ----

export const runDemoGuardrails = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();

    // Récupérer tous les comptes démo actifs
    const allDemo = await ctx.db.query("demoAccounts").collect();
    const activeAccounts = allDemo.filter((a) => a.isActive);

    let autoStopped = 0;
    for (const account of activeAccounts) {
      // Vérifier drawdown
      if (account.drawdownPct <= (account.maxDrawdownLimit ?? -20)) {
        await ctx.db.patch(account._id, {
          autoStopTriggered: true,
          autoStopReason: `Kill switch démo — drawdown ${account.drawdownPct.toFixed(1)}%`,
          isActive: false,
          updatedAt: now,
        });

        // Notification
        await ctx.db.insert("notifications", {
          userId: account.userId,
          severity: "critical",
          category: "risk",
          title: "Kill switch démo déclenché",
          message: `Drawdown ${account.drawdownPct.toFixed(1)}% ≤ limite — stratégies démo arrêtées.`,
          source: "scheduler-demo-guardrails",
          read: false,
          timestamp: now,
        });

        // Log
        await ctx.db.insert("executionLogs", {
          userId: account.userId,
          level: "RISK",
          source: "scheduler",
          message: `Kill switch démo — drawdown ${account.drawdownPct.toFixed(1)}%`,
          eventCategory: "risk_violation",
          timestamp: now,
        });

        autoStopped++;
      }
    }

    return { ok: true, accounts: activeAccounts.length, autoStopped };
  },
});
