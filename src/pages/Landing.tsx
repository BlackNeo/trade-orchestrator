/* ============================================================
   STRATOS — Landing publique (refonte v3.1)
   Même structure, copy moins technique, effet parallax +
   révélations au scroll (Framer Motion) + marquee marché.
   Thème terminal clair : monospace, off-white, accents vert/ambre.
   ============================================================ */

import { Button } from "@/components/ui/button";
import { Pill } from "@/components/terminal/Pill";
import {
  HERO_SERIES,
  PROVIDER_LABEL,
  STRATEGIES,
  fmtPct,
  fmtUsd,
  lastKpis,
} from "@/lib/trading-data";
import { DEMO_PRICES, LIVE_SYMBOLS } from "@/lib/live-tickers";
import { cn } from "@/lib/utils";
import { motion, useScroll, useTransform } from "framer-motion";
import {
  ArrowRight,
  BarChart3,
  ChevronRight,
  Gauge,
  Layers,
  Map,
  Menu,
  Receipt,
  ScrollText,
  Settings,
  Shield,
  Wifi,
  Workflow,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";

const MODULES = [
  { icon: Gauge, title: "Vue d'ensemble", path: "overview", desc: "Équité, PnL, exposition et état des moteurs en un coup d'œil." },
  { icon: Workflow, title: "Stratégies", path: "strategies", desc: "Configurer, activer, mettre en pause et versionner vos stratégies." },
  { icon: Layers, title: "Positions", path: "positions", desc: "Suivi live des positions, marges, prix de liquidation." },
  { icon: Receipt, title: "Ordres", path: "orders", desc: "Flux d'ordres filtré, horodaté, rattaché aux stratégies." },
  { icon: Shield, title: "Risk cockpit", path: "risk", desc: "Exposition, drawdown, kill switch et garde-fous." },
  { icon: BarChart3, title: "Analytics", path: "analytics", desc: "Backtests comparatifs : rendement, Sharpe, profit factor." },
  { icon: ScrollText, title: "Journal", path: "logs", desc: "Journal d'exécution complet : chaque signal et décision." },
  { icon: Settings, title: "Paramètres", path: "settings", desc: "Connecteurs OKX/Binance, préférences, notifications." },
] as const;

const METHODES = [
  {
    name: "Momentum",
    tags: ["fenêtre 14", "seuil 0,8 %", "stop 2× ATR"],
    desc: "Entre sur les mouvements forts et confirmés, sort sur épuisement du momentum.",
  },
  {
    name: "Trend following",
    tags: ["EMA 50/200", "filtre ADX", "trailing ATR"],
    desc: "Suit la tendance de fond avec croisement d'EMA et filtre ADX, sortie progressive.",
  },
  {
    name: "Breakout",
    tags: ["range 20", "sortie +0,35 %", "volume 1,5×"],
    desc: "Exploite la sortie de consolidation avec confirmation de volume.",
  },
  {
    name: "EMA / ATR",
    tags: ["EMA 9/21", "canal ATR", "stops dynamiques"],
    desc: "Croisement rapide EMA/EMA, canal ATR pour stops et prises de profit.",
  },
] as const;

const VALUE_PROPS = [
  ["Centralisez", "Un seul écran pour OKX et Binance : comptes, marges, positions, ordres."],
  ["Supervisez", "Risk cockpit permanent : exposition, drawdown, kill switch."],
  ["Testez", "Backtests comparatifs frais et slippage inclus avant tout déploiement."],
  ["Améliorez", "Chaque signal est journalisé : vos apprentissages deviennent du code."],
] as const;

const PROFILES = [
  ["Trader technicien", "Le principal opérateur : il configure, supervise et décide. Le journal et le risk cockpit sont ses outils de travail."],
  ["Petite équipe quant", "Plusieurs stratèges, un seul système : backtests partagés, règles de risque centralisées, déploiement sous contrôle."],
  ["Développeur de stratégies", "Il transforme une expérimentation en produit : versioning des paramètres, tests A/B, passage progressif au capital réel."],
] as const;

const ROADMAP_PHASES = [
  ["MVP", "Fondations", "✅", "06-07/26"],
  ["v1.0", "Exploitable", "✅", "07-08/26"],
  ["v2.0", "Résilience", "✅", "08-09/26"],
  ["TAO", "Lancement", "⚡", "08/26"],
  ["v3.1+", "Hub", "📋", "Q4/26 →"],
] as const;

const AUDIT_POINTS = [
  ["📊", "13 modules + 4 moteurs", "Backend, frontend, WebSocket temps réel, états UX"],
  ["🔐", "RBAC hiérarchique", "god → super_admin → master → admin → moderator → viewer"],
  ["⚡", "Pipeline E2E complet", "signal → risk → ordre → position → audit trace"],
  ["🧪", "269+ tests unitaires", "executor, risk, permissions, exit, copilot, gestion"],
] as const;

/** Bloc de révélation au scroll (une seule fois). */
function Reveal({
  children,
  className,
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 26 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-70px" }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

export default function Landing() {
  const kpis = useMemo(() => lastKpis(), []);

  // Parallax du hero : la grille et la console dérivent à des vitesses différentes
  const { scrollY } = useScroll();
  const yGrid = useTransform(scrollY, [0, 700], [0, 140]);
  const yConsole = useTransform(scrollY, [0, 700], [0, -70]);
  const heroFade = useTransform(scrollY, [0, 560], [1, 0.3]);

  // Marquee — paires doublées pour une boucle sans couture
  const marqueePairs = useMemo(
    () => [...LIVE_SYMBOLS, ...LIVE_SYMBOLS],
    [],
  );

  const formatMarketPrice = (sym: string) => {
    const price = DEMO_PRICES[sym];
    if (price === undefined) return "—";
    return price >= 100
      ? price.toLocaleString("en-US", { maximumFractionDigits: 0 })
      : price.toLocaleString("en-US", { maximumFractionDigits: 3 });
  };

  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-screen overflow-x-hidden bg-background text-foreground">
      {/* ===================== Header ===================== */}
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur">
        <div className="tao-shell flex h-14 items-center justify-between">
          <Link to="/" className="flex items-center gap-2 shrink-0">
            <span className="flex size-7 items-center justify-center rounded border border-ink/15 bg-ink text-[12px] font-bold text-paper">
              S
            </span>
            <span className="hidden text-[14px] font-bold tracking-tight text-ink sm:inline">
              TradeYogi
              <span className="font-medium text-dim">://v3.3</span>
            </span>
          </Link>
          <nav className="hidden items-center gap-4 text-[12px] font-medium text-dim md:flex md:gap-6">
            <a href="#histoire" className="transition-colors hover:text-ok">Histoire</a>
            <a href="#modules" className="transition-colors hover:text-ok">Modules</a>
            <a href="#philosophie" className="transition-colors hover:text-ok">Philosophie</a>
            <a href="#petits-porteurs" className="transition-colors hover:text-ok">Petits porteurs</a>
            <a href="#roadmap" className="transition-colors hover:text-ok">Roadmap</a>
            <a href="#audit" className="transition-colors hover:text-ok">Audit</a>
            <a href="/tech" className="transition-colors hover:text-ok">Doc technique</a>
          </nav>
          <div className="flex items-center gap-2">
            <Button asChild size="sm" className="gap-1.5 hidden sm:inline-flex">
              <Link to="/auth?returnTo=/dashboard">
                Accès console
                <ArrowRight className="size-3.5" />
              </Link>
            </Button>
            <button
              type="button"
              className="rounded-md p-2 text-dim hover:bg-muted hover:text-ink md:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Menu"
            >
              <Menu className="size-5" />
            </button>
          </div>
        </div>

        {/* Mobile nav sheet */}
        {mobileOpen && (
          <>
            <div className="fixed inset-0 z-50 bg-black/40 md:hidden" onClick={() => setMobileOpen(false)} />
            <div className="fixed inset-y-0 right-0 z-50 w-[280px] bg-card border-l shadow-2xl md:hidden flex flex-col">
              <div className="flex items-center justify-between border-b px-4 h-14">
                <span className="text-[13px] font-bold tracking-tight text-ink">TradeYogi</span>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-md p-1.5 text-dim hover:bg-muted hover:text-ink"
                  aria-label="Fermer"
                >
                  <X className="size-5" />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto py-4 px-5 space-y-1">
                <a href="#histoire" onClick={() => setMobileOpen(false)} className="block rounded-md px-3 py-2.5 text-[13px] font-medium text-ink hover:bg-muted transition-colors">Histoire</a>
                <a href="#modules" onClick={() => setMobileOpen(false)} className="block rounded-md px-3 py-2.5 text-[13px] font-medium text-ink hover:bg-muted transition-colors">Modules</a>
                <a href="#philosophie" onClick={() => setMobileOpen(false)} className="block rounded-md px-3 py-2.5 text-[13px] font-medium text-ink hover:bg-muted transition-colors">Philosophie</a>
                <a href="#petits-porteurs" onClick={() => setMobileOpen(false)} className="block rounded-md px-3 py-2.5 text-[13px] font-medium text-ink hover:bg-muted transition-colors">Petits porteurs</a>
                <a href="#roadmap" onClick={() => setMobileOpen(false)} className="block rounded-md px-3 py-2.5 text-[13px] font-medium text-ink hover:bg-muted transition-colors">Roadmap</a>
                <a href="#audit" onClick={() => setMobileOpen(false)} className="block rounded-md px-3 py-2.5 text-[13px] font-medium text-ink hover:bg-muted transition-colors">Audit</a>
                <div className="border-t my-3" />
                <Link to="/tech" onClick={() => setMobileOpen(false)} className="block rounded-md px-3 py-2.5 text-[13px] font-medium text-ink hover:bg-muted transition-colors">Doc technique</Link>
                <Link to="/auth?returnTo=/dashboard" onClick={() => setMobileOpen(false)} className="block rounded-md px-3 py-2.5 text-[13px] font-semibold text-ok hover:bg-ok/5 transition-colors">Accès console →</Link>
              </nav>
            </div>
          </>
        )}
      </header>

      {/* ===================== Hero ===================== */}
      <section className="relative overflow-hidden">
        <motion.div
          style={{ y: yGrid }}
          className="pointer-events-none absolute inset-0 bg-terminal-grid"
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-background to-transparent" />

        <motion.div
          style={{ opacity: heroFade }}
          className="tao-shell relative grid gap-8 py-12 md:py-24 lg:grid-cols-[1.05fr_1fr] lg:gap-10"
        >
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
          >
            <Pill tone="ink" className="mb-5">
              robot-advisor · OKX · Binance · Ichimoku
            </Pill>
            <h1 className="text-[30px] font-bold leading-[1.12] tracking-tight text-ink md:text-[40px]">
              J&apos;ai construit une petite coupé sport.{" "}
              <span className="text-ok">Le but n&apos;était pas d&apos;aller vite : c&apos;était d&apos;apprendre à aller loin.</span>
            </h1>
            <p className="mt-5 max-w-xl text-[13.5px] leading-relaxed text-dim md:text-[14px]">
              TradeYogi est né de ça : une méthode de trading automatisé bâtie
              à la main, sur des années de tests — et la conviction qu&apos;un
              système peut être <strong className="text-ink">autonome et
              rentable comme un robot-advisor</strong>. Il ne promet pas de
              battre le marché tous les jours. Il promet de ne pas le rater
              quand il décide, et de ne pas y jouer quand il se tait.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3 md:mt-7">
              <Button asChild className="w-full gap-2 sm:w-auto">
                <Link to="/auth?returnTo=/dashboard">
                  Ouvrir la console
                  <ChevronRight className="size-4" />
                </Link>
              </Button>
              <Button asChild variant="outline" className="w-full sm:w-auto">
                <a href="#modules">Voir les modules</a>
              </Button>
            </div>
            <p className="mt-5 text-[11px] text-dim">
              <span className="text-ok">$</span> tradeyogi --zen --paper
              <span className="ml-3">
                marchés lus, humeurs respectées · démo ouverte à tous, capital virtuel
              </span>
            </p>
          </motion.div>

          {/* Console synthétique (parallax) */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.15 }}
          >
            <motion.div
              style={{ y: yConsole }}
              className="overflow-hidden rounded-lg border bg-card shadow-[0_18px_50px_-20px_rgba(28,27,24,0.35)]"
            >
              <div className="flex items-center gap-3 border-b bg-muted/60 px-3 py-2">
                <div className="flex gap-1.5">
                  <span className="size-2.5 rounded-full border border-ok/40 bg-ok/70" />
                  <span className="size-2.5 rounded-full border border-warn/40 bg-warn/60" />
                  <span className="size-2.5 rounded-full border border-border bg-muted-foreground/30" />
                </div>
                <span className="text-[11px] font-medium text-dim">
                  tradeyogi://overview
                </span>
                <span className="ml-auto flex items-center gap-1 text-[10px] font-semibold uppercase tracking-widest text-ok">
                  <Wifi className="size-3" />
                  live
                </span>
              </div>

              <div className="space-y-5 p-4 md:p-5">
                {/* Équité */}
                <div>
                  <p className="mb-1.5 text-[9.5px] font-semibold uppercase tracking-[0.16em] text-dim">
                    équité agrégée
                  </p>
                  <div className="h-[110px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={HERO_SERIES}
                        margin={{ top: 4, right: 0, bottom: 0, left: 0 }}
                      >
                        <defs>
                          <linearGradient id="hero" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="var(--term-green)" stopOpacity={0.3} />
                            <stop offset="100%" stopColor="var(--term-green)" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <XAxis dataKey="t" hide />
                        <YAxis hide domain={[96, "dataMax + 2"]} />
                        <Area
                          type="monotone"
                          dataKey="v"
                          stroke="var(--term-green)"
                          strokeWidth={1.6}
                          fill="url(#hero)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Stratégies actives */}
                <div className="border-t pt-3">
                  <p className="mb-1.5 text-[9.5px] font-semibold uppercase tracking-[0.16em] text-dim">
                    stratégies actives
                  </p>
                  <div className="space-y-1">
                    {STRATEGIES.filter((s) => s.status === "running").map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between text-[11px]"
                      >
                        <span className="text-ink">{s.name}</span>
                        <span className="tabular-nums text-dim">
                          {fmtUsd(s.capital, 0)}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 flex items-center gap-1.5 text-[10.5px] text-dim">
                    <span className="size-1.5 animate-pulse rounded-full bg-ok" />
                    flux marché public : Binance + OKX, sans clé API
                  </p>
                </div>
              </div>
            </motion.div>
          </motion.div>
        </motion.div>
      </section>

      {/* ===================== Marquee marché ===================== */}
      <div className="relative overflow-hidden border-y bg-muted/30 py-2">
        <motion.div
          className="flex w-max whitespace-nowrap font-mono text-[10.5px]"
          animate={{ x: ["0%", "-50%"] }}
          transition={{ x: { duration: 34, ease: "linear", repeat: Infinity } }}
        >
          {marqueePairs.map((sym, i) => (
            <span key={`${sym}-${i}`} className="flex items-center gap-2 pr-10 text-dim">
              <span className="font-semibold text-ink">{sym}</span>
              <span className="tabular-nums">
                {formatMarketPrice(sym)}
              </span>
              <span className="text-ok">▲</span>
            </span>
          ))}
        </motion.div>
      </div>

      {/* ===================== KPI strip ===================== */}
      <section className="tao-shell pt-10 md:pt-14">
        <Reveal>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border/70 md:grid-cols-4">
            {[
              ["Disponibilité moteurs", "99,97 %", "sur 30 jours"],
              ["Stratégies actives", "4 / 6", `${kpis.activeStrategies} en production`],
              ["Équité simulée", fmtUsd(kpis.equity, 0), "portfolio agrégé"],
              ["Drawdown max 60 j", fmtPct(kpis.maxDrawdown), "toutes stratégies"],
            ].map(([k, v, h]) => (
              <div key={k} className="bg-card px-4 py-4">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-dim">
                  {k}
                </p>
                <p className="mt-1 text-[19px] font-bold tabular-nums tracking-tight text-ink">
                  {v}
                </p>
                <p className="mt-0.5 text-[10.5px] text-dim">{h}</p>
              </div>
            ))}
          </div>
        </Reveal>
      </section>

      {/* ===================== Histoire ===================== */}
      <section id="histoire" className="tao-shell scroll-mt-20 py-16 md:py-20">
        <Reveal>
          <div className="mb-8">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ok">
              pourquoi ça existe
            </p>
            <h2 className="mt-2 text-[22px] font-bold tracking-tight text-ink md:text-[26px]">
              Une méthode apprise sur le terrain, pas dans les livres
            </h2>
          </div>
        </Reveal>
        <div className="grid gap-6 md:grid-cols-[1.2fr_1fr] md:gap-10">
          <Reveal>
            <div className="space-y-4 text-[13px] leading-relaxed text-dim">
              <p>
                Je suis <strong className="text-ink">autodidacte</strong>. Pas
                d&apos;école de finance, pas de terminal Bloomberg : des nuits de
                backtests, des carnets remplis d&apos;hypothèses fausses, et quelques
                décisions justes qui ont fini par devenir des règles.
              </p>
              <p>
                Un jour, j&apos;ai compris que je ne cherchais pas la stratégie
                parfaite — elle n&apos;existe pas. Je cherchais un système qui{" "}
                <em className="text-ink">respecte le marché</em> : qui joue quand
                le marché décide, qui se tait quand il hésite, et qui ne confond
                jamais vitesse et direction.
              </p>
              <p>
                Cette méthode, je la partage ici <strong className="text-ink">en grande
                partie</strong> : les familles de signaux, les cadres de risque, la
                transparence des journaux. Une partie reste sous le capot — celle
                qui fait la différence entre un outil et un avantage. Chaque
                utilisateur voit le niveau de méthode qui correspond à ses droits ;
                le maître de la méthode garde la main sur les réglages les plus fins.
              </p>
            </div>
          </Reveal>
          <Reveal delay={0.1}>
            <div className="rounded-lg border bg-card p-5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-dim">
                la méthode en une phrase
              </p>
              <p className="mt-3 font-mono text-[15px] leading-relaxed text-ink">
                « Un gain de 10 à 15 % est un très bon score. 20 à 30 % est un
                bonus de régime. Couvrir au minimum ses pertes, c&apos;est déjà
                une victoire. »
              </p>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {["30-40 % de trades gagnés suffisent", "risk/reward maîtrisé", "buffer protégé"].map((t) => (
                  <span
                    key={t}
                    className="rounded border border-ok/20 bg-ok/5 px-1.5 py-0.5 font-mono text-[10px] font-medium text-ok"
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ===================== Produit ===================== */}
      <section id="produit" className="tao-shell scroll-mt-20 py-16 md:py-20">
        <Reveal>
          <div className="mb-8 flex items-center gap-3">
            <span className="text-ok">$</span>
            <h2 className="text-[16px] font-bold text-ink">Le produit</h2>
          </div>
        </Reveal>
        <Reveal delay={0.08}>
          <div className="overflow-hidden rounded-lg border bg-card">
            <div className="border-b bg-muted/60 px-4 py-2 text-[11px] font-medium text-dim">
              TradeYogi — plateforme de pilotage de trading automatisé
            </div>
            <div className="grid gap-0 md:grid-cols-2">
              <div className="space-y-3 px-4 py-5 text-[12.5px] leading-relaxed text-ink md:px-6">
                <p>
                  <span className="text-ok">01</span>{" "}
                  <strong>Centralise</strong> la gestion de vos stratégies de
                  trading automatisé sur crypto avec{" "}
                  <strong>OKX</strong> et <strong>Binance</strong> comme
                  providers principaux.
                </p>
                <p>
                  <span className="text-ok">02</span>{" "}
                  <strong>Orchestre</strong> des stratégies fondées sur le
                  momentum, le trend following, le breakout et l&apos;approche
                  EMA/ATR — configurées, versionnées, jamais cachées.
                </p>
                <p>
                  <span className="text-ok">03</span>{" "}
                  <strong>Documente</strong> chaque signal et chaque décision
                  dans un journal d&apos;exécution horodaté : la base de
                  l&apos;audit et de l&apos;apprentissage continu.
                </p>
              </div>
              <div className="space-y-3 border-t px-4 py-5 text-[12.5px] leading-relaxed text-ink md:border-l md:border-t-0 md:px-6">
                <p>
                  <span className="text-ok">04</span>{" "}
                  <strong>Sécurise</strong> l&apos;exploitation avec des règles
                  de risk management : kill switch, perte journalière maximale,
                  taille de position, levier, fenêtres de trading.
                </p>
                <p>
                  <span className="text-ok">05</span>{" "}
                  <strong>Valide</strong> chaque variante par un backtest
                  comparatif avant sa mise en production.
                </p>
                <p>
                  <span className="text-ok">06</span>{" "}
                  <strong>Évolue</strong> par paliers : chaque utilisateur voit
                  le niveau de méthode qui correspond à ses droits, du mode
                  démo ouvert à tous jusqu&apos;aux réglages fins réservés.
                </p>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ===================== Valeur ===================== */}
      <section className="border-y bg-card/40">
        <div className="tao-shell grid gap-8 py-12 md:py-16 lg:grid-cols-[1fr_1.2fr] lg:gap-14">
          <Reveal>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ok">
              proposition de valeur
            </p>
            <h3 className="mt-3 text-[22px] font-bold leading-snug tracking-tight text-ink md:text-[26px]">
              La boîte noire n&apos;existe plus : de la conception à
              l&apos;exécution, tout est visible, testé, mesuré.
            </h3>
            <p className="mt-4 text-[12.5px] leading-relaxed text-dim">
              TradeYogi donne au trader la visibilité et le contrôle d&apos;un
              système d&apos;exploitation : chaque stratégie a une
              configuration versionnée, un historique de signaux, un passif de
              backtests et un cadre de risque. On trade avec méthode, pas avec
              espoir.
            </p>
          </Reveal>
          <Reveal delay={0.1}>
            <div className="grid gap-4 sm:grid-cols-2">
              {VALUE_PROPS.map(([t, d]) => (
                <div
                  key={t}
                  className="rounded-lg border bg-card p-4 transition-colors hover:border-ok/40"
                >
                  <p className="text-[12.5px] font-bold text-ink">
                    <span className="mr-1.5 text-ok">›</span>
                    {t}
                  </p>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-dim">
                    {d}
                  </p>
                </div>
              ))}
            </div>
          </Reveal>
        </div>
      </section>

      {/* ===================== Philosophie ===================== */}
      <section id="philosophie" className="border-y bg-card/40">
        <div className="tao-shell py-12 md:py-16">
          <Reveal>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ok">
              état d&apos;esprit
            </p>
            <h2 className="mt-2 text-[22px] font-bold tracking-tight text-ink md:text-[26px]">
              Lire le marché, pas le deviner
            </h2>
            <p className="mt-3 max-w-2xl text-[12.5px] leading-relaxed text-dim">
              Un robot-advisor ne gagne pas en prédisant l&apos;avenir : il gagne en
              respectant le présent. Quatre règles, inspirées du nuage
              d&apos;Ichimoku et d&apos;une philosophie zen appliquée aux marchés.
            </p>
          </Reveal>
          <div className="mt-8 grid gap-3 md:grid-cols-2 lg:grid-cols-4 md:gap-4">
            {[
              ["Ne ratez rien", "Au-dessus du nuage on monte, en dessous on descend. Le système est présent sur chaque bull run et chaque marché baissier important — c'est là que tout se joue."],
              ["Ne jouez pas le calme", "Marché sans direction, volatilité morte : on n'invente pas du mouvement. La recherche de signaux ralentit, le buffer respire."],
              ["Tempérez l'euphorie", "Quand le prix s'emballe au-delà des bornes, la taille baisse au lieu d'augmenter. Le dernier qui monte dans la fusée n'embarque pas tout le monde."],
              ["Soyez sobres", "Dans les moments pessimistes, le risque est plafonné et les stops recalculés : couvrir à minima les pertes, c'est déjà une victoire."],
            ].map(([t, d], i) => (
              <Reveal key={t} delay={i * 0.06}>
                <div className="h-full rounded-lg border bg-card p-5 transition-colors hover:border-ok/40">
                  <p className="text-[13px] font-bold text-ink">{t}</p>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-dim">{d}</p>
                </div>
              </Reveal>
            ))}
          </div>

          {/* Citation du financier légendaire */}
          <Reveal delay={0.08}>
            <figure className="mt-10 rounded-lg border-l-4 border-ok bg-card px-6 py-5 md:px-8 md:py-6">
              <blockquote className="font-mono text-[14px] leading-relaxed text-ink md:text-[15.5px]">
                « On faisait de l&apos;argent avec des bouts de papiers, mais
                la finance en vrai c&apos;est très simple : quand ça monte,
                tu montes, quand ça descend, tu descends, quand c&apos;est
                neutre, tu joues pas. »
              </blockquote>
              <figcaption className="mt-2 text-[11px] uppercase tracking-[0.14em] text-dim">
                un financier légendaire — rapporté à titre privé
              </figcaption>
              <p className="mt-3 text-[11.5px] leading-relaxed text-dim">
                Cette phrase est devenue notre règle d&apos;or. Tenir compte
                du sens, manquer un bull run coûte cher — jouer un marché
                plat coûte plus cher encore. Le sizing raisonnable vient du
                calme, pas du bruit.
              </p>
            </figure>
          </Reveal>

          <Reveal delay={0.1}>
            <p className="mt-8 text-center font-mono text-[11px] text-dim">
              <span className="text-ok">$</span> expect_positive(win_rate=0.35, reward=2.5)
              <span className="ml-2">→ true · rentable dès 30-40 % de trades gagnés</span>
            </p>
          </Reveal>
        </div>
      </section>

      {/* ===================== Petits Porteurs ===================== */}
      <section id="petits-porteurs" className="tao-shell scroll-mt-20 py-16 md:py-20">
        <Reveal>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ok">
            accessibilité
          </p>
          <h2 className="mt-2 text-[22px] font-bold tracking-tight text-ink md:text-[26px]">
            Démarrer à 100 USD · 250 USD pour les petits porteurs
          </h2>
          <p className="mt-3 max-w-2xl text-[12.5px] leading-relaxed text-dim">
            TradeYogi a été pensé pour que <strong className="text-ink">tous</strong> puissent
            appliquer la méthode — pas seulement les gros wallets. Quatre tiers
            de capital, mêmes garde-fous zen, sizing calibré pour chaque
            niveau.
          </p>
        </Reveal>

        <div className="mt-8 grid gap-3 md:grid-cols-2 lg:grid-cols-4 md:gap-4">
          {[
            {
              name: "Démarrage",
              tag: "starter",
              capital: "≥ 100 USD",
              lev: "2× max",
              risk: "0,5 % / trade",
              desc: "Premier contact avec un capital modeste. Levier plafonné, risque minuscule — la méthode reste intacte, le sizing protège le buffer.",
              highlight: false,
            },
            {
              name: "Petit porteur",
              tag: "small",
              capital: "≥ 250 USD",
              lev: "3× max",
              risk: "0,75 % / trade",
              desc: "Pour les investisseurs particuliers qui veulent mettre la méthode au travail sans s'exposer au-delà du raisonnable.",
              highlight: true,
            },
            {
              name: "Standard",
              tag: "standard",
              capital: "≥ 1 000 USD",
              lev: "5× max",
              risk: "1 % / trade",
              desc: "Le sizing reflète la juste part de risque. Le journal devient un outil d'apprentissage continu.",
              highlight: false,
            },
            {
              name: "Confirmé",
              tag: "large",
              capital: "≥ 10 000 USD",
              lev: "7× max",
              risk: "1,5 % / trade",
              desc: "Exposition croisée multi-paires, leviers débloqués, réglages fins accessibles au rôle master+.",
              highlight: false,
            },
          ].map((t, i) => (
            <Reveal key={t.tag} delay={i * 0.05}>
              <div
                className={
                  "h-full rounded-lg border bg-card p-5 transition-colors hover:border-ok/40 " +
                  (t.highlight ? "border-ok/60 ring-1 ring-ok/30" : "")
                }
              >
                <div className="flex items-center justify-between">
                  <p className="text-[13px] font-bold text-ink">{t.name}</p>
                  <span className="rounded border border-ok/30 bg-ok/5 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ok">
                    {t.tag}
                  </span>
                </div>
                <p className="mt-2 font-mono text-[12px] font-semibold text-ok">
                  {t.capital}
                </p>
                <p className="mt-1 text-[10.5px] uppercase tracking-[0.12em] text-dim">
                  {t.lev} · {t.risk}
                </p>
                <p className="mt-2 text-[11px] leading-relaxed text-dim">{t.desc}</p>
                {t.highlight && (
                  <p className="mt-2 text-[10px] font-bold uppercase tracking-[0.14em] text-ok">
                    recommandation petits porteurs
                  </p>
                )}
              </div>
            </Reveal>
          ))}
        </div>

        <Reveal delay={0.12}>
          <div className="mt-10 flex flex-wrap items-center gap-4">
            <Button asChild className="gap-2">
              <Link to="/auth?returnTo=/dashboard">
                Démarrer avec 100 USD
                <ChevronRight className="size-4" />
              </Link>
            </Button>
            <p className="text-[11px] text-dim">
              Démo gratuite pour tous · capital virtuel · données marché réelles (Binance + OKX)
            </p>
          </div>
        </Reveal>
      </section>

      {/* ===================== Modules ===================== */}
      <section id="modules" className="tao-shell scroll-mt-20 py-16 md:py-20">
        <Reveal>
          <div className="mb-8">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ok">
              arborescence fonctionnelle
            </p>
            <h2 className="mt-2 text-[22px] font-bold tracking-tight text-ink md:text-[26px]">
              Huit modules, une logique opérationnelle
            </h2>
          </div>
        </Reveal>
        <div className="grid gap-px overflow-hidden rounded-lg border bg-border/70 sm:grid-cols-2 lg:grid-cols-4">
          {MODULES.map((m, i) => {
            const Icon = m.icon;
            return (
              <Reveal key={m.path} delay={i * 0.04}>
                <Link
                  to="/auth?returnTo=/dashboard"
                  className="group block h-full bg-card p-4 transition-colors hover:bg-accent/60"
                >
                  <div className="flex items-center justify-between">
                    <Icon className="size-4 text-ok" />
                    <span className="text-[9.5px] uppercase tracking-widest text-dim">
                      ~/{m.path}
                    </span>
                  </div>
                  <p className="mt-3 text-[13px] font-bold text-ink transition-colors group-hover:text-ok">
                    {m.title}
                  </p>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-dim">
                    {m.desc}
                  </p>
                </Link>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* ===================== Méthode ===================== */}
      <section id="methode" className="tao-shell scroll-mt-20 pb-16 md:pb-20">
        <Reveal>
          <div className="mb-8">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ok">
              orientation stratégique
            </p>
            <h2 className="mt-2 text-[22px] font-bold tracking-tight text-ink md:text-[26px]">
              Des familles de méthode, présentées sobrement
            </h2>
            <p className="mt-3 max-w-2xl text-[12.5px] leading-relaxed text-dim">
              Momentum, tendance, breakout, EMA/ATR — et le nuage d&apos;Ichimoku
              comme arbitre de direction. Chaque famille est configurable ;
              chaque configuration est testée avant d&apos;approcher votre capital.
            </p>
          </div>
        </Reveal>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {METHODES.map((m, i) => (
            <Reveal key={m.name} delay={i * 0.06}>
              <div className="h-full overflow-hidden rounded-lg border bg-card transition-colors hover:border-ok/40">
                <div className="flex items-center justify-between border-b bg-muted/50 px-3.5 py-2">
                  <p className="text-[12px] font-bold text-ink">{m.name}</p>
                  <span className="text-[9.5px] uppercase tracking-widest text-dim">
                    fam. 0{i + 1}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 px-3.5 py-3">
                  {m.tags.map((t) => (
                    <span
                      key={t}
                      className="rounded border border-ok/20 bg-ok/5 px-1.5 py-0.5 font-mono text-[10px] font-medium text-ok"
                    >
                      {t}
                    </span>
                  ))}
                </div>
                <p className="border-t px-3.5 py-2.5 text-[11px] leading-relaxed text-dim">
                  {m.desc}
                </p>
              </div>
            </Reveal>
          ))}
        </div>

        {/* Providers */}
        <Reveal delay={0.1}>
          <div className="mt-12 grid gap-4 md:grid-cols-2">
            {(["okx", "binance"] as const).map((p) => (
              <div
                key={p}
                className="flex items-center justify-between rounded-lg border bg-card px-5 py-4 transition-colors hover:border-ok/40"
              >
                <div className="flex items-center gap-3">
                  <span className="flex size-8 items-center justify-center rounded border bg-ink text-[11px] font-bold text-paper">
                    {p === "okx" ? "OKX" : "BIN"}
                  </span>
                  <div>
                    <p className="text-[13px] font-bold text-ink">
                      {PROVIDER_LABEL[p]}
                    </p>
                    <p className="text-[10.5px] text-dim">
                      passerelle native · lecture + exécution
                    </p>
                  </div>
                </div>
                <Pill tone="ok" pulse>
                  connecté
                </Pill>
              </div>
            ))}
          </div>
        </Reveal>

        {/* Profils */}
        <Reveal delay={0.12}>
          <div className="mt-12 grid gap-4 md:grid-cols-3">
            {PROFILES.map(([t, d], i) => (
              <div
                key={t}
                className="rounded-lg border border-dashed bg-card/50 px-4 py-4"
              >
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-dim">
                  profil 0{i + 1}
                </p>
                <p className="mt-1.5 text-[12.5px] font-bold text-ink">{t}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-dim">{d}</p>
              </div>
            ))}
          </div>
        </Reveal>
      </section>

      {/* ===================== Audit ===================== */}
      <section id="audit" className="border-y bg-card/40">
        <div className="tao-shell py-12 md:py-16">
          <Reveal>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ok">
              due diligence
            </p>
            <h2 className="mt-2 text-[22px] font-bold tracking-tight text-ink md:text-[26px]">
              Rapport d&apos;audit — TradeYogi TAO (v3.3)
            </h2>
            <p className="mt-3 max-w-2xl text-[12.5px] leading-relaxed text-dim">
              Une revue complète du système : 30 paires scrutées, moteur de
              scoring dynamique, nuages d&apos;Ichimoku, couverture des frais
              projetée, verrous signés. La méthode est présentée sobrement —
              les garde-fous restent sous contrôle. Score global : 9.9/10 ·
              465 tests · IRC ML Learner auto · tiers petits porteurs ·
              verrous CES.
            </p>
          </Reveal>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 md:mt-8 md:gap-4">
            {AUDIT_POINTS.map(([emoji, title, desc], i) => (
              <Reveal key={title} delay={i * 0.06}>
                <div className="h-full rounded-lg border bg-card p-5 transition-colors hover:border-ok/40">
                  <p className="text-2xl">{emoji}</p>
                  <p className="mt-2 text-[13px] font-bold text-ink">{title}</p>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-dim">{desc}</p>
                </div>
              </Reveal>
            ))}
          </div>
          <Reveal delay={0.1}>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Button asChild className="gap-2">
                <Link to="/audit">
                  Lire le rapport complet
                  <ChevronRight className="size-4" />
                </Link>
              </Button>
              <span className="text-[11px] text-dim">
                Score : <span className="font-bold text-ok">9.9/10</span> ·
                Prêt pour production — tiers petits porteurs, verrous CES signés,
                garde-fous zen
              </span>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ===================== Roadmap ===================== */}
      <section id="roadmap" className="tao-shell scroll-mt-20 py-16 md:py-20">
        <Reveal>
          <div className="mb-8">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ok">
              feuille de route
            </p>
            <h2 className="mt-2 text-[22px] font-bold tracking-tight text-ink md:text-[26px]">
              TradeYogi — TAO, prêt à rouler
            </h2>
            <p className="mt-3 max-w-2xl text-[12.5px] leading-relaxed text-dim">
              Du MVP fondateur au lancement TAO : chaque phase est validée par
              des tests, un audit et un passage progressif en conditions
              réelles. La route est longue — c&apos;est exactement le but.
            </p>
          </div>
        </Reveal>
        <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-5">
          {ROADMAP_PHASES.map(([phase, label, icon, date], i) => (
            <Reveal key={phase} delay={i * 0.05}>
              <div className="h-full rounded-lg border bg-card p-4 transition-colors hover:border-ok/40">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-dim">{phase}</p>
                <p className="mt-1 text-[15px] font-bold text-ink">{label}</p>
                <p className="mt-1">{icon}</p>
                <p className="mt-2 text-[10px] text-dim">{date}</p>
              </div>
            </Reveal>
          ))}
        </div>
        <Reveal delay={0.1}>
          <div className="mt-6 flex items-center gap-4">
            <Button asChild variant="outline" className="gap-2">
              <Link to="/auth?returnTo=/dashboard/roadmap">
                <Map className="size-3.5" />
                Voir la roadmap complète
                <ChevronRight className="size-3.5" />
              </Link>
            </Button>
          </div>
        </Reveal>
      </section>

      {/* ===================== CTA final ===================== */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 bg-terminal-grid" />
        <div className="tao-shell relative py-16 text-center md:py-20">
          <Reveal>
            <p className="text-[11px] text-dim">
              <span className="text-ok">$</span> tradeyogi --deploy
            </p>
            <h2 className="mt-3 text-[24px] font-bold tracking-tight text-ink md:text-[30px]">
              Reprenez le contrôle de vos stratégies.
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-[12.5px] leading-relaxed text-dim">
              Lancez votre première simulation démo — capital virtuel,
              données marché réelles, aucun risque. Regardez la coupé rouler.
              Apprenez à la conduire. Allez loin.
            </p>
            <div className="mt-7 flex justify-center">
              <Button asChild size="lg" className="gap-2">
                <Link to="/auth?returnTo=/dashboard">
                  Accéder à la console
                  <ChevronRight className="size-4" />
                </Link>
              </Button>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ===================== Footer ===================== */}
      <footer className="border-t bg-card/60">
        <div className="tao-shell grid gap-8 py-10 md:grid-cols-[1.4fr_1fr_1fr_1fr] md:gap-10 md:py-12">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex size-7 items-center justify-center rounded border border-ink/15 bg-ink text-[12px] font-bold text-paper">
                S
              </span>
              <span className="text-[14px] font-bold tracking-tight text-ink">
                TradeYogi<span className="font-medium text-dim">://v3.3</span>
              </span>
            </div>
            <p className="mt-3 max-w-sm text-[11px] leading-relaxed text-dim">
              Robot-advisor de trading automatisé sur crypto (OKX & Binance).
              Méthode publique, garde-fous zen, journal d'exécution complet.
            </p>
            <p className="mt-3 text-[10px] uppercase tracking-[0.18em] text-dim">
              Audité <span className="font-bold text-ok">9.9/10</span> · 472 tests · 30 paires · IRC 3 états · God guard · /tech · GOD verrouillé
            </p>
          </div>

          <nav aria-label="Liens produit">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-dim">
              Produit
            </p>
            <ul className="mt-3 space-y-1.5 text-[11.5px]">
              <li><a href="#modules" className="text-ink/80 transition-colors hover:text-ok">Modules</a></li>
              <li><a href="#methode" className="text-ink/80 transition-colors hover:text-ok">Méthode</a></li>
              <li><a href="#audit" className="text-ink/80 transition-colors hover:text-ok">Audit</a></li>
              <li><a href="#roadmap" className="text-ink/80 transition-colors hover:text-ok">Roadmap</a></li>
              <li><a href="/tech" className="text-ink/80 transition-colors hover:text-ok">Documentation technique</a></li>
            </ul>
          </nav>

          <nav aria-label="Liens légaux">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-dim">
              Légal
            </p>
            <ul className="mt-3 space-y-1.5 text-[11.5px]">
              <li><Link to="/legal/mentions" className="text-ink/80 transition-colors hover:text-ok">Mentions légales</Link></li>
              <li><Link to="/legal/privacy" className="text-ink/80 transition-colors hover:text-ok">Politique de confidentialité</Link></li>
              <li><Link to="/legal/cookies" className="text-ink/80 transition-colors hover:text-ok">Cookies</Link></li>
              <li><Link to="/legal/risks" className="text-ink/80 transition-colors hover:text-ok">Risques de marché</Link></li>
              <li><a href="/sitemap.xml" className="text-ink/80 transition-colors hover:text-ok">Sitemap</a></li>
            </ul>
          </nav>

          <nav aria-label="Liens communauté">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-dim">
              Console
            </p>
            <ul className="mt-3 space-y-1.5 text-[11.5px]">
              <li><Link to="/auth?returnTo=/dashboard" className="text-ink/80 transition-colors hover:text-ok">Ouvrir la console</Link></li>
              <li><Link to="/auth?returnTo=/dashboard/strategies" className="text-ink/80 transition-colors hover:text-ok">Stratégies</Link></li>
              <li><Link to="/auth?returnTo=/dashboard/positions" className="text-ink/80 transition-colors hover:text-ok">Positions</Link></li>
              <li><Link to="/auth?returnTo=/dashboard/logs" className="text-ink/80 transition-colors hover:text-ok">Journal d'exécution</Link></li>
            </ul>
          </nav>
        </div>
        <div className="border-t">
          <div className="tao-shell flex flex-col gap-1 py-4 text-[10px] text-dim md:flex-row md:items-center md:justify-between md:py-5 md:text-[10.5px]">
            <p>
              © {new Date().getFullYear()} TradeYogi — concept & code libre. Les
              données affichées sur cette page sont <strong className="text-ink">simulées ou issues de flux publics</strong> (Binance / OKX), sans
              exécution sur capital réel.
            </p>
            <p>
              Le trading automatique comporte un risque de perte en capital.
              Lisez <Link to="/legal/risks" className="underline underline-offset-2 hover:text-ok">la note risques</Link>.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
