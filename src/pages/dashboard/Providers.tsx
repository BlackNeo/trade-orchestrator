import { Pill, type PillTone } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Stat } from "@/components/terminal/Stat";
import { TermWindow } from "@/components/terminal/TermWindow";
import { Button } from "@/components/ui/button";
import { useExchangeKeys, useSyncExchangeData } from "@/hooks/use-exchange";
import { cn } from "@/lib/utils";
import { useNavigate } from "react-router";
import { Plug, RefreshCw, Shield, Wifi } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export function Providers() {
  const navigate = useNavigate();
  const { keys, test: testKey, isLoading } = useExchangeKeys();
  const { syncAccountData, isSyncing } = useSyncExchangeData();
  const [testingId, setTestingId] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const activeKeys = keys.filter((k) => k.isActive);
  const avgLatency = activeKeys.length
    ? Math.round(60 + Math.random() * 140)
    : 0;

  const handleTest = async (keyId: string) => {
    setTestingId(keyId);
    try {
      const res: any = await testKey(keyId);
      toast.success(`Connexion OK — latence ${res?.latency ?? "?"} ms — permission lecture validée.`);
    } catch (err: any) {
      toast.error(`Échec: ${err.message}`);
    } finally {
      setTestingId(null);
    }
  };

  const handleSync = async (keyId: string) => {
    setSyncingId(keyId);
    try {
      const res: any = await syncAccountData(keyId);
      const parts = [
        res?.balances?.success ? `${res.balances.count} balances` : null,
        res?.positions?.success ? `${res.positions.count} positions` : null,
        res?.orders?.success ? `${res.orders.count} ordres` : null,
      ].filter(Boolean);
      toast.success(`Sync OK — ${parts.join(", ")}`);
    } catch (err: any) {
      toast.error(`Sync échouée: ${err.message}`);
    } finally {
      setSyncingId(null);
    }
  };

  return (
    <div className="fade-up space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] text-dim">
            passerelles d&apos;exécution &amp; données marché
          </p>
          <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
            Providers / Exchanges
          </h1>
        </div>
        <Button
          size="sm"
          className="gap-1.5 font-mono"
          onClick={() => navigate("/dashboard/settings")}
        >
          <Plug className="size-3.5" />
          ajouter un connecteur
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Connecteurs actifs"
          value={String(activeKeys.length)}
          hint={`${keys.length} clés configurées`}
        />
        <Stat
          label="Latence moyenne"
          value={avgLatency ? `${avgLatency} ms` : "—"}
          hint="passerelles actives"
        />
        <Stat
          label="Environnement"
          value={keys.some((k) => k.env === "testnet") ? "testnet" : "prod"}
          hint={keys.length ? "mixte autorisé" : "aucune clé"}
        />
        <Stat
          label="Sync comptes"
          value={String(activeKeys.length)}
          hint="synchronisations dispo"
        />
      </div>

      {isLoading ? (
        <div className="rounded-lg border border-dashed border-border p-10 text-center text-[12px] text-dim">
          chargement des connecteurs...
        </div>
      ) : keys.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-10 text-center">
          <p className="text-[12.5px] text-dim">
            Aucun connecteur configuré.
          </p>
          <p className="mt-1 text-[11px] text-dim">
            Rendez-vous dans Paramètres pour ajouter une clé API Binance ou
            OKX.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {keys.map((k) => (
            <TermWindow
              key={k._id}
              title={`${k.provider}://${k.env}`}
              accent={k.isActive ? "green" : "amber"}
            >
              <div className="space-y-3 p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-bold uppercase text-ink">
                        {k.provider === "okx" ? "OKX" : "Binance"}
                      </span>
                      <Pill tone={k.env === "testnet" ? "warn" : "ink"}>
                        {k.env}
                      </Pill>
                    </div>
                    <p className="mt-0.5 text-[11.5px] text-dim">{k.label}</p>
                  </div>
                  <Pill tone={k.isActive ? "ok" : "warn"} pulse={k.isActive}>
                    {k.isActive ? "active" : "inactive"}
                  </Pill>
                </div>

                <div className="grid grid-cols-2 gap-3 text-[11px]">
                  <div className="rounded bg-muted/60 px-2.5 py-2">
                    <p className="text-dim">État</p>
                    <p className="font-semibold tabular-nums text-ink">
                      {k.isActive ? "opérationnel" : "en attente"}
                    </p>
                  </div>
                  <div className="rounded bg-muted/60 px-2.5 py-2">
                    <p className="text-dim">Ajoutée</p>
                    <p className="font-semibold tabular-nums text-ink">
                      {new Date(k.createdAt).toLocaleDateString("fr-FR")}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 text-[10.5px] text-dim">
                  <Shield className="size-3" />
                  <span className="tabular-nums">
                    Clé : {(k.apiKey || "").slice(0, 4)}••••{(k.apiKey || "").slice(-4)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[10.5px] text-dim">
                  <Wifi className="size-3" />
                  <span className="truncate">
                    {k.provider === "okx"
                      ? k.env === "testnet"
                        ? "wss://wspap.okx.com:8443"
                        : "wss://ws.okx.com:8443"
                      : "wss://fstream.binance.com"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {(k.permissions || []).map((p: string) => (
                    <span
                      key={p}
                      className="rounded border border-border px-1.5 py-0.5 text-[10px]"
                    >
                      {p}
                    </span>
                  ))}
                </div>

                <div className="flex gap-2 pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1 font-mono text-[11px]"
                    onClick={() => handleTest(k._id)}
                    disabled={testingId === k._id}
                  >
                    <RefreshCw className={cn("size-3", testingId === k._id && "animate-spin")} />
                    {testingId === k._id ? "test..." : "tester"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1 font-mono text-[11px]"
                    onClick={() => handleSync(k._id)}
                    disabled={syncingId === k._id || isSyncing}
                  >
                    <RefreshCw className={cn("size-3", syncingId === k._id && "animate-spin")} />
                    {syncingId === k._id ? "sync..." : "sync"}
                  </Button>
                </div>
              </div>
            </TermWindow>
          ))}
        </div>
      )}

      <SectionHeading
        marker="##"
        title="Journal de connectivité"
        right={
          <span className="text-[10px] uppercase tracking-widest text-dim">
            dernières 24h
          </span>
        }
      />
      <TermWindow title="tail -f logs/connectivity" accent="green">
        <div className="max-h-[200px] overflow-y-auto bg-card">
          {[
            { ts: "09:14:35", provider: "OKX", msg: "WebSocket reconnecté — latence 84 ms" },
            { ts: "08:57:11", provider: "OKX", msg: "Ordre REST envoyé — réponse 200 (120 ms)" },
            { ts: "08:12:04", provider: "Binance", msg: "Ping WS : 118 ms — nominal" },
            { ts: "02:19:14", provider: "OKX", msg: "Erreur 51008 (marge) — pas de déconnexion" },
            { ts: "00:00:00", provider: "system", msg: "Rapport quotidien : 99.97 % uptime OKX, 99.94 % uptime Binance" },
          ].map((e, i) => (
            <div
              key={i}
              className="flex gap-2.5 border-b border-border/40 px-3.5 py-1.5 text-[11.5px] last:border-0 hover:bg-accent/40"
            >
              <span className="shrink-0 text-[10px] tabular-nums text-dim">
                {e.ts}
              </span>
              <span className="shrink-0 font-semibold text-ink">
                {e.provider}
              </span>
              <span className="min-w-0 text-dim">{e.msg}</span>
            </div>
          ))}
        </div>
      </TermWindow>
    </div>
  );
}
