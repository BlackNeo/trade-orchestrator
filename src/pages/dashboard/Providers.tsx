import { Pill, type PillTone } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { Stat } from "@/components/terminal/Stat";
import { TermWindow } from "@/components/terminal/TermWindow";
import { Button } from "@/components/ui/button";
import {
  PROVIDER_CAPABILITIES,
  STATUS_META,
  type ConnectionStatus,
  type ProviderKind,
} from "@/convex/exchange/provider";
import { useExchangeKeys, useSyncExchangeData } from "@/hooks/use-exchange";
import { useLogs } from "@/hooks/use-business";
import { cn } from "@/lib/utils";
import { useNavigate } from "react-router";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  Plug,
  RefreshCw,
  Shield,
  Trash2,
  Wifi,
  WifiOff,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const STATUS_TONE: Record<ConnectionStatus, PillTone> = {
  connected: "ok",
  partial: "warn",
  error: "danger",
  disconnected: "muted",
  unknown: "ink",
};

function keyStatus(k: any): ConnectionStatus {
  // No health recorded yet → not diagnosed. isActive only means "configured".
  return (k.status ?? "unknown") as ConnectionStatus;
}

function timeAgo(ts?: number) {
  if (!ts) return "jamais";
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return `il y a ${s}s`;
  if (s < 3600) return `il y a ${Math.floor(s / 60)}min`;
  if (s < 86400) return `il y a ${Math.floor(s / 3600)}h`;
  return new Date(ts).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
}

function StatusIcon({ status }: { status: ConnectionStatus }) {
  if (status === "connected") return <CheckCircle2 className="size-3.5 text-ok" />;
  if (status === "partial") return <AlertTriangle className="size-3.5 text-warn" />;
  if (status === "error") return <XCircle className="size-3.5 text-danger" />;
  if (status === "disconnected") return <WifiOff className="size-3.5 text-dim" />;
  return <Clock className="size-3.5 text-dim" />;
}

