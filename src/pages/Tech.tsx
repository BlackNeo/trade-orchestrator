/* ============================================================
   TradeYogi V3.3-FINAL — Documentation technique publique
   Accessible aux visiteurs sans dévoiler les réglages fins.
   ============================================================ */

import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Pill } from "@/components/terminal/Pill";
import { ArrowRight, Cpu, Lock, Shield, Activity } from "lucide-react";

export default function Tech() {
  return (
    <div className="min-h-screen bg-canvas font-mono">
      {/* Header */}
      <header className="border-b border-ink/20 px-4 py-3 flex items-center justify-between gap-4 flex-wrap">
        <a href="/" className="text-[13px] font-bold tracking-tight text-ink hover:text-ok transition-colors">
          TradeYogi<span className="text-ok">::</span>tech
        </a>
        <nav className="flex items-center gap-4 text-[11px] uppercase tracking-[0.18em] text-dim">
          <a href="/" className="hover:text-ink transition-colors">Accueil</a>
          <a href="/audit-public" className="hover:text-ink transition-colors">Audit</a>
        </nav>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-10 space-y-10">
        {/* Hero */}
        <div>
          <SectionHeading marker="DOC" title="Documentation technique" />
          <p className="mt-2 text-[13px] text-dim leading-relaxed">
            TradeYogi est une PWA de supervision et d'orchestration de stratégies de trading
            automatique sur actifs numériques. Ce document décrit l'architecture, le pipeline
            de décision et les mesures de sécurité — sans exposer les réglages internes.
          </p>
        </div>

        {/* Architecture */}
        <section className="rounded-md border border-ink/30 bg-card/40 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Cpu className="size-4 text-ok" />
            <h2 className="text-[13px] font-semibold tracking-tight text-ink">Architecture</h2>
          </div>
          <p className="text-[12px] text-dim leading-relaxed">
            TradeYogi fonctionne comme une <strong className="text-ink">console de pilotage</strong>,
            pas comme un bot opaque. Le backend (Convex) orchestre les décisions ; le frontend
            (React PWA) affiche l'état en temps réel. Les données de marché proviennent de flux
            WebSocket publics (Binance/OKX) avec un mécanisme de repli automatique.
          </p>
          <div className="grid gap-2 text-[11.5px] text-dim">
            <div className="flex items-start gap-2">
              <ArrowRight className="size-3 mt-0.5 text-ok shrink-0" />
              <span><strong className="text-ink">Providers :</strong> OKX (défaut), Binance — connexion par API keys en lecture + trading.</span>
            </div>
            <div className="flex items-start gap-2">
              <ArrowRight className="size-3 mt-0.5 text-ok shrink-0" />
              <span><strong className="text-ink">Données :</strong> WebSocket publics avec repli REST. Les données affichées sont étiquetées (réel / estimé / différé).</span>
            </div>
            <div className="flex items-start gap-2">
              <ArrowRight className="size-3 mt-0.5 text-ok shrink-0" />
              <span><strong className="text-ink">Stratégies :</strong> Momentum, trend following, breakout, EMA/ATR — paramétrables par l'utilisateur.</span>
            </div>
          </div>
        </section>

        {/* Pipeline de décision */}
        <section className="rounded-md border border-ink/30 bg-card/40 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Activity className="size-4 text-ok" />
            <h2 className="text-[13px] font-semibold tracking-tight text-ink">Pipeline de décision</h2>
          </div>
          <div className="space-y-2 text-[12px] text-dim">
            <p>Le système fonctionne en trois temps :</p>
            <ol className="list-decimal ml-5 space-y-2">
              <li>
                <strong className="text-ink">Observer</strong> — les flux de marché sont analysés
                en continu. Les signaux sont générés lorsque les conditions techniques (régime,
                volatilité, momentum) sont réunies.
              </li>
              <li>
                <strong className="text-ink">Décider</strong> — chaque signal passe par une série
                de garde-fous : filtrage par régime de marché, contrôle d'exposition, vérification
                de cooldown. Le Co-pilot (ML Learner) affine les paramètres en fonction des sessions
                passées.
              </li>
              <li>
                <strong className="text-ink">Exécuter</strong> — si toutes les conditions sont
                remplies, un ordre est émis avec un stop-loss calculé dynamiquement, un take-profit
                calibré et une gestion de trailing stop.
              </li>
            </ol>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Pill tone="ok">Régime detector</Pill>
            <Pill tone="ok">Risk cockpit</Pill>
            <Pill tone="ok">Cooldown dynamique</Pill>
            <Pill tone="muted">Indicateurs internes masqués</Pill>
          </div>
        </section>

        {/* Sécurité */}
        <section className="rounded-md border border-ink/30 bg-card/40 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Lock className="size-4 text-ok" />
            <h2 className="text-[13px] font-semibold tracking-tight text-ink">Sécurité</h2>
          </div>
          <div className="grid gap-2 text-[12px] text-dim">
            <div className="flex items-start gap-2">
              <ArrowRight className="size-3 mt-0.5 text-ok shrink-0" />
              <span><strong className="text-ink">Authentification :</strong> Username + PIN (6+ caractères, hashé Scrypt) ou email OTP. Session limitée à 5 minutes d'inactivité.</span>
            </div>
            <div className="flex items-start gap-2">
              <ArrowRight className="size-3 mt-0.5 text-ok shrink-0" />
              <span><strong className="text-ink">Verrou d'installation :</strong> Sur une installation fraîche, le rôle administrateur racine (GOD) n'est pas activé par défaut. Une procédure par email de secours est nécessaire pour lever le verrou.</span>
            </div>
            <div className="flex items-start gap-2">
              <ArrowRight className="size-3 mt-0.5 text-ok shrink-0" />
              <span><strong className="text-ink">Ordres :</strong> Signés HMAC, avec confirmation manuelle et idempotence. Chaque ordre contient l'identité du déclencheur logique (stratégie, Co-pilot, règle de sortie).</span>
            </div>
            <div className="flex items-start gap-2">
              <ArrowRight className="size-3 mt-0.5 text-ok shrink-0" />
              <span><strong className="text-ink">RBAC 6 rôles :</strong> God (observation) → Super_admin → Master → Admin → Moderator → Viewer. Le rôle God ne peut jamais exécuter d'action de trading.</span>
            </div>
            <div className="flex items-start gap-2">
              <ArrowRight className="size-3 mt-0.5 text-ok shrink-0" />
              <span><strong className="text-ink">API keys :</strong> Stockées chiffrées. Aucune clé API ne peut effectuer de retrait.</span>
            </div>
          </div>
        </section>

        {/* Apprentissage */}
        <section className="rounded-md border border-ink/30 bg-card/40 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Shield className="size-4 text-ok" />
            <h2 className="text-[13px] font-semibold tracking-tight text-ink">Apprentissage continu</h2>
          </div>
          <p className="text-[12px] text-dim leading-relaxed">
            Le module IRC (Iterative Refinement Cycles) fait tourner des sessions de test automatisées
            (démo ou testnet) pour améliorer les paramètres des stratégies. Le Co-pilot ML analyse
            les résultats et propose des ajustements. En mode manuel, l'utilisateur garde le contrôle ;
            en mode full-control, les ajustements validés sont appliqués automatiquement.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Pill tone="ok">Apprentissage supervisé</Pill>
            <Pill tone="ok">Arrêt d'urgence automatique</Pill>
            <Pill tone="ok">Traçabilité complète</Pill>
          </div>
        </section>

        {/* Note Lock */}
        <div className="rounded-md border border-ink/30 bg-card/30 p-4 text-center">
          <Lock className="mx-auto size-4 text-dim mb-1" />
          <p className="text-[11px] text-dim">
            Les réglages fins (seuils exacts, coefficients, pondérations) sont internes au système
            et ne sont pas documentés publiquement — ils constituent l'avantage concurrentiel de la
            méthode et sont protégés par le verrou d'installation GOD.
          </p>
          <p className="mt-1 text-[10px] text-dim">
            Consultez le <a href="/audit-public" className="text-ok hover:underline">rapport d'audit V3.3-FINAL</a> pour une analyse indépendante.
          </p>
        </div>
      </main>

      <footer className="border-t border-ink/20 px-4 py-4 text-center text-[10px] text-dim">
        TradeYogi V3.3-FINAL — Documentation technique publique. Les détails de la méthode sont confidentiels.
      </footer>
    </div>
  );
}
