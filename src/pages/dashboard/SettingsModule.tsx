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
import { useExchangeKeys, useSyncExchangeData } from "@/hooks/use-exchange";
import { useSettings } from "@/hooks/use-business";
import { useDemoAccount } from "@/hooks/use-demo";
import { useTheme } from "@/components/theme-provider";
import { type Provider, STRATEGIES, POSITIONS, ORDERS, BACKTESTS, NOTIFICATIONS } from "@/lib/trading-data";
import { cn } from "@/lib/utils";
import { KeyRound, Plug, Plus, RefreshCw, Save, Trash2, TestTube, RotateCcw, AlertTriangle, Sun, Moon, Monitor } from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";

function ConnectorCard({
  k,
  onTest,
  onRemove,
  onSync,
  isTesting,
  isSyncing,
}: {
  k: any;
  onTest: () => void;
  onRemove: () => void;
  onSync: () => void;
  isTesting: boolean;
  isSyncing: boolean;
}) {
  const maskedKey = (k.apiKey || "").slice(0, 4) + "••••" + (k.apiKey || "").slice(-4);
  return (
    <div className="rounded-lg border bg-card p-4 transition-colors hover:border-ok/40">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-bold uppercase text-ink">
              {k.provider === "okx" ? "OKX" : "Binance"}
            </span>
            <Pill tone={k.env === "testnet" ? "warn" : "ink"}>{k.env}</Pill>
          </div>
          <p className="mt-0.5 text-[11.5px] text-dim">{k.label}</p>
        </div>
        <Pill tone={k.isActive ? "ok" : "warn"} pulse={k.isActive}>{k.isActive ? "active" : "inactive"}</Pill>
      </div>
      <div className="mt-3 flex items-center gap-2 text-[11.5px] text-dim">
        <KeyRound className="size-3.5" />
        <span className="tabular-nums">api_key: {maskedKey}</span>
      </div>
      <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-dim">
        {(k.permissions || []).map((p: string) => (
          <span key={p} className="rounded border border-border bg-muted px-1.5 py-0.5">{p}</span>
        ))}
        <span className="ml-auto tabular-nums">{new Date(k.createdAt).toLocaleDateString("fr-FR")}</span>
      </div>
      <div className="mt-3 flex gap-2">
        <Button variant="outline" size="sm" className="flex-1 font-mono text-[11px]" onClick={onTest} disabled={isTesting}>
          <RefreshCw className={cn("size-3.5", isTesting && "animate-spin")} />
          {isTesting ? "test..." : "tester"}
        </Button>
        <Button variant="outline" size="sm" className="flex-1 font-mono text-[11px]" onClick={onSync} disabled={isSyncing}>
          <RefreshCw className={cn("size-3.5", isSyncing && "animate-spin")} />
          {isSyncing ? "sync..." : "synchroniser"}
        </Button>
        <Button variant="outline" size="sm" className="flex-1 font-mono text-[11px]" onClick={onRemove}>
          <Trash2 className="size-3.5 text-danger" />
          retirer
        </Button>
      </div>
    </div>
  );
}

