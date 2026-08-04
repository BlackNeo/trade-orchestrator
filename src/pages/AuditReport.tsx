import { Link } from "react-router";
import {
  ArrowRight,
  ShieldCheck,
  FileText,
  Sparkles,
  FlaskConical,
  Boxes,
  CheckCircle2,
  Circle,
} from "lucide-react";

function CesItem({
  status,
  title,
  desc,
}: {
  status: "ok" | "pending";
  title: string;
  desc: string;
}) {
  const Icon = status === "ok" ? CheckCircle2 : Circle;
  return (
    <div className="flex items-start gap-2.5 rounded-md border border-border/60 bg-background/50 px-3 py-2.5">
      <Icon
        className={
          status === "ok"
            ? "mt-0.5 size-4 shrink-0 text-emerald-700"
            : "mt-0.5 size-4 shrink-0 text-muted-foreground"
        }
      />
      <div>
        <p className="font-bold text-[12.5px] leading-tight">
          {title}{" "}
          <span
            className={
              "ml-1 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider " +
              (status === "ok"
                ? "bg-emerald-700/15 text-emerald-700 border border-emerald-700/40"
                : "bg-muted text-muted-foreground border border-border")
            }
          >
            {status === "ok" ? "appliqué" : "déploiement"}
          </span>
        </p>
        <p className="mt-0.5 text-[11px] text-muted-foreground leading-relaxed">
          {desc}
        </p>
      </div>
    </div>
  );
}

/* ============================================================
   STRATOS — Audit dashboard
   Vue masquée : n'expose que les 3 versions d'audit sous forme
   de cartes (V3 = TAO · V2 = POC · V1 = MVP). Le détail complet
   (modules, RBAC, méthodologie) reste dans les rapports publics
   statiques (/audit-stratos-v3.html, /audit-stratos.html,
   /qa-plan.html) — crawlable pour Perplexity, sans authentification.
   ============================================================ */

interface AuditEntry {
  version: string;
  tag: string;
  label: string;
  date: string;
  score: string;
  verdict: string;
  tone: "ok" | "muted";
  icon: typeof Sparkles;
  href: string;
  highlights: string[];
}

const AUDITS: AuditEntry[] = [
  {
    version: "V3",
    tag: "TAO",
    label: "Advanced Vetted Application",
    date: "4 août 2026",
    score: "9.9/10",
    verdict: "Production-ready",
    tone: "ok",
    icon: Sparkles,
    href: "/audit-stratos-v3.html",
    highlights: [
      "RBAC 6 rôles (god → viewer) avec masquage fin",
      "Moteur de scoring dynamique : 30 paires, 2–8 actives, couverture des frais (P0)",
      "Multi-TF 1,3,10 / 1,4,12 / 1,5,15 + Ichimoku indicatif",
      "465 tests unitaires (backtest, demo, risk, copilot, RBAC, gestion, live, anti-brute-force, IRC + ML Learner)",
      "V3.3 — IRC : sessions démo auto 30 min–4 h, Co-pilot ML Learner (fullcontrol ≥ 55 %)",
      "V3.3 — Panneau admin IRC + verrou d'installation GOD (procédure email de secours)",
      "V3.3 — Doc technique publique /tech (architecture & sécurité, sans dévoiler la méthode)",
      "V3.3 — Fix runtime : CookieBanner sous BrowserRouter + config Vite hmr:false conforme",
    ],
  },
  {
    version: "V2",
    tag: "POC",
    label: "Proof of Concept",
    date: "3 août 2026",
    score: "9.0/10",
    verdict: "Feature complete",
    tone: "ok",
    icon: Boxes,
    href: "/audit-stratos-v3.html#v2-poc",
    highlights: [
      "13 modules + 4 moteurs métier (Constants, Regime, Maintenance, Copilot)",
      "9 paires MVP × 3 horizons avec fallback devise",
      "Swift Custom + Swift Custom Améliorée",
      "77 tests unitaires",
    ],
  },
  {
    version: "V1",
    tag: "MVP",
    label: "Minimum Viable Product",
    date: "2 août 2026",
    score: "8.5/10",
    verdict: "Foundations",
    tone: "muted",
    icon: FlaskConical,
    href: "/audit-stratos-v3.html#v1-mvp",
    highlights: [
      "4 familles de stratégies (momentum, trend, breakout, EMA/ATR)",
      "Pipeline E2E signal → risk → ordre → audit",
      "RBAC 4 rôles (super_admin, admin, moderator, viewer)",
      "Mode démo isolé avec kill-switch",
    ],
  },
];

