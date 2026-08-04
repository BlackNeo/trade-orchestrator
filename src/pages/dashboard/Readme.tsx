import { SectionHeading } from "@/components/terminal/SectionHeading";
import { TermWindow } from "@/components/terminal/TermWindow";
import { Pill } from "@/components/terminal/Pill";

const PANELS: { path: string; icon: string; title: string; desc: string; tip: string }[] = [
  {
    path: "",
    icon: "📊",
    title: "Vue d'ensemble",
    desc: "Cockpit principal. Affiche l'équité totale, le PnL du jour, les positions ouvertes, l'exposition, l'état des providers et les alertes critiques. C'est votre tableau de bord de pilotage.",
    tip: "Utilisez le bouton « synchroniser » pour rafraîchir les prix depuis vos providers.",
  },
  {
    path: "providers",
    icon: "🔌",
    title: "Providers",
    desc: "Gestion des connexions aux exchanges OKX et Binance. Testez la latence, vérifiez les permissions, activez/désactivez vos clés API.",
    tip: "Un seul provider est actif à la fois. Commencez en testnet pour valider votre configuration.",
  },
  {
    path: "strategies",
    icon: "⚙️",
    title: "Stratégies",
    desc: "Créez, configurez et versionnez vos stratégies de trading. Choisissez parmi momentum, trend following, breakout, EMA/ATR ou Swift Custom. Activez en paper trading avant de passer en live.",
    tip: "Utilisez « run cycle (paper) » pour tester une stratégie sans risque. Le sélecteur Swift Custom adapte automatiquement la cadence au régime de marché.",
  },
  {
    path: "positions",
    icon: "📈",
    title: "Positions",
    desc: "Suivi des positions ouvertes et fermées. Prix d'entrée, PnL latent, stop loss, take profit, levier — tout est visible en un coup d'œil.",
    tip: "Les positions paper et démo sont isolées des positions réelles. Vérifiez le badge de mode.",
  },
  {
    path: "orders",
    icon: "📋",
    title: "Ordres",
    desc: "Historique et suivi des ordres. Market, limit, stop — chaque ordre est lié à sa stratégie et sa position d'origine pour une traçabilité complète.",
    tip: "Les ordres rejetés apparaissent en rouge avec le code d'erreur du provider.",
  },
  {
    path: "portfolio",
    icon: "💼",
    title: "Portefeuille",
    desc: "Allocation du capital entre stratégies, assets et providers. Visualisez la concentration de risque et l'exposition nette/brute.",
    tip: "Une allocation trop concentrée déclenche une alerte dans le module Risk.",
  },
  {
    path: "backtests",
    icon: "🧪",
    title: "Backtests",
    desc: "Testez vos stratégies sur données historiques. Comparez plusieurs variantes, visualisez l'equity curve, le drawdown et les métriques de validation.",
    tip: "Les garde-fous anti sur-optimizing (OOB, walk-forward, sensibilité) sont affichés pour chaque run.",
  },
  {
    path: "analytics",
    icon: "📉",
    title: "Analytics",
    desc: "Analyse de performance : PnL par stratégie/provider/asset, equity curve live, win rate, drawdown, comparaison backtest vs réel.",
    tip: "Une divergence > 20 % entre backtest et live déclenche un avertissement.",
  },
  {
    path: "risk",
    icon: "🛡️",
    title: "Risk Management",
    desc: "Cockpit de risque. Position sizing, stop loss, daily loss limit, max drawdown, kill switch. Chaque règle peut être simulée avant activation.",
    tip: "Le kill switch désactive automatiquement une stratégie si les limites sont franchies.",
  },
  {
    path: "signals",
    icon: "#️⃣",
    title: "Signal Journal",
    desc: "Journal de tous les signaux générés par vos stratégies. Chaque signal est horodaté, lié à sa stratégie source, avec son statut (confirmé, rejeté, exécuté).",
    tip: "Filtrez par direction, statut ou période pour identifier les patterns de signaux.",
  },
  {
    path: "logs",
    icon: "📜",
    title: "Execution Logs",
    desc: "Logs d'exécution complets : ordres envoyés, réponses provider, erreurs API, latence, retries. Filtrable par niveau et catégorie d'événement.",
    tip: "Les logs sont persistés dans Convex. Utilisez la recherche pour diagnostiquer un ordre spécifique.",
  },
  {
    path: "notifications",
    icon: "🔔",
    title: "Notifications",
    desc: "Alertes et notifications : provider déconnecté, ordre rejeté, perte journalière, drawdown excessif, exposition dépassée. Marquage lu/non lu.",
    tip: "Configurez les notifications dans Settings pour ne recevoir que les alertes qui comptent.",
  },
  {
    path: "settings",
    icon: "⚡",
    title: "Paramètres",
    desc: "Configuration de l'application : clés API exchange, mode paper/live, mode démo, règles de risque, préférences d'affichage, thème, notifications.",
    tip: "Le mode démo permet de tester avec un capital virtuel sans toucher à vos fonds réels.",
  },
  {
    path: "admin",
    icon: "🛡️",
    title: "Administration",
    desc: "Gestion des utilisateurs et des rôles (super_admin, admin, moderator, viewer). Attribution des permissions, réinitialisation de PIN, désactivation de comptes.",
    tip: "Visible uniquement pour les rôles admin et super_admin.",
  },
];

export function Readme() {
  return (
    <div className="fade-up space-y-6">
      <div>
        <p className="text-[11px] text-dim">aide intégrée · {PANELS.length} modules</p>
        <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">Read.Me</h1>
      </div>

      <div className="rounded-lg border border-ok/20 bg-ok/[0.03] px-4 py-3 text-[12px] text-ink">
        <span className="font-semibold text-ok">TradeYogi://v1.0</span> — dashboard de pilotage de trading automatique crypto. Connectez OKX ou Binance, créez des stratégies, backtestez-les, puis exécutez en paper trading avant de passer en live. Chaque module ci-dessous remplit une fonction précise dans votre chaîne de décision.
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {PANELS.map((panel) => (
          <TermWindow
            key={panel.path || "overview"}
            title={`${panel.icon} ${panel.title}`}
            accent="green"
          >
            <div className="space-y-2 px-3.5 py-3">
              <p className="text-[12px] leading-relaxed text-ink">{panel.desc}</p>
              <div className="flex items-start gap-1.5 rounded-md bg-ok/[0.06] px-2.5 py-2 text-[11px]">
                <span className="shrink-0 text-ok">💡</span>
                <span className="text-dim">{panel.tip}</span>
              </div>
            </div>
          </TermWindow>
        ))}
      </div>

      <div className="rounded-lg border border-border p-4 text-[12px] text-dim">
        <p className="font-semibold text-ink">🔐 Rôles et permissions</p>
        <ul className="mt-2 space-y-1.5">
          <li><span className="font-semibold text-danger">super_admin</span> — tous les droits, jamais supprimable</li>
          <li><span className="font-semibold text-warn">admin</span> — gère utilisateurs et stratégies, sauf super_admin</li>
          <li><span className="font-semibold text-ok">moderator</span> — lecture + modération, pas de gestion de rôles</li>
          <li><span className="font-semibold text-dim">viewer</span> — lecture seule, mode démo uniquement</li>
        </ul>
      </div>
    </div>
  );
}
