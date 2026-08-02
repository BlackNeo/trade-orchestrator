import { Pill, type PillTone } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Stat } from "@/components/terminal/Stat";
import { TermWindow } from "@/components/terminal/TermWindow";
import { Button } from "@/components/ui/button";
import { CONNECTORS } from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import { Plug, RefreshCw, Shield, Wifi } from "lucide-react";
import { toast } from "sonner";

const STATUS_TONE: Record<string, PillTone> = {
  connected: "ok",
  degraded: "warn",
  disconnected: "danger",
};

export function Providers() {
  const totalPing =
    CONNECTORS.filter((c) => c.status === "connected").reduce(
      (a, c) => a + c.pingMs,
      0,
    ) / CONNECTORS.filter((c) => c.status === "connected").length || 0;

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
        <Button size="sm" className="gap-1.5 font-mono" onClick={() => toast.info("Ouvrez Paramètres > Connecteurs pour ajouter un provider.")}>
          <Plug className="size-3.5" />
          ajouter un connecteur
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Connecteurs actifs"
          value={String(
            CONNECTORS.filter((c) => c.status === "connected").length,
          )}
          hint={`sur ${CONNECTORS.length} configurés`}
        />
        <Stat
          label="Latence moyenne"
          value={`${Math.round(totalPing)} ms`}
          hint="passerelles actives"
        />
        <Stat
          label="Uptime moyen"
          value="99.9 %"
          hint="dernières 24h"
        />
        <Stat
          label="Exécutions 24h"
          value="23"
          hint="ordres envoyés"
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {CONNECTORS.map((c) => (
          <TermWindow
            key={c.id}
            title={`${c.provider}://${c.env}`}
            accent={c.status === "connected" ? "green" : "amber"}
          >
            <div className="space-y-3 p-4">
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-bold uppercase text-ink">
                      {c.provider === "okx" ? "OKX" : "Binance"}
                    </span>
                    <Pill tone={c.env === "testnet" ? "warn" : "ink"}>
                      {c.env}
                    </Pill>
                  </div>
                  <p className="mt-0.5 text-[11.5px] text-dim">{c.label}</p>
                </div>
                <Pill
                  tone={STATUS_TONE[c.status]}
                  pulse={c.status === "connected"}
                >
                  {c.status}
                </Pill>
              </div>

              <div className="grid grid-cols-2 gap-3 text-[11px]">
                <div className="rounded bg-muted/60 px-2.5 py-2">
                  <p className="text-dim">Latence</p>
                  <p className="font-semibold tabular-nums text-ink">
                    {c.pingMs} ms
                  </p>
                </div>
                <div className="rounded bg-muted/60 px-2.5 py-2">
                  <p className="text-dim">Uptime</p>
                  <p className="font-semibold tabular-nums text-ink">
                    {c.uptimePct} %
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 text-[10.5px] text-dim">
                <Shield className="size-3" />
                <span>Clé : {c.keyMasked}</span>
              </div>
              <div className="flex items-center gap-1.5 text-[10.5px] text-dim">
                <Wifi className="size-3" />
                <span className="truncate">{c.endpoint}</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {c.permissions.map((p) => (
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
                  onClick={() =>
                    toast.success(
                      `${c.label} : connexion testée — réponse en ${c.pingMs} ms — permission lecture validée.`,
                    )
                  }
                >
                  <RefreshCw className="size-3" />
                  tester
                </Button>
              </div>
            </div>
          </TermWindow>
        ))}
      </div>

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