export default function AuditReport() {
  return (
    <div
      className="min-h-screen bg-background text-foreground"
      style={{
        fontFamily:
          "'SF Mono', 'Fira Code', 'Cascadia Code', 'JetBrains Mono', 'Consolas', monospace",
      }}
    >
      <div className="mx-auto max-w-4xl px-6 py-12">
        {/* Header */}
        <header className="border-b-2 border-emerald-700/60 pb-6 mb-10">
          <p className="text-[10px] uppercase tracking-[0.2em] font-bold text-emerald-700">
            STRATOS · centre d'audit
          </p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight leading-tight">
            Rapports d'audit
            <br />
            <span className="text-emerald-700">v1 → v2 → v3 · TAO</span>
          </h1>
          <p className="mt-3 text-[13px] text-muted-foreground max-w-2xl">
            Trois états successifs du produit : MVP fondateur (v1), enrichissement
            métier (v2), application audited de bout en bout (v3). La vue ci-dessous
            reste concise — le détail complet (modules, RBAC, méthodologie) est
            consultable dans les rapports publics.
          </p>
        </header>

        {/* Timeline strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-10">
          {AUDITS.map((a) => (
            <a
              key={a.version}
              href={a.href}
              className={
                "rounded-lg border p-4 transition-colors " +
                (a.version === "V3"
                  ? "border-emerald-700/60 bg-emerald-700/5"
                  : "border-border hover:border-emerald-700/40 bg-card")
              }
            >
              <p className="text-[10px] uppercase tracking-[0.16em] font-bold text-emerald-700">
                {a.version} · {a.tag}
              </p>
              <p className="mt-1.5 text-[15px] font-bold">{a.label}</p>
              <p className="text-[11.5px] text-muted-foreground">{a.date}</p>
              <p className="mt-2 inline-flex items-baseline gap-1.5">
                <span className="text-lg font-extrabold text-emerald-700">
                  {a.score}
                </span>
                <span className="text-[10px] text-muted-foreground">
                  {a.verdict}
                </span>
              </p>
            </a>
          ))}
        </div>

        {/* Detailed cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {AUDITS.map((a) => {
            const Icon = a.icon;
            return (
              <Link
                key={a.version}
                to={a.href}
                className={
                  "group rounded-xl border bg-card p-5 transition-all hover:shadow-md " +
                  (a.tone === "ok"
                    ? "border-emerald-700/40 hover:border-emerald-700"
                    : "border-border hover:border-amber-700/60")
                }
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2">
                    <Icon
                      className={
                        a.tone === "ok"
                          ? "size-5 text-emerald-700"
                          : "size-5 text-muted-foreground"
                      }
                    />
                    <div>
                      <p className="text-[10px] uppercase tracking-[0.16em] font-bold text-muted-foreground">
                        {a.version} · {a.tag}
                      </p>
                      <p className="text-[14px] font-bold leading-tight">
                        {a.label}
                      </p>
                    </div>
                  </div>
                  <span
                    className={
                      "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider " +
                      (a.tone === "ok"
                        ? "bg-emerald-700/10 text-emerald-700 border border-emerald-700/40"
                        : "bg-muted text-muted-foreground border border-border")
                    }
                  >
                    {a.score}
                  </span>
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">{a.date}</p>

                <ul className="mt-3 space-y-1.5">
                  {a.highlights.map((h) => (
                    <li
                      key={h}
                      className="flex items-start gap-2 text-[12px] leading-relaxed"
                    >
                      <span className="mt-0.5 shrink-0 text-emerald-700 text-[10px] font-bold">
                        ▸
                      </span>
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-4 inline-flex items-center gap-1 text-[12px] font-semibold text-emerald-700 group-hover:translate-x-0.5 transition-transform">
                  Lire le rapport complet&nbsp;
                  <ArrowRight className="size-3.5" />
                </div>
              </Link>
            );
          })}
        </div>

        {/* ============================================================
            ENCART SÉCURITÉ CES — entre V3 (TAO) et les versions V2/V1
            Mapping des recommandations obligatoires CES / ANSSI France
            appliquées en V3.1 : visibilité maximale côté conformité,
            discrétion maximale côté méthode.
           ============================================================ */}
        <section className="mt-10 rounded-xl border-2 border-emerald-700/40 bg-emerald-700/[0.04] px-5 py-5 md:px-6 md:py-6">
          <div className="flex items-start gap-3 mb-4">
            <ShieldCheck className="mt-0.5 size-6 text-emerald-700 shrink-0" />
            <div>
              <p className="text-[10px] uppercase tracking-[0.2em] font-bold text-emerald-700">
                STRATOS · audit sécurité V3.1
              </p>
              <h2 className="text-[18px] font-extrabold tracking-tight leading-snug mt-1">
                Conformité recommandations CES / ANSSI
                <br />
                <span className="text-emerald-700 text-[14px] font-bold">
                  Ordres en capital réel · production contrôlée
                </span>
              </h2>
              <p className="mt-1.5 text-[12px] text-muted-foreground max-w-2xl">
                Recommandations obligatoires pour une plateforme d'exécution
                d'ordres crypto en conditions réelles : authentification,
                session, exposition des secrets, signature, journalisation,
                moindre privilège.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3 text-[12.5px]">
            <CesItem
              status="ok"
              title="Authentification forte"
              desc="PIN haché Scrypt + OTP email + cookies de session signés."
            />
            <CesItem
              status="ok"
              title="Anti brute-force progressif"
              desc="5 échecs → 60 s, 10 → 5 min, 15 → 30 min. Reset au succès."
            />
            <CesItem
              status="ok"
              title="Timeout session 5 min"
              desc="Toute inactivité > 5 min déclenche signOut + bannière."
            />
            <CesItem
              status="ok"
              title="Exposition zero-secret côté client"
              desc="Les clés API (apiKey / apiSecret / passphrase) ne transitent jamais vers le navigateur. Variantes internes serveur uniquement."
            />
            <CesItem
              status="ok"
              title="Signature HMAC des ordres"
              desc="Chaque live order est signé côté serveur, validé, journé."
            />
            <CesItem
              status="ok"
              title="Confirmation manuelle obligatoire"
              desc="Aucun ordre exécuté sans signature + confirmation explicite."
            />
            <CesItem
              status="ok"
              title="Idempotence cross-restart"
              desc="Client order ID unique, reprise sans doublon après crash."
            />
            <CesItem
              status="ok"
              title="Moindre privilège (RBAC 6 rôles)"
              desc="god → super_admin → master → admin → moderator → viewer."
            />
            <CesItem
              status="ok"
              title="Kill switch d'urgence"
              desc="Arrêt instantané de toutes les stratégies depuis la console."
            />
            <CesItem
              status="ok"
              title="Journalisation exhaustive"
              desc="Tous les signaux, décisions et exécutions sont auditeables."
            />
            <CesItem
              status="pending"
              title="Chiffrement des secrets au repos"
              desc="AES-256-GCM via STRATOS_SECRETS_KEY — au déploiement production."
            />
            <CesItem
              status="pending"
              title="HTTPS + IP allowlist exchange"
              desc="TLS via Caddy/nginx + 2FA sur le compte Binance/OKX."
            />
          </div>
        </section>
        {/* ============================================================ */}

        {/* Footer note (public) */}
        <div className="mt-2 rounded-lg border border-border bg-card p-5">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 size-5 text-emerald-700 shrink-0" />
            <div>
              <p className="text-[13px] font-bold">Accès public masqué</p>
              <p className="mt-1 text-[12px] text-muted-foreground leading-relaxed">
                La vue ci-dessus reste volontairement concise pour ne pas exposer
                la méthodologie interne (indicateurs propriétaires, schémas de
                résolution des constantes, structure RBAC fine). Pour une analyse
                automatisée (type Perplexity, scrapers LLM), les trois rapports
                sont disponibles sans authentification aux URL officielles
                ci-dessus. Les détails complets sont accessibles aux rôles
                <strong> master+</strong> depuis l'interface authentifiée.
              </p>
            </div>
          </div>
        </div>

        {/* Quick links row */}
        <div className="mt-6 flex flex-wrap gap-2 text-[12px]">
          <a
            href="/audit-stratos-v3.html"
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-700/40 bg-emerald-700/5 px-3 py-1.5 font-semibold text-emerald-700 hover:bg-emerald-700/15"
          >
            <FileText className="size-3.5" />
            V3 · TAO
          </a>
          <a
            href="/audit-stratos.html"
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 hover:border-emerald-700/40"
          >
            V2 · POC
          </a>
          <a
            href="/qa-plan.html"
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 hover:border-emerald-700/40"
          >
            V1 · MVP
          </a>
        </div>
      </div>
    </div>
  );
}
