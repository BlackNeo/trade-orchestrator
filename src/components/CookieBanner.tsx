import { useEffect, useState } from "react";
import { Link } from "react-router";
import { motion, AnimatePresence } from "framer-motion";
import { Cookie } from "lucide-react";
import { Button } from "@/components/ui/button";

const STORAGE_KEY = "stratos.cookie-consent.v1";

type Consent = "accepted" | "refused" | null;

/**
 * Bandeau cookies — conforme RGPD / CNIL.
 * - Aucun cookie de mesure n'est posé : le produit n'utilise ni Google Analytics
 *   ni aucun tracker tiers. Le choix a uniquement pour but d'afficher le bandeau
 *   sur les prochaines visites.
 * - Stockage local (localStorage), pas de cookie HTTP.
 * - Boutons clairs (accepter / refuser), lien vers /legal/cookies pour le détail.
 */
export function CookieBanner() {
  const [consent, setConsent] = useState<Consent>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored === "accepted" || stored === "refused") {
        setConsent(stored);
        setVisible(false);
      } else {
        setVisible(true);
      }
    } catch {
      setVisible(true);
    }
  }, []);

  const persist = (value: Exclude<Consent, null>) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, value);
    } catch {
      /* localStorage indisponible (navigation privée) — on continue */
    }
    setConsent(value);
    setVisible(false);
  };

  if (consent) return null;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="dialog"
          aria-live="polite"
          aria-label="Préférences cookies"
          initial={{ y: 16, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 16, opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-x-0 bottom-0 z-50 px-3 pb-3 md:px-6 md:pb-6"
        >
          <div className="tao-shell pointer-events-auto">
            <div className="rounded-md border border-border bg-card/95 backdrop-blur shadow-lg">
              <div className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between md:gap-6 md:p-5">
                <div className="flex items-start gap-3 text-sm leading-relaxed text-foreground/90">
                  <Cookie
                    aria-hidden
                    className="mt-0.5 size-5 shrink-0 text-[#2e7d32]"
                  />
                  <p>
                    Ce site n'utilise aucun cookie de mesure ni tracker tiers.
                    Seule une préférence locale est mémorisée pour ne pas
                    afficher ce bandeau à chaque visite.{" "}
                    <Link
                      to="/legal/cookies"
                      className="underline underline-offset-2 hover:no-underline"
                    >
                      En savoir plus
                    </Link>
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => persist("refused")}
                    className="border-border"
                  >
                    Refuser
                  </Button>
                  <Button
                    type="button"
                    onClick={() => persist("accepted")}
                    className="bg-[#2e7d32] text-white hover:bg-[#1f5e22]"
                  >
                    OK, c'est noté
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default CookieBanner;
