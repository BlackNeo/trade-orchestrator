import { TermWindow } from "@/components/terminal/TermWindow";
import { Pill } from "@/components/terminal/Pill";
import { Link } from "react-router";
import {
  CheckCircle2,
  Clock,
  Wrench,
  ArrowRight,
  FileText,
} from "lucide-react";

type PhaseStatus = keyof typeof STATUS_CONFIG;

interface Phase {
  phase: string;
  date: string;
  status: PhaseStatus;
  items: string[];
}

const PHASES: Phase[] = [
  {
    phase: "MVP — Fondations",
    date: "Juin – Juillet 2026",
    status: "completed" as const,
    items: [
      "Connexion OKX + Binance (lecture API, testnet)",
      "4 familles de stratégies (momentum, trend, breakout, EMA/ATR)",
      "Dashboard 13 modules avec navigation",
      "Risk engine : stop loss, drawdown, kill switch",
      "Journal d'exécution horodaté",
      "Backtest simple par stratégie",
      "Mode démo avec capital virtuel",
      "RBAC 4 rôles (super_admin, admin, moderator, viewer)",
    ],
  },
  {
    phase: "v1.0 — Produit exploitable",
    date: "Juillet – Août 2026",
    status: "completed" as const,
    items: [
      "Pipeline E2E : signal → risk → ordre → position → audit",
      "Exit engine adaptatif (SL/TP/trailing stop ATR)",
      "4 moteurs métier : Constants Engine, Regime Detector, Maintenance Job, Strategy Copilot",
      "9 paires MVP × 3 horizons avec fallback devise",
      "Swift Custom + Swift Custom Améliorée (6 indicateurs)",
      "WebSocket temps réel Binance/OKX (prix, positions, ordres)",
      "128 tests unitaires (executor, risk, permissions, exit, copilot)",
      "CI/CD pipeline GitHub Actions (typecheck, test, build)",
      "Panneaux UI pour les 4 moteurs",
    ],
  },
  {
    phase: "v2.0 — Résilience & Qualité",
    date: "Août – Septembre 2026",
    status: "completed" as const,
    items: [
      "Responsive mobile-first (Sheet sidebar, touch-friendly)",
      "i18n Anglais + Espagnol (/en/, /es/)",
      "Audit complet v2.0 (30 382 lignes, 138 fichiers)",
      "Rate limiting API exchange + retry intelligent",
      "Séparation stricte live / paper / demo",
      "Permissions visibles dans l'UI selon rôle",
      "Roadmap publique + cache des indicateurs propriétaires",
      "Connexion PIN digit-only (InputOTP 8 chiffres)",
    ],
  },
  {
    phase: "v3.0 — Production Ready",
    date: "Septembre – Octobre 2026",
    status: "completed" as const,
    items: [
      "Démo ouverte à tous les rôles — lancement paramétré depuis l'Overview",
      "Démo fonctionnelle avec credentials OKX réels",
      "Session persistante (survit aux refresh, background job)",
      "Flux marché public redondant Binance + OKX (repli complet sans clé API)",
      "Landing publique refondue — copy moins technique, parallax + marquee",
      "Groupes utilisateurs (admin crée des groupes)",
      "Bouton reset factory (super-admin uniquement)",
      "Freeze automatique quand max positions atteint",
      "Stack management : 3-8% par trade, max 80% engagé",
      "Déploiement production (VPS dédié)",
      "Logs classés par session de trading",
    ],
  },
  {
    phase: "v3.3-FINAL — TAO (Advanced Vetted Application)", 
    date: "4 août 2026",
    status: "completed" as const,
    items: [
      "Audit public V3.3-FINAL = TAO publié, crawlable Perplexity (score 9.9/10, 465 tests, doctrine du financier, tiers petits porteurs)",
      "Moteur de scoring dynamique : 30 paires, 2–8 actives, couverture des frais (P0)",
      "Multi-TF 1,3,10 / 1,4,12 / 1,5,15 + Ichimoku indicatif (jamais bloquant)",
      "Copilot Yogi : sagesse, calme, constance — espérance 30-40% win rate",
      "Exécution live signée HMAC + confirmation manuelle + idempotence DB",
      "465 tests unitaires (backtest + demo pipeline + risk + RBAC + copilot + gestion + live + tiers petits porteurs + doctrine + IRC + ML Learner + installLock)",
      "Guards backend Phase 6 (ownership + methodAccess) sur endpoints démo",
      "Doc technique publique /tech accessible depuis la landing (sans dévoiler les réglages fins)",
    ],
  },
  {
    phase: "v3.1+ — Scale & Advanced",
    date: "Q4 2026 →",
    status: "planned" as const,
    items: [
      "Backtest engine avancé (walk-forward, Monte Carlo)",
      "Multi-provider simultané (OKX + Binance en parallèle)",
      "Notifications push (mobile + desktop)",
      "Export PDF des rapports d'audit et analytics",
      "Détection d'anomalies par ML léger",
      "Exécution live signée (ordres réels avec confirmation manuelle)",
      "Mode compétition (classement des stratégies entre utilisateurs)",
      "API publique pour stratégies custom",
      "Intégration TradingView webhooks",
    ],
  },
];

