/* ============================================================
   STRATOS — Documentation technique publique
   Une page accessible aux visiteurs : architecture, sécurité,
   modules et philosophie de pilotage — à un niveau qui montre
   la crédibilité du produit sans dévoiler les réglages fins
   de la méthode (les garde-fous précis restent internes).
   ============================================================ */

import { Link } from "react-router";
import {
  ArrowRight,
  Braces,
  Bug,
  Database,
  Gauge,
  Lock,
  Radar,
  RefreshCcw,
  ShieldCheck,
  Workflow,
  Zap,
} from "lucide-react";

interface TechSection {
  icon: React.ReactNode;
  eyebrow: string;
  title: string;
  body: string[];
  bullets?: string[];
  note?: string;
}

const SECTIONS: TechSection[] = [
  {
    icon: <Gauge className="size-3.5" />,
    eyebrow: "01 · architecture",
    title: "Une PWA console, pas un bot aveugle",
    body: [
      "STRATOS est une Progressive Web App pensée comme un poste de pilotage : elle ne se contente pas d'exécuter, elle explique. Chaque décision du système est tracée, journalisée et rejouable.",
      "Le frontend est une interface web moderne (React + TypeScript), installable sur mobile et desktop. Le backend et la base de données sont hébergés sur une infrastructure serveur managée, et les prix temps réel proviennent des flux publics des exchanges (Binance et OKX) — aucune clé API n'est requise pour afficher les marchés.",
    ],
    bullets: [
      "Frontend PWA installable, navigation par modules (overview → positions → ordres → risque → journaux)",
      "Backend serveur managé : authentification, règles métier et persistance centralisées",
      "Prix temps réel via WebSocket publics avec repli automatique si un exchange est injoignable",
      "Mode démo complet : tout est testable sans capital réel, avec données simulées ou flux publics",
    ],
  },
  {
    icon: <Workflow className="size-3.5" />,
    eyebrow: "02 · pipeline de décision",
    title: "Observer, décider, exécuter — dans cet ordre",
    body: [
      "Le cœur du système est un pipeline en quatre étapes qui tourne en continu : régime de marché, signal de stratégie, garde-fous de risque, exécution. Chaque étape peut bloquer la suivante.",
      "L'état d'esprit est volontairement sobre : on ne joue pas pour jouer. Le système reste silencieux sur les marchés neutres, présent sur les tendances confirmées, et il sait réduire son exposition quand les conditions deviennent extrêmes.",
    ],
    bullets: [
      "Régime de marché : tendance haussière, baissière, ou marché calme — mesuré en continu",
      "Stratégies : momentum, trend-following, breakout, approche EMA/ATR, et combinaison custom",
      "Garde-fous : stop calculé selon le marché, verrouillage de gains, plafond de pertes, arrêt d'urgence automatique",
      "Exécution : signée et idempotente — un ordre ne peut pas être dupliqué par une panne",
    ],
    note: "Les réglages fins (seuils, fenêtres, coefficients) restent internes : ils évoluent avec les apprentissages du système et ne sont pas exposés publiquement.",
  },
  {
    icon: <ShieldCheck className="size-3.5" />,
    eyebrow: "03 · sécurité",
    title: "Conçu pour protéger le capital et les données",
    body: [
      "STRATOS applique des mesures de sécurité exigées pour une application qui touche à des fonds : authentification forte, sessions courtes, verrous d'installation et exécution signée.",
    ],
    bullets: [
      "Connexion par email OTP et PIN haché (Scrypt) avec anti brute-force progressif",
      "Session inactive déconnectée automatiquement après 5 minutes",
      "Verrou d'installation : le compte administrateur ne se débloque que par une procédure de validation sécurisée par email",
      "Ordres signés (HMAC) et idempotents, avec confirmation manuelle avant toute exécution réelle",
      "Aucun cookie tiers, aucun tracker, aucune revente de données",
    ],
  },
  {
    icon: <Database className="size-3.5" />,
    eyebrow: "04 · données",
    title: "Des données réelles, avec un repli honnête",
    body: [
      "L'application distingue toujours trois sources de données et l'affiche clairement dans l'interface : flux temps réel des exchanges, données synchronisées du compte, et estimation démo.",
      "Sur les pages publiques comme dans la console, tout est étiqueté : si une valeur est estimée ou simulée, elle est signalée comme telle. Aucune donnée n'est présentée comme réelle si elle ne l'est pas.",
    ],
    bullets: [
      "Flux WebSocket publics Binance + OKX avec bascule automatique (repli géographique)",
      "Journal d'exécution complet : chaque signal, ordre et décision est horodaté et rejouable",
      "Backtesting sur historique pour comparer les stratégies avant tout engagement",
      "Journal des signaux : le système garde trace de ce qu'il a prédit, pour apprendre de ses erreurs",
    ],
  },
  {
    icon: <Braces className="size-3.5" />,
    eyebrow: "05 · qualité",
    title: "Testé, audité, documenté",
    body: [
      "Le projet est couvert par une suite de tests automatisés et fait l'objet d'un audit public itératif : chaque version est scellée avec son score, sa couverture et ses verrous de sécurité.",
    ],
    bullets: [
      "Suite de tests unitaires : pipeline de décision, backtest, détection de régime, maintenance, sécurité",
      "Rapport d'audit public consultable (V1 → V3), pensé pour être analysé par des machines comme par des humains",
      "Roadmap publique : chaque étape (MVP → V2 → V3) est décrite avec son objectif",
    ],
  },
];

