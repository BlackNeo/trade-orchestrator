import { Pill, type PillTone } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { TermWindow } from "@/components/terminal/TermWindow";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { CONNECTORS, type Connector, type Provider, STRATEGIES, POSITIONS, ORDERS, BACKTESTS, NOTIFICATIONS } from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import { KeyRound, Plug, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const CONN_TONE: Record<Connector["status"], PillTone> = {
  connected: "ok",
  degraded: "warn",
  disconnected: "danger",
};

function ConnectorCard({
  c,
  onTest,
  onRemove,
}: {
  c: Connector;
  onTest: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="rounded-lg border bg-card p-4 transition-colors hover:border-ok/40">
      <div className="flex items-start justify-between gap-3">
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
        <Pill tone={CONN_TONE[c.status]} pulse={c.status === "connected"}>
          {c.status}
        </Pill>
      </div>
      <div className="mt-3 flex items-center gap-2 text-[11.5px] text-dim">
        <KeyRound className="size-3.5" />
        <span className="tabular-nums">api_key: {c.keyMasked}</span>
      </div>
      <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-dim">
        {c.permissions.map((p) => (
          <span
            key={p}
            className="rounded border border-border bg-muted px-1.5 py-0.5"
          >
            {p}
          </span>
        ))}
        <span className="ml-auto tabular-nums">{c.pingMs} ms</span>
      </div>
      <div className="mt-3 flex gap-2">
        <Button
          variant="outline"
          size="sm"
          className="flex-1 font-mono text-[11px]"
          onClick={onTest}
        >
          <RefreshCw className="size-3.5" />
          tester
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="flex-1 font-mono text-[11px]"
          onClick={onRemove}
        >
          <Trash2 className="size-3.5 text-danger" />
          retirer
        </Button>
      </div>
    </div>
  );
}

export function SettingsModule() {
  const [connectors, setConnectors] = useState(CONNECTORS);
  const [provider, setProvider] = useState<Provider>("okx");
  const [label, setLabel] = useState("");
  const [env, setEnv] = useState<"production" | "testnet">("testnet");
  const [dense, setDense] = useState(false);
  const [notifs, setNotifs] = useState({
    signals: true,
    orders: true,
    risk: true,
    digest: false,
  });

  const addConnector = (e: React.FormEvent) => {
    e.preventDefault();
    setConnectors((prev) => [
      ...prev,
      {
        id: `conn-${Date.now().toString(36)}`,
        provider,
        label: label || (provider === "okx" ? "Compte OKX" : "Compte Binance"),
        env,
        keyMasked: "••••••••",
        permissions: env === "testnet" ? ["Lecture"] : ["Lecture", "Exécution"],
        status: "connected",
        pingMs: Math.round(60 + Math.random() * 180),
        endpoint: env === "testnet" ? "wss://wspap.okx.com:8443" : provider === "okx" ? "wss://ws.okx.com:8443" : "wss://fstream.binance.com",
        uptimePct: 99.9,
      },
    ]);
    setLabel("");
    toast.success("Connecteur ajouté — vérifiez les permissions.");
  };

  const toggleNotif = (k: keyof typeof notifs) =>
    setNotifs((n) => ({ ...n, [k]: !n[k] }));

  return (
    <div className="fade-up space-y-8">
      <div>
        <p className="text-[11px] text-dim">préférences &amp; intégrations</p>
        <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
          Paramètres
        </h1>
      </div>

      {/* Connectors */}
      <div className="space-y-3">
        <SectionHeading
          marker="##"
          title="Connecteurs"
          right={
            <Dialog>
              <DialogTrigger asChild>
                <Button size="sm" className="gap-1.5 font-mono">
                  <Plus className="size-3.5" />
                  ajouter
                </Button>
              </DialogTrigger>
              <DialogContent className="font-mono">
                <DialogHeader>
                  <DialogTitle className="text-[15px]">
                    connecteur::add
                  </DialogTitle>
                  <DialogDescription>
                    Les clés API sont stockées chiffrées et utilisées
                    uniquement par les passerelles d&apos;exécution.
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={addConnector} className="grid gap-3 py-2">
                  <label className="grid gap-1.5 text-[11px] text-dim">
                    provider
                    <Select
                      value={provider}
                      onValueChange={(v) => setProvider(v as Provider)}
                    >
                      <SelectTrigger className="font-mono">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="font-mono">
                        <SelectItem value="okx">OKX</SelectItem>
                        <SelectItem value="binance">Binance</SelectItem>
                      </SelectContent>
                    </Select>
                  </label>
                  <label className="grid gap-1.5 text-[11px] text-dim">
                    libellé
                    <Input
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                      placeholder="Compte spot secondaire"
                      className="font-mono"
                    />
                  </label>
                  <label className="grid gap-1.5 text-[11px] text-dim">
                    environnement
                    <Select
                      value={env}
                      onValueChange={(v) =>
                        setEnv(v as "production" | "testnet")
                      }
                    >
                      <SelectTrigger className="font-mono">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="font-mono">
                        <SelectItem value="testnet">testnet</SelectItem>
                        <SelectItem value="production">production</SelectItem>
                      </SelectContent>
                    </Select>
                  </label>
                  <DialogFooter className="mt-2">
                    <Button type="submit" className="font-mono">
                      <Plug className="size-4" />
                      connecter
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          }
        />
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {connectors.map((c) => (
            <ConnectorCard
              key={c.id}
              c={c}
              onTest={() =>
                toast.success(
                  `${c.label} : réponse OK en ${c.pingMs} ms — permission lecture validée.`,
                )
              }
              onRemove={() => {
                setConnectors((prev) => prev.filter((x) => x.id !== c.id));
                toast.info(`${c.label} retiré.`);
              }}
            />
          ))}
        </div>
      </div>

      {/* Preferences */}
      <div className="space-y-3">
        <SectionHeading marker="##" title="Préférences" />
        <TermWindow title="prefs://affichage">
          <div className="divide-y divide-border/60">
            <div className="flex items-center justify-between gap-4 px-3.5 py-3">
              <div>
                <p className="text-[12.5px] font-semibold text-ink">
                  Devise de référence
                </p>
                <p className="text-[11px] text-dim">
                  Conversion des PnL et équités
                </p>
              </div>
              <Select defaultValue="usdt">
                <SelectTrigger className="w-36 font-mono">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="font-mono">
                  <SelectItem value="usdt">USDT</SelectItem>
                  <SelectItem value="eur">EUR</SelectItem>
                  <SelectItem value="usd">USD</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between gap-4 px-3.5 py-3">
              <div>
                <p className="text-[12.5px] font-semibold text-ink">
                  Fuseau horaire
                </p>
                <p className="text-[11px] text-dim">
                  Horodatage du journal et des graphiques
                </p>
              </div>
              <Select defaultValue="paris">
                <SelectTrigger className="w-36 font-mono">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="font-mono">
                  <SelectItem value="paris">Europe/Paris</SelectItem>
                  <SelectItem value="utc">UTC</SelectItem>
                  <SelectItem value="ny">America/New_York</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between gap-4 px-3.5 py-3">
              <div>
                <p className="text-[12.5px] font-semibold text-ink">
                  Mode dense
                </p>
                <p className="text-[11px] text-dim">
                  Réduit les espacements — plus de lignes par écran
                </p>
              </div>
              <Switch checked={dense} onCheckedChange={setDense} />
            </div>
            <div className="flex items-center justify-between gap-4 px-3.5 py-3">
              <div>
                <p className="text-[12.5px] font-semibold text-ink">
                  Interface
                </p>
                <p className="text-[11px] text-dim">
                  Thème terminal clair — papier off-white, accents vert/ambre
                </p>
              </div>
              <Pill tone="ok">terminal·light</Pill>
            </div>
          </div>
        </TermWindow>
      </div>

      {/* Notifications */}
      <div className="space-y-3">
        <SectionHeading marker="##" title="Notifications" />
        <TermWindow title="notify://regles">
          <div className="divide-y divide-border/60">
            {(
              [
                ["signals", "Signaux générés", "Chaque signal de stratégie"],
                ["orders", "Exécutions", "Ordres envoyés et remplis"],
                ["risk", "Alertes risque", "Seuils approchés, rejets, erreurs"],
                ["digest", "Résumé quotidien", "Bilan 17:00 UTC chaque jour"],
              ] as const
            ).map(([k, label, desc]) => (
              <div
                key={k}
                className="flex items-center justify-between gap-4 px-3.5 py-3"
              >
                <div>
                  <p className="text-[12.5px] font-semibold text-ink">
                    {label}
                  </p>
                  <p className="text-[11px] text-dim">{desc}</p>
                </div>
                <Switch
                  checked={notifs[k]}
                  onCheckedChange={() => toggleNotif(k)}
                />
              </div>
            ))}
          </div>
        </TermWindow>
      </div>

      {/* Danger zone */}
      <div className="space-y-3">
        <SectionHeading
          marker="##"
          title="Zone de danger"
          right={
            <span className="text-[10px] uppercase tracking-widest text-danger">
              actions irréversibles
            </span>
          }
        />
        <div
          className={cn(
            "rounded-lg border border-danger/30 bg-danger/[0.04] p-4",
          )}
        >
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="font-mono"
              onClick={() => {
                const payload = {
                  exportedAt: new Date().toISOString(),
                  strategies: STRATEGIES,
                  positions: POSITIONS,
                  orders: ORDERS,
                  backtests: BACKTESTS,
                  notifications: NOTIFICATIONS,
                  connectors,
                };
                const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `stratos-export-${new Date().toISOString().slice(0, 10)}.json`;
                a.click();
                URL.revokeObjectURL(url);
                toast.success("Export JSON téléchargé.");
              }}
            >
              exporter les données
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="font-mono"
              onClick={() => {
                localStorage.clear();
                toast.success("Simulation réinitialisée — cache local vidé.");
              }}
            >
              réinitialiser la simulation
            </Button>
          </div>
          <p className="mt-3 text-[11px] text-dim">
            STRATOS n&apos;est pas un conseil en investissement. Les stratégies
            sont exécutées à vos risques. Pensez à tester en paper trading
            avant tout déploiement en capital réel.
          </p>
        </div>
      </div>
    </div>
  );
}