const STATS = [
  { label: "Paires surveillées", value: "30" },
  { label: "Fonctions Convex", value: "36" },
  { label: "Tests unitaires", value: "370" },
  { label: "Rôles RBAC", value: "6" },
  { label: "Pages dashboard", value: "19" },
  { label: "Moteurs métier", value: "5" },
];

const STATUS_CONFIG = {
  completed: { tone: "ok" as const, label: "terminé", icon: CheckCircle2 },
  "in-progress": { tone: "warn" as const, label: "en cours", icon: Clock },
  planned: { tone: "muted" as const, label: "planifié", icon: Wrench },
};

export function Roadmap() {
  return (
    <div className="fade-up space-y-6">
      <div>
        <p className="text-[11px] text-dim">roadmap · vision produit STRATOS</p>
        <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
          Roadmap STRATOS v3.3-FINAL — TAO · tiers petits porteurs
        </h1>
        <p className="mt-1.5 max-w-2xl text-[12px] leading-relaxed text-dim">
          Feuille de route complète du produit — du MVP fondateur jusqu'au déploiement
          production. Chaque phase est validée par des tests, un audit et un passage
          progressif en conditions réelles.
        </p>
      </div>

      {/* Stats bar */}
      <div className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border bg-border/70 md:grid-cols-6">
        {STATS.map((s) => (
          <div key={s.label} className="bg-card px-3.5 py-3">
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-dim">
              {s.label}
            </p>
            <p className="mt-1 text-[18px] font-bold tabular-nums tracking-tight text-ink">
              {s.value}
            </p>
          </div>
        ))}
      </div>

      {/* Phases */}
      <div className="space-y-4">
        {PHASES.map((phase) => {
          const cfg = STATUS_CONFIG[phase.status];
          const Icon = cfg.icon;
          // accent + pulse dérivés du tone (warn → amber/pulse, ok → green, muted → vert sobre)
          const accent = cfg.tone === "warn" ? "amber" : "green";
          return (
            <TermWindow
              key={phase.phase}
              title={`roadmap://${phase.phase.split(" — ")[0].toLowerCase().replace(/\s+/g, "-")}`}
              accent={accent}
              right={
                <Pill tone={cfg.tone} pulse={cfg.tone === "warn"}>
                  {cfg.label}
                </Pill>
              }
            >
              <div className="p-4">
                <div className="flex items-center gap-2">
                  <Icon className="size-4 text-ok" />
                  <h3 className="text-[14px] font-bold text-ink">{phase.phase}</h3>
                </div>
                <p className="mt-0.5 text-[11px] text-dim">{phase.date}</p>
                <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
                  {phase.items.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-[11.5px] text-ink">
                      <span className="mt-1 shrink-0 text-ok text-[10px]">▸</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </TermWindow>
          );
        })}
      </div>

      {/* Audit CTA */}
      <div className="rounded-lg border border-ok/20 bg-ok/5 p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <FileText className="mt-0.5 size-5 text-ok shrink-0" />
            <div>
              <p className="text-[13px] font-bold text-ink">
                Dernier rapport d&apos;audit — V3 = TAO
              </p>
              <p className="mt-0.5 text-[11.5px] text-dim">
                Score 9.9/10 · Advanced Vetted Application · 465 tests · 30 paires · RBAC 6 rôles · tiers petits porteurs (100 / 250 USD)
                · IRC + Co-pilot ML Learner · panneau admin + verrou GOD · WS redondant · scoring dynamique
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/audit"
              className="inline-flex items-center gap-1.5 rounded-md border border-ok/30 bg-ok/10 px-3.5 py-2 text-[11.5px] font-semibold text-ok transition-colors hover:bg-ok/20"
            >
              Centre d&apos;audit (v1 / v2 / v3)
              <ArrowRight className="size-3.5" />
            </Link>
            <a
              href="/audit-stratos-v3.html"
              className="inline-flex items-center gap-1.5 rounded-md border border-ok/30 px-3.5 py-2 text-[11.5px] font-semibold transition-colors hover:bg-ok/10"
            >
              V3 · TAO (public)
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