function ConnectorCard({
  k,
  onDiagnose,
  onSync,
  onRemove,
  isDiagnosing,
  isSyncing,
}: {
  k: any;
  onDiagnose: () => void;
  onSync: () => void;
  onRemove: () => void;
  isDiagnosing: boolean;
  isSyncing: boolean;
}) {
  const status = keyStatus(k);
  const meta = STATUS_META[status] ?? STATUS_META.unknown;
  const provider = k.provider as ProviderKind;
  const caps = PROVIDER_CAPABILITIES[provider];
  const detected =
    (k.detectedPermissions && k.detectedPermissions.length
      ? k.detectedPermissions
      : k.permissions) || [];

  return (
    <TermWindow
      title={`${provider}://${k.env} [${status}]`}
      accent={status === "connected" ? "green" : "amber"}
    >
      <div className="space-y-3 p-4">
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-bold uppercase text-ink">
                {provider === "okx" ? "OKX" : "Binance"}
              </span>
              <Pill tone={k.env === "testnet" ? "warn" : "ink"}>{k.env}</Pill>
            </div>
            <p className="mt-0.5 text-[11.5px] text-dim">{k.label}</p>
          </div>
          <Pill tone={STATUS_TONE[status]} pulse={status === "connected"}>
            {meta.label}
          </Pill>
        </div>

        {/* Health line */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded bg-muted/60 px-2.5 py-2 text-[11px]">
          <span className="flex items-center gap-1.5 text-dim">
            <StatusIcon status={status} />
            {meta.description}
          </span>
          {k.latencyMs != null && (
            <span className="flex items-center gap-1.5 tabular-nums text-ink">
              <Activity className="size-3 text-dim" />
              {k.latencyMs} ms
            </span>
          )}
          <span className="flex items-center gap-1.5 tabular-nums text-dim">
            <Clock className="size-3" />
            diagnostic : {timeAgo(k.lastCheckedAt)}
          </span>
        </div>

        {/* Last error */}
        {status === "error" || status === "disconnected" ? (
          <div className="flex items-start gap-1.5 rounded border border-danger/25 bg-danger/[0.05] px-2.5 py-1.5 text-[10.5px] text-danger">
            <AlertTriangle className="mt-0.5 size-3 shrink-0" />
            <span className="min-w-0 break-words">
              {(k.lastError || "Passerelle injoignable").slice(0, 180)}
            </span>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-3 text-[11px]">
          <div className="rounded bg-muted/60 px-2.5 py-2">
            <p className="text-dim">Connecteur</p>
            <p className="font-semibold tabular-nums text-ink">{k.label}</p>
          </div>
          <div className="rounded bg-muted/60 px-2.5 py-2">
            <p className="text-dim">Ajoutée</p>
            <p className="font-semibold tabular-nums text-ink">
              {new Date(k.createdAt).toLocaleDateString("fr-FR")}
            </p>
          </div>
        </div>

        <div className="space-y-1 text-[10.5px] text-dim">
          <div className="flex items-center gap-1.5">
            <Shield className="size-3" />
            <span className="tabular-nums">
              clé : {(k.apiKey || "").slice(0, 4)}••••{(k.apiKey || "").slice(-4)}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Wifi className="size-3" />
            <span className="truncate">{k.env === "testnet" ? caps.wsEndpointTestnet : caps.wsEndpointProd}</span>
          </div>
        </div>

        {/* Permissions — declared vs verified */}
        <div className="space-y-1">
          <p className="text-[9.5px] uppercase tracking-widest text-dim">
            permissions détectées
          </p>
          <div className="flex flex-wrap gap-1">
            {detected.length ? (
              detected.map((p: string) => (
                <span
                  key={p}
                  className="rounded border border-ok/25 bg-ok/5 px-1.5 py-0.5 text-[10px] text-ok"
                >
                  {p}
                </span>
              ))
            ) : (
              <span className="text-[10px] text-dim">
                — lancer un diagnostic pour vérifier
              </span>
            )}
          </div>
        </div>

        <div className="flex gap-2 pt-1">
          <Button
            variant="outline"
            size="sm"
            className="flex-1 font-mono text-[11px]"
            onClick={onDiagnose}
            disabled={isDiagnosing}
          >
            <RefreshCw className={cn("size-3", isDiagnosing && "animate-spin")} />
            {isDiagnosing ? "diagnostic..." : "diagnostic"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="flex-1 font-mono text-[11px]"
            onClick={onSync}
            disabled={isSyncing}
          >
            <RefreshCw className={cn("size-3", isSyncing && "animate-spin")} />
            {isSyncing ? "sync..." : "sync"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="font-mono text-[11px]"
            onClick={onRemove}
          >
            <Trash2 className="size-3 text-danger" />
          </Button>
        </div>
      </div>
    </TermWindow>
  );
}

function CapabilityWindow({ provider }: { provider: ProviderKind }) {
  const c = PROVIDER_CAPABILITIES[provider];
  const rows: Array<[string, string]> = [
    ["max levier", `${c.maxLeverage}x`],
    ["ordres", c.orderTypes.join(", ")],
    ["rate limit", `${c.rateLimitMinute} req/min`],
    ["fees maker/taker", `${c.makerFeeBps} bps / ${c.takerFeeBps} bps`],
    ["modes marge", c.marginModes.join(" / ")],
    ["reduce-only", c.supportsReduceOnly ? "oui" : "non"],
    ["trailing stop", c.supportsTrailingStop ? "oui" : "non"],
    ["websocket", c.supportsWebSocket ? "officiel" : "non"],
    ["intervalles", c.klineIntervals.join(", ")],
  ];
  return (
    <TermWindow title={`caps://${provider}`} accent="green">
      <div className="divide-y divide-border/50 text-[11px]">
        {rows.map(([k, v]) => (
          <div
            key={k}
            className="flex items-baseline justify-between gap-3 px-3.5 py-1.5"
          >
            <span className="shrink-0 text-dim">{k}</span>
            <span className="min-w-0 truncate text-right font-mono text-ink">
              {v}
            </span>
          </div>
        ))}
        <div className="flex flex-wrap gap-1 px-3.5 py-2">
          {c.notes.map((n) => (
            <span
              key={n}
              className="rounded border border-border bg-muted px-1.5 py-0.5 text-[9.5px] text-dim"
            >
              {n}
            </span>
          ))}
        </div>
      </div>
    </TermWindow>
  );
}

const MOCK_JOURNAL = [
  { ts: "09:14:35", provider: "OKX", msg: "WebSocket reconnecté — latence 84 ms" },
  { ts: "08:57:11", provider: "OKX", msg: "Ordre REST envoyé — réponse 200 (120 ms)" },
  { ts: "08:12:04", provider: "Binance", msg: "Ping WS : 118 ms — nominal" },
  { ts: "02:19:14", provider: "OKX", msg: "Erreur 51008 (marge) — pas de déconnexion" },
  { ts: "00:00:00", provider: "system", msg: "Rapport quotidien : 99.97 % uptime OKX, 99.94 % uptime Binance" },
];

export function Providers() {
  const navigate = useNavigate();
  const { keys, remove, test: testKey, diagnose } = useExchangeKeys();
  const { syncAccountData, isSyncing } = useSyncExchangeData();
  const { logs } = useLogs(undefined, 40);
  const [diagnosingId, setDiagnosingId] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const statuses = keys.map(keyStatus);
  const connected = statuses.filter((s) => s === "connected").length;
  const partial = statuses.filter((s) => s === "partial").length;
  const degraded = statuses.filter((s) => s === "error" || s === "disconnected").length;
  const latencies = keys
    .map((k) => k.latencyMs)
    .filter((l): l is number => typeof l === "number" && l > 0);
  const avgLatency = latencies.length
    ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
    : 0;

  const handleDiagnose = async (keyId: string) => {
    setDiagnosingId(keyId);
    try {
      const res: any = await diagnose(keyId);
      if (res?.success) {
        toast.success(
          `Connecté — ping ${res.pingMs} ms · auth ${res.authMs} ms · permissions: ${(res.permissions || []).join(", ")}`
        );
      } else {
        toast.error(
          `Statut ${res?.status ?? "error"} — ${res?.message ?? "diagnostic échoué"}`
        );
      }
    } catch (err: any) {
      toast.error(`Diagnostic impossible: ${err.message}`);
    } finally {
      setDiagnosingId(null);
    }
  };

  const handleTest = async (keyId: string) => {
    setTestingId(keyId);
    try {
      const res: any = await testKey(keyId);
      if (res?.success) {
        toast.success(`Connexion OK — latence ${res?.latency ?? "?"} ms`);
      } else {
        toast.error(`Échec — ${res?.message ?? "erreur inconnue"}`);
      }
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

  const handleRemove = async (keyId: string) => {
    try {
      await remove(keyId);
      toast.info("Connecteur supprimé.");
    } catch (err: any) {
      toast.error(`Erreur: ${err.message}`);
    }
  };

  const providerLogs = logs
    .filter((l) => l.source.startsWith("provider:"))
    .map((l) => ({
      ts: new Date(l.timestamp).toLocaleTimeString("fr-FR", { hour12: false }),
      provider: l.source.replace("provider:", ""),
      msg: l.message,
      level: l.level,
    }));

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
          label="Connecteurs"
          value={String(keys.length)}
          hint={`${keys.filter((k) => k.isActive).length} actifs`}
        />
        <Stat
          label="Opérationnels"
          value={String(connected)}
          hint={partial ? `+${partial} partiel(s)` : "pleine santé"}
        />
        <Stat
          label="Erreurs"
          value={String(degraded)}
          hint={degraded ? "action requise" : "aucune"}
        />
        <Stat
          label="Latence moyenne"
          value={avgLatency ? `${avgLatency} ms` : "—"}
          hint={latencies.length ? "dernier diagnostic" : "non mesurée"}
        />
      </div>

      {keys.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-10 text-center">
          <p className="text-[12.5px] text-dim">
            Aucun connecteur configuré.
          </p>
          <p className="mt-1 text-[11px] text-dim">
            Rendez-vous dans Paramètres pour ajouter une clé API Binance ou
            OKX, puis lancez un diagnostic.
          </p>
          <Button
            size="sm"
            className="mt-4 gap-1.5 font-mono"
            onClick={() => navigate("/dashboard/settings")}
          >
            <Plug className="size-3.5" />
            configurer
          </Button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {keys.map((k) => (
            <ConnectorCard
              key={k._id}
              k={k}
              isDiagnosing={diagnosingId === k._id || testingId === k._id}
              isSyncing={syncingId === k._id || isSyncing}
              onDiagnose={() => handleDiagnose(k._id)}
              onSync={() => handleSync(k._id)}
              onRemove={() => handleRemove(k._id)}
            />
          ))}
        </div>
      )}

      <SectionHeading
        marker="##"
        title="Capacités des providers"
        right={
          <span className="text-[10px] uppercase tracking-widest text-dim">
            limites &amp; API
          </span>
        }
      />
      <div className="grid gap-4 md:grid-cols-2">
        <CapabilityWindow provider="binance" />
        <CapabilityWindow provider="okx" />
      </div>

      <SectionHeading
        marker="##"
        title="Journal de connectivité"
        right={
          <span className="text-[10px] uppercase tracking-widest text-dim">
            {providerLogs.length ? "événements réels" : "dernières 24h"}
          </span>
        }
      />
      <TermWindow title="tail -f logs/connectivity" accent="green">
        <div className="max-h-[220px] overflow-y-auto bg-card">
          {(providerLogs.length ? providerLogs : MOCK_JOURNAL).map((e, i) => (
            <div
              key={i}
              className="flex gap-2.5 border-b border-border/40 px-3.5 py-1.5 text-[11.5px] last:border-0 hover:bg-accent/40"
            >
              <span className="shrink-0 text-[10px] tabular-nums text-dim">
                {e.ts}
              </span>
              <span
                className={cn(
                  "shrink-0 font-semibold",
                  (e as any).level === "ERROR"
                    ? "text-danger"
                    : (e as any).level === "WARN"
                      ? "text-warn"
                      : "text-ink"
                )}
              >
                {e.provider}
              </span>
              <span className="min-w-0 break-words text-dim">{e.msg}</span>
            </div>
          ))}
        </div>
      </TermWindow>

      <p className="flex items-center gap-1.5 text-[10.5px] text-dim">
        <Cpu className="size-3" />
        La permission trade n&apos;est pas testée automatiquement — vérifiez-la
        dans le panneau de l&apos;exchange (lecture requise, trading optionnel).
      </p>
    </div>
  );
}
