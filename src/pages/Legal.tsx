/* ============================================================
   TradeYogi — Pages legales unifiees
   Une seule route `/legal/:doc?` par section, design coherent
   avec la Landing (terminal-theme) — accessible publiquement,
   referencee depuis le footer de la landing.
   ============================================================ */

import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo } from "react";
import { Link, useParams } from "react-router";

type DocSlug = "mentions" | "privacy" | "cookies" | "risks";

interface LegalDoc {
  slug: DocSlug;
  eyebrow: string;
  title: string;
  updated: string;
  sections: { heading: string; paragraphs: string[] }[];
}

const DOCS: Record<DocSlug, LegalDoc> = {
  mentions: {
    slug: "mentions",
    eyebrow: "informations legales",
    title: "Mentions legales",
    updated: "Mise a jour : 4 aout 2026",
    sections: [
      {
        heading: "1. Editeur du service",
        paragraphs: [
          "TradeYogi est une application web de type PWA (Progressive Web App) editee a titre personnel par un developpeur independant. Le service est fourni en l'etat, sans garantie de disponibilite continue.",
          "Pour toute demande legale ou juridique, contactez l'equipe via la page d'authentification (rubrique support).",
        ],
      },
      {
        heading: "2. Nature du service",
        paragraphs: [
          "TradeYogi est une console de pilotage, supervision et amelioration continue de strategies de trading automatise sur crypto-actifs. Elle s'adresse a un public averti comprenant les risques lies aux marches financiers.",
          "Le mode demo integre des donnees simulees (prix, balances, ordres) pour permettre l'experimentation sans risque financier. Le mode live necessite une cle d'API fournie par l'utilisateur a Binance ou OKX ; TradeYogi ne detient aucun fonds et ne peut placer un ordre qu'avec une autorisation explicite de l'utilisateur.",
        ],
      },
      {
        heading: "3. Propriete intellectuelle",
        paragraphs: [
          "L'ensemble du code, du design, de la documentation et des rapports d'audit est la propriete de l'editeur. Toute reproduction sans autorisation prealable est interdite.",
          "Les rapports d'audit publics (V1, V2, V3) sont mis a disposition du public pour analyse technique par les IA et moteurs de recherche ; leur reproduction a des fins d'analyse ou de citation est autorisee avec mention de la source.",
        ],
      },
      {
        heading: "4. Limitation de responsabilite",
        paragraphs: [
          "Le trading automatise comporte un risque reel de perte en capital. TradeYogi ne constitue pas un conseil en investissement. L'utilisateur est seul responsable des ordres passes et des pertes associees.",
          "En cas d'indisponibilite du service, l'utilisateur conserve un kill-switch d'urgence permettant de suspendre toutes les strategies en cours.",
        ],
      },
      {
        heading: "5. Loi applicable",
        paragraphs: [
          "Les presentes mentions sont regies par le droit francais. En cas de litige, et apres tentative de recherche d'une solution amiable, les tribunaux francais seront seuls competents.",
        ],
      },
    ],
  },

  privacy: {
    slug: "privacy",
    eyebrow: "donnees personnelles",
    title: "Politique de confidentialite",
    updated: "Mise a jour : 4 aout 2026",
    sections: [
      {
        heading: "1. Donnees collectees",
        paragraphs: [
          "TradeYogi ne collecte que les donnees strictement necessaires au fonctionnement du service : identifiant de session, role et niveau d'acces methode, preferences d'affichage, et eventuellement une cle d'API d'echange si l'utilisateur active le mode live.",
          "Aucune donnee n'est partagee avec des tiers. Aucun tracker publicitaire. Aucun cookie tiers.",
        ],
      },
      {
        heading: "2. Stockage et chiffrement",
        paragraphs: [
          "Les donnees sont hebergees chez Convex (infra AWS). Les secrets d'API sont stockes cote serveur uniquement ; les requetes publiques ne renvoient jamais le contenu des secrets (voir le rapport d'audit pour le detail).",
          "Le hachage du PIN d'authentification utilise Scrypt. Une protection anti brute-force verrouille temporairement le compte apres 5 tentatives echouees (verrouillage progressif jusqu'a 30 minutes).",
        ],
      },
      {
        heading: "3. Duree de conservation",
        paragraphs: [
          "Les logs d'execution sont conserves tant que le compte reste actif ; supprimables a tout moment depuis la console. Conformement au RGPD, l'utilisateur peut a tout moment demander l'effacement complet de son compte et de ses donnees associees.",
          "Les sessions inactives expirent automatiquement apres 5 minutes d'absence (exigence de securite).",
        ],
      },
      {
        heading: "4. Vos droits (RGPD)",
        paragraphs: [
          "Vous disposez a tout moment d'un droit d'acces, de rectification, d'effacement, de portabilite et d'opposition concernant vos donnees personnelles. Ces droits s'exercent depuis la console, ou par demande directe.",
        ],
      },
    ],
  },

  cookies: {
    slug: "cookies",
    eyebrow: "cookies et traceurs",
    title: "Politique cookies",
    updated: "Mise a jour : 4 aout 2026",
    sections: [
      {
        heading: "1. Cookies strictement necessaires",
        paragraphs: [
          "TradeYogi utilise exclusivement des cookies de session techniques necessaires a l'authentification et a la continuite de service : jeton de session, preferences d'affichage (mode sombre, langue), session d'activite pour l'audit.",
          "Aucun cookie publicitaire, aucun cookie analytique tiers, aucun cookie de pistage.",
        ],
      },
      {
        heading: "2. Cookies de mesure (anonymises)",
        paragraphs: [
          "Aucun cookie de mesure d'audience tiers (type Google Analytics, Matomo cloud) n'est actuellement pose. Si une mesure d'usage etait introduite, elle serait agregee, anonymisee et desactivable.",
        ],
      },
      {
        heading: "3. Duree de vie",
        paragraphs: [
          "Cookie de session : supprime a la fermeture du navigateur. Cookie d'activite / audit : 24 heures maximum. Aucun cookie persistant au-dela.",
        ],
      },
      {
        heading: "4. Vos choix",
        paragraphs: [
          "Vous pouvez a tout moment effacer les cookies depuis les parametres de votre navigateur. Le refus des cookies techniques est incompatible avec l'usage du service (authentification impossible).",
        ],
      },
    ],
  },

  risks: {
    slug: "risks",
    eyebrow: "trading algorithmique",
    title: "Avertissement risques",
    updated: "Mise a jour : 4 aout 2026",
    sections: [
      {
        heading: "1. Risques lies au marche crypto",
        paragraphs: [
          "Les crypto-actifs sont des actifs a volatilite elevee. Leur valeur peut fluctuer de maniere significative a la hausse comme a la baisse, potentiellement entrainer la perte integrale du capital investi.",
        ],
      },
      {
        heading: "2. Risques lies a l'automatisation",
        paragraphs: [
          "Une strategie automatisee peut produire des ordres a des conditions de marche extremes (flash-crash, carnet d'ordres vide, slippage eleve). Aucun systeme n'est infaillible ; les parametres d'une strategie doivent etre revus regulierement.",
        ],
      },
      {
        heading: "3. Risques lies a l'execution",
        paragraphs: [
          "L'execution d'un ordre depend de la disponibilite et de la fiabilite du fournisseur de liquidite (Binance / OKX). Une defaillance de leur cote peut empecher la bonne execution d'un signal. TradeYogi integre des mecanismes d'idempotence et de resilience, mais ne garantit pas l'execution parfaite dans 100% des cas.",
        ],
      },
      {
        heading: "4. Bonnes pratiques",
        paragraphs: [
          "Testez systematiquement en mode demo avant d'engager du capital reel. Demarrez avec une taille de position maximale reduite. Activez toujours le kill-switch d'urgence. Ne risquez jamais plus que ce que vous etes pret a perdre.",
        ],
      },
    ],
  },
};

