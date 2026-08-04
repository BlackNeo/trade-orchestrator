// Lightweight i18n — no external deps.
// Keys are dot-separated paths: "hero.title", "nav.dashboard", etc.

export type Locale = "fr" | "en" | "es";

export const SUPPORTED_LOCALES: Locale[] = ["fr", "en", "es"];
export const DEFAULT_LOCALE: Locale = "fr";

const dict: Record<Locale, Record<string, string>> = {
  fr: {
    // Landing
    "hero.title": "Vos stratégies de trading automatisé, pilotées comme un {highlight}.",
    "hero.highlight": "système de production",
    "hero.subtitle": "TradeYogi n'est pas un bot « boîte noire ». C'est un dashboard de contrôle : connectez vos comptes, orchestrez vos stratégies momentum, trend following, breakout et EMA/ATR, supervisiez chaque position et chaque ordre, et sécurisez l'exploitation avec des règles de risk management.",
    "hero.cta": "Ouvrir la console",
    "hero.secondary": "Voir les modules",
    "hero.footer": "momentum · trend-following · breakout · ema-atr",

    // Header
    "nav.product": "Le produit",
    "nav.modules": "Modules",
    "nav.method": "Méthode",
    "nav.audit": "Rapport d'audit",
    "nav.login": "Accès console",

    // Sections
    "section.product": "cat README.md",
    "section.value": "proposition de valeur",
    "section.modules": "arborescence fonctionnelle",
    "section.method": "orientation stratégique",
    "section.audit": "due diligence",
    "section.cta": "Reprenez le contrôle de vos stratégies.",

    // KPI strip
    "kpi.uptime": "Disponibilité moteurs",
    "kpi.strategies": "Stratégies actives",
    "kpi.equity": "Équité simulée",
    "kpi.drawdown": "Drawdown max 60 j",

    // Footer
    "footer.line1": "TradeYogi://v1.0 — console de pilotage de trading automatisé",
    "footer.line2": "Les données affichées sont simulées. Le trading automatique comporte un risque de perte en capital.",

    // Dashboard
    "dash.title": "dashboard",
    "dash.loading": "chargement du module…",
    "dash.connectors": "Connecteurs",
    "dash.signout": "Déconnexion",
    "dash.menu": "Menu",
    "dash.close": "Fermer le menu",
    "dash.live": "LIVE",
    "dash.demo": "DEMO",
    "dash.freshness.real": "● live",
    "dash.freshness.stale": "○ estimé",
    "dash.risk": "RISK",
    "dash.positions": "pos.",
    "dash.stopActive": "STOP",

    // Sidebar
    "nav.groups.principal": "PRINCIPAL",
    "nav.groups.analysis": "ANALYSE",
    "nav.groups.engines": "MOTEURS",
    "nav.groups.monitoring": "MONITORING",
    "nav.groups.system": "SYSTÈME",

    // Modules
    "module.overview": "Vue d'ensemble",
    "module.providers": "Providers",
    "module.strategies": "Stratégies",
    "module.positions": "Positions",
    "module.orders": "Ordres",
    "module.portfolio": "Portefeuille",
    "module.backtests": "Backtests",
    "module.analytics": "Analytics",
    "module.regime": "Regime Detector",
    "module.constants": "Constants Engine",
    "module.maintenance": "Maintenance Job",
    "module.copilot": "Strategy Copilot",
    "module.risk": "Risk management",
    "module.signals": "Signal journal",
    "module.logs": "Execution logs",
    "module.notifications": "Notifications",
    "module.readme": "Read.Me",
    "module.settings": "Paramètres",
    "module.admin": "Administration",

    // Audit
    "audit.title": "Rapport d'audit complet — TradeYogi v1.0.0",
    "audit.subtitle": "Audit technique et fonctionnel couvrant les 13 modules, le pipeline E2E, le RBAC, le mode démo, les stratégies Swift Custom, le moteur de backtest et les recommandations prioritaires P0/P1/P2. Score global : 8/10.",
    "audit.cta": "Lire le rapport complet",
    "audit.score": "Score : {score} · Excellent pour un MVP",

    // Roadmap
    "roadmap.title": "Roadmap TradeYogi v3.0",
    "roadmap.subtitle": "Feuille de route produit — de l'audit MVP au déploiement production",
  },

  en: {
    "hero.title": "Your automated trading strategies, piloted like a {highlight}.",
    "hero.highlight": "production system",
    "hero.subtitle": "TradeYogi is not a \"black box\" bot. It's a control dashboard: connect your accounts, orchestrate your momentum, trend following, breakout and EMA/ATR strategies, supervise every position and order, and secure operations with risk management rules.",
    "hero.cta": "Open console",
    "hero.secondary": "View modules",
    "hero.footer": "momentum · trend-following · breakout · ema-atr",

    "nav.product": "Product",
    "nav.modules": "Modules",
    "nav.method": "Method",
    "nav.audit": "Audit report",
    "nav.login": "Console access",

    "section.product": "cat README.md",
    "section.value": "value proposition",
    "section.modules": "functional tree",
    "section.method": "strategic orientation",
    "section.audit": "due diligence",
    "section.cta": "Take back control of your strategies.",

    "kpi.uptime": "Engine uptime",
    "kpi.strategies": "Active strategies",
    "kpi.equity": "Simulated equity",
    "kpi.drawdown": "Max drawdown 60d",

    "footer.line1": "TradeYogi://v1.0 — automated trading management console",
    "footer.line2": "Displayed data is simulated. Automated trading carries capital loss risk.",

    "dash.title": "dashboard",
    "dash.loading": "loading module…",
    "dash.connectors": "Connectors",
    "dash.signout": "Sign out",
    "dash.menu": "Menu",
    "dash.close": "Close menu",
    "dash.live": "LIVE",
    "dash.demo": "DEMO",
    "dash.freshness.real": "● live",
    "dash.freshness.stale": "○ estimated",
    "dash.risk": "RISK",
    "dash.positions": "pos.",
    "dash.stopActive": "STOP",

    "nav.groups.principal": "MAIN",
    "nav.groups.analysis": "ANALYSIS",
    "nav.groups.engines": "ENGINES",
    "nav.groups.monitoring": "MONITORING",
    "nav.groups.system": "SYSTEM",

    "module.overview": "Overview",
    "module.providers": "Providers",
    "module.strategies": "Strategies",
    "module.positions": "Positions",
    "module.orders": "Orders",
    "module.portfolio": "Portfolio",
    "module.backtests": "Backtests",
    "module.analytics": "Analytics",
    "module.regime": "Regime Detector",
    "module.constants": "Constants Engine",
    "module.maintenance": "Maintenance Job",
    "module.copilot": "Strategy Copilot",
    "module.risk": "Risk management",
    "module.signals": "Signal journal",
    "module.logs": "Execution logs",
    "module.notifications": "Notifications",
    "module.readme": "Read.Me",
    "module.settings": "Settings",
    "module.admin": "Administration",

    "audit.title": "Complete audit report — TradeYogi v1.0.0",
    "audit.subtitle": "Technical and functional audit covering 13 modules, E2E pipeline, RBAC, demo mode, Swift Custom strategies, backtest engine, and priority recommendations P0/P1/P2. Overall score: 8/10.",
    "audit.cta": "Read full report",
    "audit.score": "Score: {score} · Excellent for an MVP",

    "roadmap.title": "TradeYogi v3.0 Roadmap",
    "roadmap.subtitle": "Product roadmap — from MVP audit to production deployment",
  },

  es: {
    "hero.title": "Tus estrategias de trading automatizado, pilotadas como un {highlight}.",
    "hero.highlight": "sistema de producción",
    "hero.subtitle": "TradeYogi no es un bot \"caja negra\". Es un panel de control: conecta tus cuentas, organiza tus estrategias momentum, trend following, breakout y EMA/ATR, supervisa cada posición y orden, y asegura las operaciones con reglas de gestión de riesgo.",
    "hero.cta": "Abrir consola",
    "hero.secondary": "Ver módulos",
    "hero.footer": "momentum · trend-following · breakout · ema-atr",

    "nav.product": "Producto",
    "nav.modules": "Módulos",
    "nav.method": "Método",
    "nav.audit": "Informe de auditoría",
    "nav.login": "Acceso consola",

    "section.product": "cat README.md",
    "section.value": "propuesta de valor",
    "section.modules": "estructura funcional",
    "section.method": "orientación estratégica",
    "section.audit": "due diligence",
    "section.cta": "Recupera el control de tus estrategias.",

    "kpi.uptime": "Disponibilidad motores",
    "kpi.strategies": "Estrategias activas",
    "kpi.equity": "Equidad simulada",
    "kpi.drawdown": "Drawdown máx. 60d",

    "footer.line1": "TradeYogi://v1.0 — consola de gestión de trading automatizado",
    "footer.line2": "Los datos mostrados son simulados. El trading automático conlleva riesgo de pérdida de capital.",

    "dash.title": "dashboard",
    "dash.loading": "cargando módulo…",
    "dash.connectors": "Conectores",
    "dash.signout": "Cerrar sesión",
    "dash.menu": "Menú",
    "dash.close": "Cerrar menú",
    "dash.live": "LIVE",
    "dash.demo": "DEMO",
    "dash.freshness.real": "● live",
    "dash.freshness.stale": "○ estimado",
    "dash.risk": "RIESGO",
    "dash.positions": "pos.",
    "dash.stopActive": "PARADA",

    "nav.groups.principal": "PRINCIPAL",
    "nav.groups.analysis": "ANÁLISIS",
    "nav.groups.engines": "MOTORES",
    "nav.groups.monitoring": "MONITOREO",
    "nav.groups.system": "SISTEMA",

    "module.overview": "Vista general",
    "module.providers": "Proveedores",
    "module.strategies": "Estrategias",
    "module.positions": "Posiciones",
    "module.orders": "Órdenes",
    "module.portfolio": "Portafolio",
    "module.backtests": "Backtests",
    "module.analytics": "Analíticas",
    "module.regime": "Detector de régimen",
    "module.constants": "Motor de constantes",
    "module.maintenance": "Tarea de mantenimiento",
    "module.copilot": "Copiloto de estrategia",
    "module.risk": "Gestión de riesgo",
    "module.signals": "Diario de señales",
    "module.logs": "Registros de ejecución",
    "module.notifications": "Notificaciones",
    "module.readme": "Read.Me",
    "module.settings": "Configuración",
    "module.admin": "Administración",

    "audit.title": "Informe de auditoría completo — TradeYogi v1.0.0",
    "audit.subtitle": "Auditoría técnica y funcional que cubre 13 módulos, pipeline E2E, RBAC, modo demo, estrategias Swift Custom, motor de backtest y recomendaciones prioritarias P0/P1/P2. Puntuación global: 8/10.",
    "audit.cta": "Leer informe completo",
    "audit.score": "Puntuación: {score} · Excelente para un MVP",

    "roadmap.title": "Hoja de ruta TradeYogi v3.0",
    "roadmap.subtitle": "Plan de producto — desde la auditoría MVP hasta el despliegue en producción",
  },
};

/** Get a translated string. Falls back to French, then key. */
export function t(locale: Locale, key: string, replacements?: Record<string, string>): string {
  const val = dict[locale]?.[key] ?? dict[DEFAULT_LOCALE]?.[key] ?? key;
  if (!replacements) return val;
  let result = val;
  for (const [k, v] of Object.entries(replacements)) {
    result = result.replace(`{${k}}`, v);
  }
  return result;
}

/** Detect best locale from URL path (/en/... → en, /es/... → es) or browser. */
export function detectLocale(pathname: string, fallback: Locale = DEFAULT_LOCALE): Locale {
  const m = /^\/(en|es|fr)\b/.exec(pathname);
  if (m && SUPPORTED_LOCALES.includes(m[1] as Locale)) return m[1] as Locale;
  return fallback;
}

/** Strip locale prefix from path: /en/dashboard → /dashboard */
export function stripLocale(path: string): string {
  return path.replace(/^\/(en|es|fr)(\/|$)/, "/");
}

/** Add locale prefix: /dashboard → /en/dashboard */
export function addLocale(path: string, locale: Locale): string {
  if (locale === DEFAULT_LOCALE) return path;
  const stripped = stripLocale(path);
  return `/${locale}${stripped}`;
}
