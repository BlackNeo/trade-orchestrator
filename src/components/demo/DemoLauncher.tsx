/* ============================================================
   TradeYogi — DemoLauncher
   Mode démo réservé aux INVITÉS (viewer). Les autres rôles n'ont
   pas la notion de démo : le god observe le testnet IRC, les
   autres rôles le live. Aucun ordre réel n'est jamais envoyé.
   ============================================================ */

import { Pill } from "@/components/terminal/Pill";
import { TermWindow } from "@/components/terminal/TermWindow";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/hooks/use-auth";
import { useDemoAccount } from "@/hooks/use-demo";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  FlaskConical,
  Power,
  RotateCcw,
  Settings2,
  TestTube,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";

export function DemoLauncher() {
  const { role, methodAccess, isViewer } = useAuth();

  // Tous les hooks DOIVENT être appelés avant tout retour conditionnel,
  // sinon l'ordre des hooks change entre deux rendus → crash React.
  const {
    account,
    isLoading,
    isActive,
    activateDemo,
    deactivateDemo,
    resetDemo,
  } = useDemoAccount();

  // Paramètres par défaut (repli 50k / 20% / 5% / OKX)
  const [capital, setCapital] = useState(
    String(account?.initialCapital ?? 50000),
  );
  const [drawdown, setDrawdown] = useState(
    String(account ? Math.abs(account.maxDrawdownLimit ?? -20) : 20),
  );
  const [dailyLoss, setDailyLoss] = useState(
    String(account ? Math.abs(account.dailyLossLimit ?? -5) : 5),
  );
  const [provider, setProvider] = useState<"okx" | "binance">(
    account?.provider ?? "okx",
  );
  const [busy, setBusy] = useState(false);

  // Invité uniquement : les autres rôles n'ont pas la notion de démo.
  if (!isViewer) return null;

  const handleActivate = async () => {
    setBusy(true);
    try {
      await activateDemo({
        initialCapital: Number(capital) || 50000,
        maxDrawdownPct: Number(drawdown) || 20,
        dailyLossLimit: Number(dailyLoss) || 5,
        provider,
      });
      toast.success("Mode démo activé — capital 100 % virtuel, aucun ordre réel.");
    } catch (e: unknown) {
      toast.error(
        e instanceof Error ? e.message : "Erreur lors de l'activation de la démo.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivate = async () => {
    setBusy(true);
    try {
      await deactivateDemo();
      toast.success("Mode démo désactivé.");
    } catch (e: unknown) {
      toast.error(
        e instanceof Error ? e.message : "Erreur lors de la désactivation.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setBusy(true);
    try {
      await resetDemo();
      toast.success("Compte démo réinitialisé.");
    } catch (e: unknown) {
      toast.error(
        e instanceof Error ? e.message : "Erreur lors de la réinitialisation.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <TermWindow
      title="demo://simulation"
      accent={isActive ? "amber" : "green"}
      right={
        isLoading ? (
          <Pill tone="muted">chargement…</Pill>
        ) : isActive ? (
          <Pill tone="warn" pulse>
            démo active
          </Pill>
        ) : (
          <Pill tone="ink">réservé aux invités</Pill>
        )
      }
    >
      {/* En-tête droits */}
      <div className="flex flex-wrap items-center gap-2 border-b bg-muted/40 px-3.5 py-2.5">
        <span className="text-[11px] text-dim">
          Vos droits : <span className="font-semibold text-ink">{role}</span> ·{" "}
          <span className="font-semibold text-ink">{methodAccess}%</span> de
          méthode
        </span>
        <span className="ml-auto flex items-center gap-1.5 text-[10.5px] text-dim">
          <FlaskConical className="size-3 text-ok" />
          simulation — aucun ordre réel envoyé
        </span>
      </div>

      {!isActive ? (
        /* ---- Formulaire d'activation (tous rôles) ---- */
        <div className="divide-y divide-border/60">
          <div className="grid gap-3 px-3.5 py-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <label className="grid gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-dim">
                capital initial
              </span>
              <Input
                value={capital}
                onChange={(e) => setCapital(e.target.value)}
                inputMode="numeric"
                className="h-9 font-mono text-[13px] tabular-nums"
                placeholder="50000"
              />
            </label>
            <label className="grid gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-dim">
                drawdown max %
              </span>
              <Input
                value={drawdown}
                onChange={(e) => setDrawdown(e.target.value)}
                inputMode="numeric"
                className="h-9 font-mono text-[13px] tabular-nums"
                placeholder="20"
              />
            </label>
            <label className="grid gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-dim">
                perte journalière max %
              </span>
              <Input
                value={dailyLoss}
                onChange={(e) => setDailyLoss(e.target.value)}
                inputMode="numeric"
                className="h-9 font-mono text-[13px] tabular-nums"
                placeholder="5"
              />
            </label>
            <label className="grid gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-dim">
                provider de données
              </span>
              <Select
                value={provider}
                onValueChange={(v) => setProvider(v as "okx" | "binance")}
              >
                <SelectTrigger className="h-9 font-mono text-[13px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="font-mono">
                  <SelectItem value="okx">OKX (recommandé)</SelectItem>
                  <SelectItem value="binance">Binance</SelectItem>
                </SelectContent>
              </Select>
            </label>
          </div>
          <div className="flex flex-col gap-2.5 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-dim">
              <AlertTriangle className="mt-0.5 size-3 shrink-0 text-warn" />
              <span>
                Capital virtuel paramétrable, garde-fous actifs (kill switch,
                perte journalière, drawdown). Le mode démo consomme les prix
                publics temps réel sans toucher à vos fonds.
              </span>
            </p>
            <Button
              className="shrink-0 gap-1.5 font-mono"
              onClick={handleActivate}
              disabled={busy}
            >
              <Power className="size-3.5" />
              {busy ? "activation…" : "activer le mode démo"}
            </Button>
          </div>
        </div>
      ) : (
        /* ---- État du compte démo ---- */
        <div className="divide-y divide-border/60">
          <div className="grid grid-cols-2 gap-3 px-3.5 py-3.5 sm:grid-cols-3 lg:grid-cols-6">
            {[
              ["capital initial", `${Number(account?.initialCapital ?? 0).toLocaleString()} USDT`],
              ["capital courant", `${Number(account?.currentCapital ?? 0).toLocaleString()} USDT`],
              ["pnl réalisé", `${(account?.realizedPnl ?? 0) >= 0 ? "+" : ""}${Number(account?.realizedPnl ?? 0).toFixed(2)}`],
              ["drawdown max", `${Number(account?.maxDrawdownPct ?? 0).toFixed(1)} %`],
              ["trades", String(account?.totalTrades ?? 0)],
              ["provider", (account?.provider ?? "okx").toUpperCase()],
            ].map(([k, v]) => (
              <div key={k} className="rounded border bg-muted/30 px-2.5 py-2">
                <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-dim">
                  {k}
                </p>
                <p
                  className={cn(
                    "mt-0.5 text-[13px] font-bold tabular-nums text-ink",
                    k === "pnl réalisé" &&
                      (account?.realizedPnl ?? 0) >= 0
                      ? "text-ok"
                      : k === "pnl réalisé"
                        ? "text-danger"
                        : "",
                  )}
                >
                  {v}
                </p>
              </div>
            ))}
          </div>

          {account?.autoStopTriggered && (
            <div className="flex items-center gap-2 bg-danger/[0.06] px-3.5 py-2.5 text-[11px] text-danger">
              <AlertTriangle className="size-3.5 shrink-0" />
              Kill switch déclenché : {account.autoStopReason ?? "garde-fou atteint"}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 px-3.5 py-3">
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5 font-mono text-[11px]"
              onClick={handleReset}
              disabled={busy}
            >
              <RotateCcw className={cn("size-3.5", busy && "animate-spin")} />
              réinitialiser
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5 font-mono text-[11px] text-danger hover:text-danger"
              onClick={handleDeactivate}
              disabled={busy}
            >
              <Power className="size-3.5" />
              désactiver
            </Button>
            <span className="ml-auto flex items-center gap-1.5 text-[11px] text-dim">
              <TestTube className="size-3 text-warn" />
              vos stratégies peuvent lancer un cycle démo depuis la page
              Stratégies
            </span>
            <Button asChild size="sm" variant="outline" className="gap-1.5 font-mono text-[11px]">
              <Link to="/dashboard/settings">
                <Settings2 className="size-3.5" />
                réglages fins
              </Link>
            </Button>
          </div>
        </div>
      )}
    </TermWindow>
  );
}
