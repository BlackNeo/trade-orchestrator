import { Download, MoreVertical, Share, X } from "lucide-react";
import { useState } from "react";
import { usePwaInstall } from "@/hooks/use-pwa-install";
import { Button } from "@/components/ui/button";

export function PwaInstallPrompt() {
  const { canInstall, isIOS, isInstalled, install } = usePwaInstall();
  const [dismissed, setDismissed] = useState(false);

  if (dismissed || isInstalled) return null;

  return (
    <aside
      aria-label="Installer TradeYogi"
      className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-md rounded-lg border border-ok/30 bg-card/95 p-4 shadow-[0_16px_40px_-20px_rgba(28,27,24,0.5)] backdrop-blur sm:inset-x-auto sm:right-5 sm:w-[360px]"
    >
      <button
        type="button"
        onClick={() => setDismissed(true)}
        className="absolute right-2 top-2 rounded p-1 text-dim transition-colors hover:bg-muted hover:text-ink"
        aria-label="Fermer"
      >
        <X className="size-4" />
      </button>

      <div className="flex gap-3 pr-5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-ink text-paper">
          <Download className="size-4" />
        </span>
        <div>
          <p className="font-mono text-[12px] font-bold text-ink">Installer TradeYogi</p>
          {isIOS ? (
            <p className="mt-1 text-[11px] leading-relaxed text-dim">
              Ajoutez la console à votre écran d&apos;accueil : touchez <Share className="mx-0.5 inline size-3 align-[-2px] text-ok" />
              <strong className="text-ink"> Partager</strong>, puis
              <strong className="text-ink"> Sur l&apos;écran d&apos;accueil</strong>.
            </p>
          ) : canInstall ? (
            <p className="mt-1 text-[11px] leading-relaxed text-dim">
              Accédez à votre console plus rapidement, avec une fenêtre dédiée et un accès hors ligne minimal.
            </p>
          ) : (
            <p className="mt-1 text-[11px] leading-relaxed text-dim">
              Dans le menu du navigateur, choisissez <MoreVertical className="mx-0.5 inline size-3 align-[-2px] text-ok" />
              <strong className="text-ink"> Installer l&apos;application</strong> ou
              <strong className="text-ink"> Ajouter à l&apos;écran d&apos;accueil</strong>.
            </p>
          )}
        </div>
      </div>

      {canInstall ? (
        <Button type="button" size="sm" onClick={() => void install()} className="mt-3 w-full gap-2">
          <Download className="size-3.5" /> Installer maintenant
        </Button>
      ) : (
        <p className="mt-3 border-t border-border/60 pt-2 text-[10px] text-dim">
          L&apos;installation dépend du navigateur et n&apos;est pas disponible dans tous les modes privés.
        </p>
      )}
    </aside>
  );
}