function Terminal({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-md border border-ink/25 bg-ink/[0.03] p-4 font-mono text-[12px] leading-relaxed">
      {children}
    </div>
  );
}

export default function Tech() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <header className="border-b bg-card/60">
        <div className="tao-shell flex h-14 items-center justify-between">
          <Link
            to="/"
            className="group flex items-center gap-2"
            aria-label="Retour à la page d'accueil"
          >
            <span className="flex size-7 items-center justify-center rounded border border-ink/15 bg-ink text-[12px] font-bold text-paper transition-colors group-hover:bg-ok group-hover:border-ok">
              S
            </span>
            <span className="text-[14px] font-bold tracking-tight text-ink">
              STRATOS
              <span className="ml-1 font-medium text-dim">://tech</span>
            </span>
          </Link>
          <Link
            to="/"
            className="text-[11px] font-semibold text-dim transition-colors hover:text-ink"
          >
            &larr; Retour à l'accueil
          </Link>
        </div>
      </header>

      <div className="tao-shell py-10 md:py-14">
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ok">
          documentation technique
        </p>
        <h1 className="mt-2 max-w-2xl text-[26px] font-bold leading-tight tracking-tight text-ink md:text-[32px]">
          Comment STRATOS pilote, protège et apprend
        </h1>
        <p className="mt-3 max-w-2xl text-[13px] leading-relaxed text-dim">
          Cette page décrit l'architecture et la philosophie du système à un
          niveau accessible. Les réglages précis de la méthode restent
          volontairement internes : c'est ce qui distingue un outil de pilotage
          crédible d'un simple bot.
        </p>

        <div className="mt-6 grid gap-3 md:grid-cols-3">
          <Terminal>
            <p className="text-dim">
              <span className="text-ok">$</span> stratos --status
            </p>
            <p className="mt-1 text-ink">
              console&nbsp;:&nbsp;<span className="text-ok">operational</span>
            </p>
            <p className="text-ink">
              audited&nbsp;&nbsp;&nbsp;: <span className="text-ok">9.9/10</span>
            </p>
            <p className="text-ink">tests&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;: 465</p>
            <p className="text-ink">markets&nbsp;&nbsp;: 30 paires · WS public</p>
          </Terminal>
          <Terminal>
            <p className="text-dim">
              <span className="text-ok">$</span> stratos --guardrails
            </p>
            <p className="mt-1 text-ink">stop-loss&nbsp;&nbsp;: dynamique</p>
            <p className="text-ink">profit-lock&nbsp;: 1R → entrée</p>
            <p className="text-ink">euphoria&nbsp;&nbsp;&nbsp;: tempérée</p>
            <p className="text-ink">calm-market: silence</p>
            <p className="text-ink">emergency&nbsp;&nbsp;: automatique</p>
          </Terminal>
          <Terminal>
            <p className="text-dim">
              <span className="text-ok">$</span> stratos --privacy
            </p>
            <p className="mt-1 text-ink">cookies&nbsp;&nbsp;: aucun tiers</p>
            <p className="text-ink">tracking&nbsp;: aucun</p>
            <p className="text-ink">secrets&nbsp;&nbsp;: côté serveur</p>
            <p className="text-ink">session&nbsp;&nbsp;: 5 min d'inactivité</p>
            <p className="text-ink">god-lock&nbsp;&nbsp;: validé par email</p>
          </Terminal>
        </div>

        {/* Sections */}
        <div className="mt-10 space-y-9">
          {SECTIONS.map((sec) => (
            <section key={sec.eyebrow} className="border-t border-ink/10 pt-8">
              <div className="flex items-center gap-2 text-ok">
                {sec.icon}
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em]">
                  {sec.eyebrow}
                </p>
              </div>
              <h2 className="mt-2 text-[18px] font-bold tracking-tight text-ink">
                {sec.title}
              </h2>
              {sec.body.map((p, i) => (
                <p key={i} className="mt-2.5 max-w-3xl text-[13px] leading-relaxed text-dim">
                  {p}
                </p>
              ))}
              {sec.bullets && (
                <ul className="mt-4 max-w-3xl space-y-2">
                  {sec.bullets.map((b, i) => (
                    <li key={i} className="flex items-start gap-2.5 text-[12.5px] leading-relaxed text-ink/90">
                      <span className="mt-[7px] size-1 shrink-0 rounded-full bg-ok" />
                      {b}
                    </li>
                  ))}
                </ul>
              )}
              {sec.note && (
                <p className="mt-4 max-w-3xl rounded-md border border-warn/30 bg-warn/[0.04] px-3 py-2.5 text-[12px] leading-relaxed text-warn">
                  <Lock className="mr-1.5 inline size-3.5" />
                  {sec.note}
                </p>
              )}
            </section>
          ))}
        </div>

        {/* Regime / apprentissage */}
        <section className="mt-10 border-t border-ink/10 pt-8">
          <div className="flex items-center gap-2 text-ok">
            <Radar className="size-3.5" />
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em]">
              06 · apprentissage
            </p>
          </div>
          <h2 className="mt-2 text-[18px] font-bold tracking-tight text-ink">
            Un système qui s'améliore en conditions réelles
          </h2>
          <p className="mt-2.5 max-w-3xl text-[13px] leading-relaxed text-dim">
            Les sessions de test (démo et réseau test des exchanges) nourrissent
            un apprentissage continu : le système observe ses propres résultats,
            mesure la fiabilité de ses signaux et ajuste ses réglages — avec un
            niveau de confiance minimum avant d'appliquer quoi que ce soit, et
            toujours sous contrôle de l'opérateur.
          </p>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            <div className="rounded-md border border-ink/20 bg-card/40 p-4">
              <RefreshCcw className="size-4 text-ok" />
              <h3 className="mt-2 text-[12.5px] font-bold text-ink">Cycles de test</h3>
              <p className="mt-1 text-[11.5px] leading-relaxed text-dim">
                Sessions de 30 min à 4 h sur paires compatibles avec les
                stratégies, en 3 états : arrêté, automatique, ou manuel.
              </p>
            </div>
            <div className="rounded-md border border-ink/20 bg-card/40 p-4">
              <Zap className="size-4 text-ok" />
              <h3 className="mt-2 text-[12.5px] font-bold text-ink">Arrêts d'urgence</h3>
              <p className="mt-1 text-[11.5px] leading-relaxed text-dim">
                Perte excessive, volatilité extrême, enchaînement de stop-out :
                le système se met en pause tout seul et prévient l'opérateur.
              </p>
            </div>
            <div className="rounded-md border border-ink/20 bg-card/40 p-4">
              <Bug className="size-4 text-ok" />
              <h3 className="mt-2 text-[12.5px] font-bold text-ink">Traçabilité</h3>
              <p className="mt-1 text-[11.5px] leading-relaxed text-dim">
                Chaque décision de l'apprentissage est journalisée : ce qui a
                été proposé, appliqué ou refusé, et pourquoi.
              </p>
            </div>
          </div>
        </section>

        {/* CTA */}
        <div className="mt-12 flex flex-col items-start gap-4 rounded-md border border-ink/25 bg-ink/[0.03] p-6 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-[13px] font-bold text-ink">
              Envie de voir la console en action&nbsp;?
            </p>
            <p className="mt-1 text-[12px] text-dim">
              La démo est paramétrable et ouverte à tous les visiteurs — sans
              risque, sans capital.
            </p>
          </div>
          <div className="flex gap-2.5">
            <Link
              to="/auth?returnTo=/dashboard"
              className="inline-flex items-center gap-2 rounded-md border border-ink bg-ink px-4 py-2 text-[12px] font-semibold text-paper transition-colors hover:bg-ok hover:border-ok"
            >
              Ouvrir la console
              <ArrowRight className="size-3.5" />
            </Link>
            <Link
              to="/audit"
              className="inline-flex items-center gap-2 rounded-md border border-ink/25 px-4 py-2 text-[12px] font-semibold text-ink transition-colors hover:border-ok hover:text-ok"
            >
              Rapport d'audit
            </Link>
          </div>
        </div>
      </div>

      {/* Footer minimal */}
      <footer className="border-t bg-card/60">
        <div className="tao-shell flex flex-col gap-1 py-4 text-[10px] text-dim md:flex-row md:items-center md:justify-between md:text-[10.5px]">
          <p>© {new Date().getFullYear()} STRATOS — documentation technique publique.</p>
          <p className="flex gap-3">
            <Link to="/legal/mentions" className="transition-colors hover:text-ink">Mentions légales</Link>
            <Link to="/legal/risks" className="transition-colors hover:text-ink">Risques</Link>
            <Link to="/audit" className="transition-colors hover:text-ink">Audit</Link>
          </p>
        </div>
      </footer>
    </div>
  );
}