export function SettingsModule() {
  const { keys, add, remove, test: testKey } = useExchangeKeys();
  const { syncAccountData, isSyncing } = useSyncExchangeData();
  const { settings, update: updateSettings } = useSettings();
  const { account: demoAccount, isActive: isDemoActive, activateDemo, deactivateDemo, resetDemo } = useDemoAccount();
  const { theme, resolved, setTheme } = useTheme();

  // Demo state
  const [demoCapital, setDemoCapital] = useState(String(demoAccount?.initialCapital ?? 50000));
  const [demoDrawdown, setDemoDrawdown] = useState(String(demoAccount?.maxDrawdownPct ?? 20));
  const [demoDailyLoss, setDemoDailyLoss] = useState(String(demoAccount?.dailyLossLimit ?? 5));
  const [demoProvider, setDemoProvider] = useState<Provider>(demoAccount?.provider ?? "okx");
  const [togglingDemo, setTogglingDemo] = useState(false);
  const [resettingDemo, setResettingDemo] = useState(false);

  // Form state
  const [provider, setProvider] = useState<Provider>("okx");
  const [label, setLabel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [env, setEnv] = useState<"production" | "testnet">("testnet");
  const [testingId, setTestingId] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  // Settings state (with defaults from DB or local)
  const [currency, setCurrency] = useState(settings?.currency ?? "USD");
  const [timezone, setTimezone] = useState(settings?.timezone ?? "Europe/Paris");
  const [dense, setDense] = useState(settings?.denseMode ?? false);
  const [refreshInterval, setRefreshInterval] = useState(String(settings?.refreshInterval ?? 30));
  const [paperMode, setPaperMode] = useState(settings?.paperMode ?? true);
  const [notifs, setNotifs] = useState({
    signals: settings?.notifConfig?.signals ?? true,
    orders: settings?.notifConfig?.orders ?? true,
    risk: settings?.notifConfig?.risk ?? true,
    digest: settings?.notifConfig?.digest ?? false,
  });

  // Risk config
  const [riskConfig, setRiskConfig] = useState({
    dailyLossLimit: settings?.riskConfig?.dailyLossLimit ?? "-3.0%",
    maxDrawdown: settings?.riskConfig?.maxDrawdown ?? "-12%",
    maxExposure: settings?.riskConfig?.maxExposure ?? "25%",
    maxLeverage: settings?.riskConfig?.maxLeverage ?? "5x",
    maxPositionSize: settings?.riskConfig?.maxPositionSize ?? "2.5%",
  });

  // Strategy defaults
  const [defaultCapital, setDefaultCapital] = useState(String(settings?.defaultStrategyParams?.capital ?? 10000));
  const [defaultLeverage, setDefaultLeverage] = useState(String(settings?.defaultStrategyParams?.leverage ?? 3));
  const [defaultTimeframe, setDefaultTimeframe] = useState(settings?.defaultStrategyParams?.timeframe ?? "1h");

  const saveSettings = useCallback(async () => {
    try {
      await updateSettings({
        currency,
        timezone,
        denseMode: dense,
        refreshInterval: parseInt(refreshInterval),
        paperMode,
        notifConfig: notifs,
        riskConfig,
        defaultStrategyParams: {
          capital: parseInt(defaultCapital),
          leverage: parseInt(defaultLeverage),
          timeframe: defaultTimeframe,
        },
      });
      toast.success("Paramètres sauvegardés.");
    } catch (err: any) {
      toast.error(`Erreur: ${err.message}`);
    }
  }, [currency, timezone, dense, refreshInterval, paperMode, notifs, riskConfig, defaultCapital, defaultLeverage, defaultTimeframe, updateSettings]);

  const addConnector = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKey.trim() || !apiSecret.trim()) {
      toast.error("API Key et API Secret sont requis.");
      return;
    }
    try {
      await add({
        provider,
        label: label.trim() || (provider === "okx" ? "Compte OKX" : "Compte Binance"),
        apiKey: apiKey.trim(),
        apiSecret: apiSecret.trim(),
        passphrase: provider === "okx" ? passphrase.trim() || undefined : undefined,
        env,
      });
      setLabel(""); setApiKey(""); setApiSecret(""); setPassphrase("");
      toast.success("Clé API enregistrée — testez la connexion puis synchronisez.");
    } catch (err: any) {
      toast.error(`Erreur: ${err.message}`);
    }
  };

  const handleTest = async (keyId: string) => {
    setTestingId(keyId);
    try {
      const res: any = await testKey(keyId);
      toast.success(`Connexion OK — latence ${res?.latency ?? "?"} ms`);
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

  const toggleNotif = (k: keyof typeof notifs) => setNotifs((n) => ({ ...n, [k]: !n[k] }));

  const toggleDemo = async () => {
    setTogglingDemo(true);
    try {
      if (isDemoActive) {
        await deactivateDemo();
        toast.success("Mode démo désactivé.");
      } else {
        await activateDemo({
          initialCapital: Number(demoCapital) || 50000,
          maxDrawdownPct: Number(demoDrawdown) || 20,
          dailyLossLimit: Number(demoDailyLoss) || 5,
          provider: demoProvider,
        });
        toast.success("Mode démo activé — capital virtuel: " + Number(demoCapital).toLocaleString() + " USDT · " + demoProvider.toUpperCase());
      }
    } catch (err: any) {
      toast.error(`Erreur: ${err.message}`);
    } finally {
      setTogglingDemo(false);
    }
  };

  const handleResetDemo = async () => {
    setResettingDemo(true);
    try {
      await resetDemo();
      toast.success("Compte démo réinitialisé.");
    } catch (err: any) {
      toast.error(`Erreur: ${err.message}`);
    } finally {
      setResettingDemo(false);
    }
  };

  return (
    <div className="fade-up space-y-8">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-[11px] text-dim">préférences &amp; intégrations</p>
          <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">Paramètres</h1>
        </div>
        <Button size="sm" className="gap-1.5 font-mono" onClick={saveSettings}>
          <Save className="size-3.5" />
          sauvegarder
        </Button>
      </div>

      {/* Connectors */}
      <div className="space-y-3">
        <SectionHeading marker="##" title="Connecteurs" right={
          <Dialog>
            <DialogTrigger asChild>
              <Button size="sm" className="gap-1.5 font-mono"><Plus className="size-3.5" />ajouter</Button>
            </DialogTrigger>
            <DialogContent className="font-mono">
              <DialogHeader>
                <DialogTitle className="text-[15px]">connecteur::add</DialogTitle>
                <DialogDescription>Les clés API sont stockées dans votre workspace Convex.</DialogDescription>
              </DialogHeader>
              <form onSubmit={addConnector} className="grid gap-4 py-2">
                <label className="grid gap-1.5 text-[11px] text-dim">
                  <span className="font-mono uppercase tracking-wider">provider</span>
                  <Select value={provider} onValueChange={(v) => setProvider(v as Provider)}>
                    <SelectTrigger className="h-11 w-full font-mono"><SelectValue /></SelectTrigger>
                    <SelectContent className="font-mono">
                      <SelectItem value="okx">OKX</SelectItem>
                      <SelectItem value="binance">Binance</SelectItem>
                    </SelectContent>
                  </Select>
                </label>
                <label className="grid gap-1.5 text-[11px] text-dim">
                  <span className="font-mono uppercase tracking-wider">libellé</span>
                  <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Compte spot secondaire" className="h-11 w-full font-mono" />
                </label>
                <label className="grid gap-1.5 text-[11px] text-dim">
                  <span className="font-mono uppercase tracking-wider">API Key</span>
                  <Input value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="Votre API Key" className="h-11 w-full font-mono" autoComplete="off" spellCheck={false} required />
                </label>
                <label className="grid gap-1.5 text-[11px] text-dim">
                  <span className="font-mono uppercase tracking-wider">API Secret</span>
                  <Input type="password" value={apiSecret} onChange={(e) => setApiSecret(e.target.value)} placeholder="Votre API Secret" className="h-11 w-full font-mono" autoComplete="off" required />
                </label>
                {provider === "okx" && (
                  <label className="grid gap-1.5 text-[11px] text-dim">
                    <span className="font-mono uppercase tracking-wider">Passphrase (OKX)</span>
                    <Input type="password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} placeholder="Passphrase OKX" className="h-11 w-full font-mono" autoComplete="off" required />
                  </label>
                )}
                <label className="grid gap-1.5 text-[11px] text-dim">
                  <span className="font-mono uppercase tracking-wider">environnement</span>
                  <Select value={env} onValueChange={(v) => setEnv(v as "production" | "testnet")}>
                    <SelectTrigger className="h-11 w-full font-mono"><SelectValue /></SelectTrigger>
                    <SelectContent className="font-mono">
                      <SelectItem value="testnet">testnet</SelectItem>
                      <SelectItem value="production">production</SelectItem>
                    </SelectContent>
                  </Select>
                </label>
                <DialogFooter className="mt-2">
                  <Button type="submit" className="h-11 w-full font-mono"><Plug className="size-4" />connecter</Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        } />
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {keys.length === 0 ? (
            <div className="col-span-full rounded-lg border border-dashed border-border p-10 text-center">
              <p className="text-[12.5px] text-dim">Aucune clé API configurée.</p>
              <p className="mt-1 text-[11px] text-dim">Ajoutez une clé Binance ou OKX pour connecter vos données réelles.</p>
            </div>
          ) : (
            keys.map((k) => (
              <ConnectorCard key={k._id} k={k} isTesting={testingId === k._id} isSyncing={syncingId === k._id || isSyncing}
                onTest={() => handleTest(k._id)} onSync={() => handleSync(k._id)} onRemove={() => remove(k._id).then(() => toast.info("Clé supprimée."))} />
            ))
          )}
        </div>
      </div>

      {/* Paper / Live Mode */}
      <div className="space-y-3">
        <SectionHeading marker="##" title="Mode d&apos;exécution" />
        <TermWindow title="mode://paper-live">
          <div className="divide-y divide-border/60">
            <div className="flex items-center justify-between gap-4 px-3.5 py-3">
              <div>
                <p className="text-[12.5px] font-semibold text-ink">Mode paper trading</p>
                <p className="text-[11px] text-dim">Les ordres sont simulés sans toucher vos fonds réels</p>
              </div>
              <div className="flex items-center gap-2">
                <Pill tone={paperMode ? "ok" : "danger"}>{paperMode ? "PAPER" : "LIVE"}</Pill>
                <Switch checked={!paperMode} onCheckedChange={(v) => setPaperMode(!v)} />
              </div>
            </div>
          </div>
          <div className="border-t bg-muted/40 px-3.5 py-2.5 text-[11px] text-dim">
            Recommandé : commencez en paper trading avant de basculer en live.
          </div>
        </TermWindow>
      </div>

      {/* Demo Mode */}
      <div className="space-y-3">
        <SectionHeading marker="##" title="Mode démo" right={
          <Pill tone={isDemoActive ? "warn" : "muted"}>{isDemoActive ? "actif" : "inactif"}</Pill>
        } />
        <TermWindow title="demo://simulation">
          <div className="divide-y divide-border/60">
            <div className="flex items-center justify-between gap-4 px-3.5 py-3">
              <div>
                <p className="text-[12.5px] font-semibold text-ink">Activer le mode démo</p>
                <p className="text-[11px] text-dim">Simule des trades avec un capital virtuel — aucune interaction avec vos fonds réels</p>
              </div>
              <div className="flex items-center gap-2">
                <Pill tone={isDemoActive ? "ok" : "muted"}>{isDemoActive ? "DEMO" : "OFF"}</Pill>
                <Switch checked={isDemoActive} onCheckedChange={toggleDemo} disabled={togglingDemo} />
              </div>
            </div>
            <div className="flex items-center justify-between gap-4 px-3.5 py-3">
              <div>
                <p className="text-[12.5px] font-semibold text-ink">Provider de données</p>
                <p className="text-[11px] text-dim">Source des prix marché simulés (OKX recommandé)</p>
              </div>
              <Select value={demoProvider} onValueChange={(v) => setDemoProvider(v as Provider)} disabled={isDemoActive}>
                <SelectTrigger className="w-28 font-mono"><SelectValue /></SelectTrigger>
                <SelectContent className="font-mono">
                  <SelectItem value="okx">OKX</SelectItem>
                  <SelectItem value="binance">Binance</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between gap-4 px-3.5 py-3">
              <div>
                <p className="text-[12.5px] font-semibold text-ink">Capital initial</p>
                <p className="text-[11px] text-dim">Bankroll virtuelle de départ (USDT)</p>
              </div>
              <Input value={demoCapital} onChange={(e) => setDemoCapital(e.target.value)} inputMode="numeric" className="h-9 w-32 font-mono text-[13px] text-right tabular-nums" disabled={isDemoActive} />
            </div>
            <div className="flex items-center justify-between gap-4 px-3.5 py-3">
              <div>
                <p className="text-[12.5px] font-semibold text-ink">Drawdown max</p>
                <p className="text-[11px] text-dim">Arrêt auto si perte cumulée atteinte (%)</p>
              </div>
              <Input value={demoDrawdown} onChange={(e) => setDemoDrawdown(e.target.value)} inputMode="numeric" className="h-9 w-32 font-mono text-[13px] text-right tabular-nums" disabled={isDemoActive} />
            </div>
            <div className="flex items-center justify-between gap-4 px-3.5 py-3">
              <div>
                <p className="text-[12.5px] font-semibold text-ink">Perte journalière max</p>
                <p className="text-[11px] text-dim">Limite de perte par jour (%)</p>
              </div>
              <Input value={demoDailyLoss} onChange={(e) => setDemoDailyLoss(e.target.value)} inputMode="numeric" className="h-9 w-32 font-mono text-[13px] text-right tabular-nums" disabled={isDemoActive} />
            </div>
            {demoAccount && isDemoActive && (
              <div className="px-3.5 py-3">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-dim">État du compte démo</p>
                <div className="grid grid-cols-2 gap-3 text-[11.5px]">
                  <div className="flex justify-between"><span className="text-dim">Capital initial</span><span className="font-semibold tabular-nums text-ink">{Number(demoAccount.initialCapital).toLocaleString()} USDT</span></div>
                  <div className="flex justify-between"><span className="text-dim">Capital courant</span><span className="font-semibold tabular-nums text-ink">{Number(demoAccount.currentCapital).toLocaleString()} USDT</span></div>
                  <div className="flex justify-between"><span className="text-dim">PnL réalisé</span><span className={cn("font-semibold tabular-nums", (demoAccount.realizedPnl ?? 0) >= 0 ? "text-ok" : "text-danger")}>{(demoAccount.realizedPnl ?? 0) >= 0 ? "+" : ""}{Number(demoAccount.realizedPnl ?? 0).toFixed(2)} USDT</span></div>
                  <div className="flex justify-between"><span className="text-dim">Drawdown max</span><span className="font-semibold tabular-nums text-danger">{Number(demoAccount.maxDrawdownPct).toFixed(1)}%</span></div>
                </div>
              </div>
            )}
          </div>
          <div className="flex items-center justify-between border-t bg-muted/40 px-3.5 py-2.5">
            <p className="text-[11px] text-dim">
              <TestTube className="mr-1 inline size-3" />
              Le mode démo utilise les données marché réelles mais aucun ordre n&apos;est envoyé.
            </p>
            {isDemoActive && (
              <Button variant="outline" size="sm" className="gap-1.5 font-mono text-[11px]" onClick={handleResetDemo} disabled={resettingDemo}>
                <RotateCcw className={cn("size-3.5", resettingDemo && "animate-spin")} />
                reset
              </Button>
            )}
          </div>
        </TermWindow>
        {!isDemoActive && (
          <div className="rounded-lg border border-warn/30 bg-warn/[0.04] px-3.5 py-2.5 text-[11px] text-dim">
            <AlertTriangle className="mr-1 inline size-3 text-warn" />
            Activez le mode démo pour tester vos stratégies sans risque avant de passer en live.
          </div>
        )}
      </div>

      {/* Risk Config */}
      <div className="space-y-3">
        <SectionHeading marker="##" title="Paramètres de risque" />
        <TermWindow title="risk://config">
          <div className="divide-y divide-border/60">
            {([
              ["dailyLossLimit", "Perte journalière max", riskConfig.dailyLossLimit, (v: string) => setRiskConfig((r) => ({ ...r, dailyLossLimit: v }))],
              ["maxDrawdown", "Drawdown max", riskConfig.maxDrawdown, (v: string) => setRiskConfig((r) => ({ ...r, maxDrawdown: v }))],
              ["maxExposure", "Exposition totale max", riskConfig.maxExposure, (v: string) => setRiskConfig((r) => ({ ...r, maxExposure: v }))],
              ["maxLeverage", "Levier max", riskConfig.maxLeverage, (v: string) => setRiskConfig((r) => ({ ...r, maxLeverage: v }))],
              ["maxPositionSize", "Taille max par position", riskConfig.maxPositionSize, (v: string) => setRiskConfig((r) => ({ ...r, maxPositionSize: v }))],
            ] as const).map(([key, label, value, setter]) => (
              <div key={key} className="flex items-center justify-between gap-4 px-3.5 py-3">
                <div>
                  <p className="text-[12.5px] font-semibold text-ink">{label}</p>
                </div>
                <Input value={value} onChange={(e) => setter(e.target.value)} className="h-9 w-32 font-mono text-[13px] text-right tabular-nums" />
              </div>
            ))}
          </div>
        </TermWindow>
      </div>

      {/* Strategy Defaults */}
      <div className="space-y-3">
        <SectionHeading marker="##" title="Paramètres par défaut des stratégies" />
        <TermWindow title="strategy://defaults">
          <div className="divide-y divide-border/60">
            <div className="flex items-center justify-between gap-4 px-3.5 py-3">
              <div>
                <p className="text-[12.5px] font-semibold text-ink">Capital par défaut</p>
                <p className="text-[11px] text-dim">Alloué à chaque nouvelle stratégie</p>
              </div>
              <Input value={defaultCapital} onChange={(e) => setDefaultCapital(e.target.value)} inputMode="numeric" className="h-9 w-32 font-mono text-[13px] text-right tabular-nums" />
            </div>
            <div className="flex items-center justify-between gap-4 px-3.5 py-3">
              <div>
                <p className="text-[12.5px] font-semibold text-ink">Levier par défaut</p>
                <p className="text-[11px] text-dim">Appliqué aux nouvelles positions</p>
              </div>
              <Input value={defaultLeverage} onChange={(e) => setDefaultLeverage(e.target.value)} inputMode="numeric" className="h-9 w-32 font-mono text-[13px] text-right tabular-nums" />
            </div>
            <div className="flex items-center justify-between gap-4 px-3.5 py-3">
              <div>
                <p className="text-[12.5px] font-semibold text-ink">Timeframe par défaut</p>
                <p className="text-[11px] text-dim">Intervalle de analyse par défaut</p>
              </div>
              <Select value={defaultTimeframe} onValueChange={setDefaultTimeframe}>
                <SelectTrigger className="w-28 font-mono"><SelectValue /></SelectTrigger>
                <SelectContent className="font-mono">
                  <SelectItem value="5m">5m</SelectItem>
                  <SelectItem value="15m">15m</SelectItem>
                  <SelectItem value="30m">30m</SelectItem>
                  <SelectItem value="1h">1h</SelectItem>
                  <SelectItem value="4h">4h</SelectItem>
                  <SelectItem value="1d">1d</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </TermWindow>
      </div>

      {/* Display Preferences */}
      <div className="space-y-3">
        <SectionHeading marker="##" title="Préférences d&apos;affichage" />
        <TermWindow title="prefs://affichage">
          <div className="divide-y divide-border/60">
            <div className="flex items-center justify-between gap-4 px-3.5 py-3">
              <div>
                <p className="text-[12.5px] font-semibold text-ink">Devise de référence</p>
                <p className="text-[11px] text-dim">Conversion des PnL et équités</p>
              </div>
              <Select value={currency} onValueChange={setCurrency}>
                <SelectTrigger className="w-36 font-mono"><SelectValue /></SelectTrigger>
                <SelectContent className="font-mono">
                  <SelectItem value="USD">USD</SelectItem>
                  <SelectItem value="USDT">USDT</SelectItem>
                  <SelectItem value="EUR">EUR</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between gap-4 px-3.5 py-3">
              <div>
                <p className="text-[12.5px] font-semibold text-ink">Fuseau horaire</p>
                <p className="text-[11px] text-dim">Horodatage du journal et des graphiques</p>
              </div>
              <Select value={timezone} onValueChange={setTimezone}>
                <SelectTrigger className="w-36 font-mono"><SelectValue /></SelectTrigger>
                <SelectContent className="font-mono">
                  <SelectItem value="Europe/Paris">Europe/Paris</SelectItem>
                  <SelectItem value="UTC">UTC</SelectItem>
                  <SelectItem value="America/New_York">America/New_York</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between gap-4 px-3.5 py-3">
              <div>
                <p className="text-[12.5px] font-semibold text-ink">Fréquence de refresh</p>
                <p className="text-[11px] text-dim">Intervalle de rafraîchissement des données</p>
              </div>
              <Select value={refreshInterval} onValueChange={setRefreshInterval}>
                <SelectTrigger className="w-36 font-mono"><SelectValue /></SelectTrigger>
                <SelectContent className="font-mono">
                  <SelectItem value="10">10 secondes</SelectItem>
                  <SelectItem value="30">30 secondes</SelectItem>
                  <SelectItem value="60">1 minute</SelectItem>
                  <SelectItem value="300">5 minutes</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between gap-4 px-3.5 py-3">
              <div>
                <p className="text-[12.5px] font-semibold text-ink">Mode dense</p>
                <p className="text-[11px] text-dim">Réduit les espacements — plus de lignes par écran</p>
              </div>
              <Switch checked={dense} onCheckedChange={setDense} />
            </div>
            <div className="flex items-center justify-between gap-4 px-3.5 py-3">
              <div>
                <p className="text-[12.5px] font-semibold text-ink">Thème</p>
                <p className="text-[11px] text-dim">Clair, sombre ou automatique selon le système</p>
              </div>
              <div className="flex gap-1 rounded-lg border bg-muted/50 p-0.5">
                <Button
                  variant={theme === "light" ? "default" : "ghost"}
                  size="icon-sm"
                  onClick={() => setTheme("light")}
                  title="Thème clair"
                  className="size-7"
                >
                  <Sun className="size-3.5" />
                </Button>
                <Button
                  variant={theme === "dark" ? "default" : "ghost"}
                  size="icon-sm"
                  onClick={() => setTheme("dark")}
                  title="Thème sombre"
                  className="size-7"
                >
                  <Moon className="size-3.5" />
                </Button>
                <Button
                  variant={theme === "system" ? "default" : "ghost"}
                  size="icon-sm"
                  onClick={() => setTheme("system")}
                  title="Suivre le système"
                  className="size-7"
                >
                  <Monitor className="size-3.5" />
                </Button>
              </div>
            </div>
            <div className="flex items-center justify-between gap-4 px-3.5 py-3">
              <div>
                <p className="text-[12.5px] font-semibold text-ink">Interface</p>
                <p className="text-[11px] text-dim">Thème terminal — papier off-white / dark ink, accents vert/ambre</p>
              </div>
              <Pill tone="ok">terminal·{resolved === "dark" ? "dark" : "light"}</Pill>
            </div>
          </div>
        </TermWindow>
      </div>

      {/* Notification Config */}
      <div className="space-y-3">
        <SectionHeading marker="##" title="Notifications" />
        <TermWindow title="notify://regles">
          <div className="divide-y divide-border/60">
            {([
              ["signals", "Signaux générés", "Chaque signal de stratégie"],
              ["orders", "Exécutions", "Ordres envoyés et remplis"],
              ["risk", "Alertes risque", "Seuils approchés, rejets, erreurs"],
              ["digest", "Résumé quotidien", "Bilan 17:00 UTC chaque jour"],
            ] as const).map(([k, lbl, desc]) => (
              <div key={k} className="flex items-center justify-between gap-4 px-3.5 py-3">
                <div>
                  <p className="text-[12.5px] font-semibold text-ink">{lbl}</p>
                  <p className="text-[11px] text-dim">{desc}</p>
                </div>
                <Switch checked={notifs[k]} onCheckedChange={() => toggleNotif(k)} />
              </div>
            ))}
          </div>
        </TermWindow>
      </div>

      {/* Danger Zone */}
      <div className="space-y-3">
        <SectionHeading marker="##" title="Zone de danger" right={<span className="text-[10px] uppercase tracking-widest text-danger">actions irréversibles</span>} />
        <div className="rounded-lg border border-danger/30 bg-danger/[0.04] p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" className="font-mono" onClick={() => {
              const payload = { exportedAt: new Date().toISOString(), strategies: STRATEGIES, positions: POSITIONS, orders: ORDERS, backtests: BACKTESTS, notifications: NOTIFICATIONS, keys: keys.map((k) => ({ provider: k.provider, label: k.label, env: k.env })) };
              const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a"); a.href = url; a.download = `stratos-export-${new Date().toISOString().slice(0, 10)}.json`; a.click(); URL.revokeObjectURL(url);
              toast.success("Export JSON téléchargé.");
            }}>exporter les données</Button>
            <Button variant="outline" size="sm" className="font-mono" onClick={() => { localStorage.clear(); toast.success("Cache local vidé."); }}>
              vider le cache local
            </Button>
          </div>
          <p className="mt-3 text-[11px] text-dim">
            TradeYogi n&apos;est pas un conseil en investissement. Les stratégies sont exécutées à vos risques. Pensez à tester en paper trading avant tout déploiement en capital réel.
          </p>
        </div>
      </div>
    </div>
  );
}