const DOCS_LIST: DocSlug[] = ["mentions", "privacy", "cookies", "risks"];

function isDoc(value: string | undefined): value is DocSlug {
  return DOCS_LIST.includes(value as DocSlug);
}

export default function Legal() {
  const params = useParams<{ doc?: string }>();
  const doc = useMemo<LegalDoc>(() => {
    const requested = params.doc;
    if (isDoc(requested)) return DOCS[requested];
    // route `/legal` seule : par defaut -> mentions
    return DOCS.mentions;
  }, [params.doc]);

  const currentIndex = DOCS_LIST.indexOf(doc.slug);
  const prev = DOCS_LIST[currentIndex - 1];
  const next = DOCS_LIST[currentIndex + 1];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b bg-card/60">
        <div className="tao-shell flex h-14 items-center justify-between">
          <Link
            to="/"
            className="flex items-center gap-2 group"
            aria-label="Retour a la page d'accueil"
          >
            <span className="flex size-7 items-center justify-center rounded border border-ink/15 bg-ink text-[12px] font-bold text-paper transition-colors group-hover:bg-ok group-hover:border-ok">
              S
            </span>
            <span className="text-[14px] font-bold tracking-tight text-ink">
              TradeYogi
              <span className="ml-1 text-dim font-medium">://legal</span>
            </span>
          </Link>
          <Link
            to="/"
            className="text-[11px] font-semibold text-dim hover:text-ink transition-colors"
          >
            &larr; Retour a l'accueil
          </Link>
        </div>
      </header>

      <div className="tao-shell py-10 md:py-14">
        {/* Fil d'Ariane */}
        <nav
          aria-label="Documents juridiques"
          className="mb-8 flex flex-wrap items-center gap-2 text-[11px]"
        >
          {DOCS_LIST.map((slug, i) => (
            <span key={slug} className="flex items-center gap-2">
              {i > 0 && <span className="text-dim">/</span>}
              <Link
                to={`/legal/${slug}`}
                className={
                  slug === doc.slug
                    ? "rounded-md border border-ink/15 bg-ink/5 px-2 py-1 font-semibold text-ink"
                    : "rounded-md px-2 py-1 text-dim hover:text-ink hover:bg-muted transition-colors"
                }
              >
                {DOCS[slug].title}
              </Link>
            </span>
          ))}
        </nav>

        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ok">
          {doc.eyebrow}
        </p>
        <h1 className="mt-2 text-[26px] font-bold tracking-tight text-ink md:text-[32px]">
          {doc.title}
        </h1>
        <p className="mt-1.5 text-[11px] text-dim">{doc.updated}</p>

        <article className="mt-8 max-w-3xl space-y-7">
          {doc.sections.map((sec) => (
            <div key={sec.heading}>
              <h2 className="text-[15px] font-bold tracking-tight text-ink">
                {sec.heading}
              </h2>
              {sec.paragraphs.map((p, idx) => (
                <p
                  key={idx}
                  className="mt-2.5 text-[13px] leading-relaxed text-dim"
                >
                  {p}
                </p>
              ))}
            </div>
          ))}
        </article>

        {/* Pagination prev/next */}
        <nav
          aria-label="Pagination des documents juridiques"
          className="mt-12 flex items-center justify-between border-t pt-6 text-[11.5px]"
        >
          <div>
            {prev && (
              <Link
                to={`/legal/${prev}`}
                className="inline-flex items-center gap-1.5 text-dim hover:text-ink transition-colors"
              >
                <ChevronLeft className="size-3.5" />
                {DOCS[prev].title}
              </Link>
            )}
          </div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-md border border-ink/15 px-3 py-1.5 font-semibold text-dim hover:border-ok hover:text-ink transition-colors"
          >
            Retour a l'accueil
            <ArrowRight className="size-3.5" />
          </Link>
          <div>
            {next && (
              <Link
                to={`/legal/${next}`}
                className="inline-flex items-center gap-1.5 text-dim hover:text-ink transition-colors"
              >
                {DOCS[next].title}
                <ChevronRight className="size-3.5" />
              </Link>
            )}
          </div>
        </nav>
      </div>
    </div>
  );
}
