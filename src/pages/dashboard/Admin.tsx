import { Pill } from "@/components/terminal/Pill";
import { SectionHeading } from "@/components/terminal/SectionHeading";
import { TermCell, TermHead, TermRow, TermTable } from "@/components/terminal/TermTable";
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
import { useAdmin } from "@/hooks/use-admin";
import { useAuth } from "@/hooks/use-auth";
import { useResetFactory, useResetCurrentSession, useResetGroup, useGroups, useDeleteAllLogs } from "@/hooks/use-business";
import { cn } from "@/lib/utils";
import { useQuery, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { ShieldAlert, ShieldCheck, ShieldOff, ShieldQuestion, Trash2, KeyRound, UserPlus, RefreshCw, UserX, Factory, Users, Group, Crown, Lock, LockKeyhole, Mail } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const ROLE_ICON: Record<string, typeof ShieldCheck> = {
  god: Crown,
  super_admin: ShieldAlert,
  master: ShieldCheck,
  admin: ShieldCheck,
  moderator: ShieldOff,
  viewer: ShieldQuestion,
};

const ROLE_COLOR: Record<string, string> = {
  god: "text-danger",
  super_admin: "text-danger",
  master: "text-warn",
  admin: "text-warn",
  moderator: "text-ok",
  viewer: "text-dim",
};

function ResetPinDialog({ userId, username, onReset }: { userId: string; username: string; onReset: (userId: string, pin: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pin.length < 6) { toast.error("PIN ≥ 6 caractères."); return; }
    setSaving(true);
    await onReset(userId, pin);
    setSaving(false);
    setPin("");
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="gap-1.5 font-mono text-[11px]">
          <KeyRound className="size-3" /> PIN
        </Button>
      </DialogTrigger>
      <DialogContent className="font-mono">
        <DialogHeader>
          <DialogTitle className="text-[15px]">reset_pin::{username}</DialogTitle>
          <DialogDescription>Nouveau PIN (≥ 6 caractères).</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-3 py-2">
          <Input type="password" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="Nouveau PIN" className="font-mono" minLength={6} required />
          <DialogFooter>
            <Button type="submit" className="font-mono" disabled={saving}>{saving ? "..." : "réinitialiser"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DisableDialog({ userId, username, onDisable, isDisabled, onEnable }: {
  userId: string; username: string;
  onDisable: (userId: string, reason: string) => Promise<void>;
  isDisabled: boolean;
  onEnable: (userId: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("Désactivé par administrateur");
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDisabled) {
      setSaving(true);
      await onEnable(userId);
      setSaving(false);
      setOpen(false);
      return;
    }
    setSaving(true);
    await onDisable(userId, reason.trim());
    setSaving(false);
    setReason("Désactivé par administrateur");
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className={cn("gap-1.5 font-mono text-[11px]", isDisabled ? "text-ok" : "text-danger")}>
          {isDisabled ? <UserPlus className="size-3" /> : <UserX className="size-3" />}
          {isDisabled ? "réactiver" : "désactiver"}
        </Button>
      </DialogTrigger>
      <DialogContent className="font-mono">
        <DialogHeader>
          <DialogTitle className="text-[15px]">{isDisabled ? "enable_user" : "disable_user"}::{username}</DialogTitle>
          <DialogDescription>{isDisabled ? "Réactiver ce compte." : "Désactiver ce compte (soft-delete)."}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-3 py-2">
          {!isDisabled && (
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Raison" className="font-mono" />
          )}
          <DialogFooter>
            <Button type="submit" className={cn("font-mono", isDisabled ? "" : "bg-danger hover:bg-danger/90")} disabled={saving}>
              {saving ? "..." : isDisabled ? "réactiver" : "désactiver"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Admin() {
  const { users, sessions, isLoading, isAdmin, isSuperAdmin, updateRole, resetPin, disableUser, enableUser } = useAdmin();
  const resetFactory = useResetFactory();
  const resetCurrentSession = useResetCurrentSession();
  const resetGroup = useResetGroup();
  const deleteAllLogs = useDeleteAllLogs();
  const { groups, createGroup, updateMembers, remove: removeGroup } = useGroups();
  const [sessionIdInput, setSessionIdInput] = useState("");
  const [groupName, setGroupName] = useState("");
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [resetting, setResetting] = useState(false);
  const [addingGroup, setAddingGroup] = useState(false);

  if (!isAdmin) {
    return (
      <div className="fade-up space-y-6">
        <div>
          <p className="text-[11px] text-dim">accès refusé</p>
          <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">Administration</h1>
        </div>
        <div className="rounded-lg border border-danger/30 bg-danger/[0.05] p-8 text-center">
          <ShieldAlert className="mx-auto size-8 text-danger/40" />
          <p className="mt-3 text-[13px] font-semibold text-danger">Accès réservé aux administrateurs</p>
          <p className="mt-1 text-[12px] text-dim">Seuls les rôles admin et super_admin peuvent accéder à cette page.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="fade-up space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[11px] text-dim">gestion des utilisateurs · {users.length} comptes</p>
          <h1 className="mt-0.5 text-lg font-bold tracking-tight text-ink">Administration</h1>
        </div>
      </div>

      {/* Sessions actives */}
      <div className="space-y-3">
        <SectionHeading marker="##" title="Mes sessions" right={
          <span className="text-[10px] uppercase tracking-widest text-dim">{sessions.length} session{sessions.length > 1 ? "s" : ""}</span>
        } />
        <TermWindow title="sessions://actives" accent="green">
          <div className="divide-y divide-border/60">
            {sessions.length === 0 ? (
              <div className="px-3.5 py-4 text-center text-[12px] text-dim">Aucune session active.</div>
            ) : (
              sessions.map((s) => (
                <div key={s._id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <div>
                    <span className="text-[11.5px] font-semibold text-ink">{s.status}</span>
                    <span className="ml-2 text-[10px] text-dim">{new Date(s.createdAt).toLocaleString("fr-FR")}</span>
                  </div>
                  <Pill tone={s.status === "active" ? "ok" : "muted"}>{s.status}</Pill>
                </div>
              ))
            )}
          </div>
          <div className="border-t bg-muted/40 px-3.5 py-2 text-[10px] text-dim">
            Les sessions expirent après 24h. Une nouvelle connexion invalide l&apos;ancienne.
          </div>
        </TermWindow>
      </div>

      {/* Liste des utilisateurs */}
      <div className="space-y-3">
        <SectionHeading marker="##" title="Utilisateurs" right={
          <span className="text-[10px] uppercase tracking-widest text-dim">{users.length} trouvé{users.length > 1 ? "s" : ""}</span>
        } />
        <TermTable
          head={
            <>
              <TermHead>Username</TermHead>
              <TermHead>Rôle</TermHead>
              <TermHead>Méthode</TermHead>
              <TermHead>Statut</TermHead>
              <TermHead className="text-right">Actions</TermHead>
            </>
          }
        >
          {users.map((u) => {
            const role = (u.role ?? "viewer") as string;
            const isDisabled = !!u.disabledAt;
            const Icon = ROLE_ICON[role] ?? ShieldQuestion;
            return (
              <TermRow key={u._id}>
                <TermCell>
                  <span className="font-semibold text-ink">{u.username ?? u.name ?? "—"}</span>
                  <span className="ml-2 text-[10px] text-dim">{u.name && u.name !== u.username ? u.name : ""}</span>
                </TermCell>
                <TermCell>
                  <span className={cn("inline-flex items-center gap-1 text-[11.5px] font-semibold", ROLE_COLOR[role])}>
                    <Icon className="size-3" />
                    {role}
                  </span>
                </TermCell>
                <TermCell>
                  <span className="font-mono text-[11px] tabular-nums text-dim">
                    {u.methodAccess ?? "—"}%
                  </span>
                </TermCell>
                <TermCell>
                  <Pill tone={isDisabled ? "danger" : "ok"}>{isDisabled ? "désactivé" : "actif"}</Pill>
                </TermCell>
                <TermCell className="text-right" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-end gap-1.5">
                    {/* Changement de rôle */}
                    {isSuperAdmin && (
                      <Select value={role} onValueChange={(v) => updateRole(u._id, v)}>
                        <SelectTrigger className="h-7 w-[110px] font-mono text-[10px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="font-mono text-[11px]">
                          <SelectItem value="viewer">viewer</SelectItem>
                          <SelectItem value="moderator">moderator</SelectItem>
                          <SelectItem value="admin">admin</SelectItem>
                          <SelectItem value="master">master</SelectItem>
                          <SelectItem value="super_admin">super_admin</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                    <ResetPinDialog userId={u._id} username={u.username ?? "inconnu"} onReset={resetPin} />
                    <DisableDialog
                      userId={u._id} username={u.username ?? "inconnu"}
                      onDisable={disableUser} isDisabled={isDisabled} onEnable={enableUser}
                    />
                  </div>
                </TermCell>
              </TermRow>
            );
          })}
          {!isLoading && users.length === 0 && (
            <TermRow>
              <TermCell colSpan={5} className="py-6 text-center text-dim">Aucun utilisateur.</TermCell>
            </TermRow>
          )}
        </TermTable>
      </div>

      {/* Groups */}
      {isSuperAdmin && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-ink">
              <span className="text-ok">##</span> Groupes ({groups.length})
            </p>
          </div>
          <div className="rounded-lg border bg-card p-4">
            <div className="flex items-center gap-3 mb-3">
              <Input 
                value={groupName} 
                onChange={(e) => setGroupName(e.target.value)} 
                placeholder="Nom du groupe" 
                className="h-8 w-48 font-mono text-[12px]" 
              />
              <Button 
                size="sm" 
                className="font-mono gap-1.5" 
                disabled={addingGroup || !groupName.trim() || selectedMemberIds.length === 0}
                onClick={async () => {
                  setAddingGroup(true);
                  try {
                    await createGroup({ name: groupName.trim(), memberIds: selectedMemberIds });
                    toast.success(`Groupe "${groupName.trim()}" créé`);
                    setGroupName("");
                    setSelectedMemberIds([]);
                  } catch (e: any) { toast.error(e.message); }
                  finally { setAddingGroup(false); }
                }}
              >
                <Group className="size-3.5" />
                {addingGroup ? "..." : "créer groupe"}
              </Button>
            </div>
            <p className="text-[11px] text-dim mb-2">Membres (cochez les utilisateurs à ajouter) :</p>
            <div className="flex flex-wrap gap-2 mb-3">
              {users.filter(u => !u.disabledAt).map(u => (
                <label key={u._id} className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                  <input 
                    type="checkbox" 
                    checked={selectedMemberIds.includes(u._id)}
                    onChange={(e) => {
                      if (e.target.checked) setSelectedMemberIds([...selectedMemberIds, u._id]);
                      else setSelectedMemberIds(selectedMemberIds.filter(id => id !== u._id));
                    }}
                    className="size-3"
                  />
                  <span className="text-ink">{u.username ?? u.name ?? "—"}</span>
                </label>
              ))}
            </div>
            {groups.length > 0 && (
              <div className="divide-y divide-border/60 border-t pt-2">
                {groups.map(g => (
                  <div key={g._id} className="flex items-center justify-between py-1.5">
                    <span className="text-[12px] font-semibold text-ink">{g.name}</span>
                    <span className="text-[10px] text-dim">{g.memberIds.length} membre(s)</span>
                    <Button variant="outline" size="sm" className="font-mono text-[10px] text-warn" onClick={async () => {
                        try {
                          const result = await resetGroup(g._id);
                          toast.success(`${result.deletedLogs} logs supprimés`);
                        } catch (e: any) { toast.error(e.message); }
                      }}>
                      <RefreshCw className="size-3" />
                    </Button>
                    <Button variant="outline" size="sm" className="font-mono text-[10px]" onClick={() => removeGroup({ groupId: g._id })}>
                      <Trash2 className="size-3" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Reset Factory */}
      {isSuperAdmin && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-danger">
              <span className="text-danger">##</span> Zone Réinitialisation
            </p>
            <span className="text-[10px] uppercase tracking-widest text-danger">super-admin only</span>
          </div>
          <div className="rounded-lg border border-danger/30 bg-danger/[0.04] p-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 mb-2">
                <Input 
                  value={sessionIdInput} 
                  onChange={(e) => setSessionIdInput(e.target.value)} 
                  placeholder="Session ID (optionnel)" 
                  className="h-8 w-36 font-mono text-[11px]" 
                />
                <Button 
                  variant="outline" 
                  size="sm" 
                  className="font-mono text-[11px]"
                  disabled={resetting || !sessionIdInput.trim()}
                  onClick={async () => {
                    setResetting(true);
                    try {
                      const result = await resetCurrentSession(sessionIdInput.trim());
                      toast.success(`Reset session: ${result.deletedLogs} logs supprimés`);
                      setSessionIdInput("");
                    } catch (e: any) { toast.error(e.message); }
                    finally { setResetting(false); }
                  }}
                >
                  reset session
                </Button>
                <Button 
                  variant="outline" 
                  size="sm" 
                  className="font-mono text-[11px] text-danger border-danger/30"
                  disabled={resetting}
                  onClick={async () => {
                    setResetting(true);
                    try {
                      const result = sessionIdInput.trim()
                        ? await resetFactory(sessionIdInput.trim())
                        : await resetFactory();
                      toast.success(`Reset: ${result.deletedLogs} logs`);
                      setSessionIdInput("");
                    } catch (e: any) { toast.error(e.message); }
                    finally { setResetting(false); }
                  }}
                >
                  <Factory className="size-3.5" />
                  {resetting ? "reset..." : "reset factory"}
                </Button>
              </div>
              <Button 
                variant="outline" 
                size="sm" 
                className="font-mono text-[11px] text-warn border-warn/30"
                onClick={async () => {
                  try {
                    const result = await deleteAllLogs();
                    toast.success(`${result.deleted} logs supprimés`);
                  } catch (e: any) { toast.error(e.message); }
                }}
              >
                <Trash2 className="size-3.5" />
                vider tous les logs
              </Button>
            </div>
            <p className="mt-3 text-[11px] text-dim">
              Le reset factory efface tous les logs, signaux, notifications et traces d'exécution. Les stratégies sont conservées mais leurs métriques sont remises à zéro.
            </p>
          </div>
        </div>
      )}

      <div className="rounded-lg border border-warn/30 bg-warn/[0.04] px-3.5 py-3 text-[11px] text-dim">
        <p><span className="font-semibold text-warn">Rappel :</span> Le compte god (admin) est perpétuel et le rôle god n&apos;est jamais attribuable. Le compte super_admin ne peut être supprimé que par god. Les nouveaux inscrits reçoivent le rôle viewer (démo uniquement). Pour changer le rôle d&apos;un utilisateur, utilisez le sélecteur ci-dessus.</p>
      </div>

      {/* ================================================================
          PANNEAU SÉCURITÉ — GOD ONLY (install lock + logs)
          ================================================================ */}
      <SecurityGodPanel />

      {/* ================================================================
          PANNEAU RESET — GOD ONLY (flush BDD en un clic)
          ================================================================ */}
      <WorkspaceResetPanel />
    </div>
  );
}

/* ============================================================
   WorkspaceResetPanel — réinitialisation de l'espace de travail
   (GOD only). Purge toutes les données de test/paper : démo,
   IRC, backtests, signaux, logs, traces… sans toucher aux
   comptes, clés API, paramètres ni règles de risque.
   ============================================================ */
function WorkspaceResetPanel() {
  const { isGod } = useAuth();
  const resetWorkspace = useMutation(api.staffMaintenance.adminResetWorkspace);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any>(null);

  if (!isGod) return null;

  const onReset = async () => {
    setBusy(true);
    setResult(null);
    try {
      const res = await resetWorkspace({});
      setResult(res);
      toast.success("Espace de travail réinitialisé.");
    } catch (e: any) {
      toast.error(`Reset: ${e.message}`);
    } finally {
      setBusy(false);
      setConfirmOpen(false);
    }
  };

  return (
    <div className="space-y-3" id="workspace-reset">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-ink">
          <span className="text-danger">##</span> Réinitialisation de l&apos;espace de travail
        </p>
        <span className="text-[10px] uppercase tracking-widest text-warn">god only</span>
      </div>

      <div className="rounded-lg border border-danger/25 bg-danger/[0.03] p-4 space-y-3">
        <p className="text-[11.5px] leading-relaxed text-dim">
          Purge <b className="text-ink">toutes les données de test</b> : démo (comptes,
          positions, ordres, courbes), sessions IRC + événements, backtests, signaux,
          logs, notifications, traces, runs de maintenance, snapshots de régime,
          overrides de constantes, versions de stratégies et confirmations live en
          attente. Les <b className="text-ink">comptes, clés API, paramètres, règles de
          risque et données marché sont conservés</b>.
        </p>

        <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <DialogTrigger asChild>
            <Button
              size="sm"
              variant="outline"
              className="border-danger/40 font-mono text-danger"
              disabled={busy}
            >
              <Trash2 className="mr-1 size-3" />
              {busy ? "purge en cours..." : "Réinitialiser l'espace"}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Purger toutes les données de test ?</DialogTitle>
              <DialogDescription>
                Cette action supprime définitivement les positions, ordres, sessions IRC,
                backtests, signaux et logs de test. Les clés API et les comptes ne sont pas
                touchés. Cette action est irréversible.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setConfirmOpen(false)}>
                Annuler
              </Button>
              <Button
                className="bg-danger text-white hover:bg-danger/90"
                onClick={onReset}
                disabled={busy}
              >
                <Trash2 className="mr-1 size-3" />
                Purger
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {result && (
          <div className="rounded border border-ok/25 bg-ok/5 px-3 py-2 text-[11px] text-dim">
            <p className="font-semibold text-ok">✓ Purge terminée</p>
            <pre className="mt-1 max-h-40 overflow-auto font-mono text-[10px]">
              {JSON.stringify(result.counts, null, 1)}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================
   SecurityGodPanel — panneau de sécurité réservé GOD/super_admin
   État du verrou, lifts tentés, email de secours, reset procédure.
   ============================================================ */
function SecurityGodPanel() {
  const { isGod } = useAuth();
  const lockState = useQuery(api.auth.installLock.getInstallLockState, isGod ? {} : "skip");
  const ircOverview = useQuery(
    api.strategy.ircActions.getIrcGodOverview,
    isGod ? { sessionLimit: 12, eventLimit: 8 } : "skip",
  );
  const requestLift = useMutation(api.auth.installLock.requestInstallLockLift);
  const liftLock = useMutation(api.auth.installLock.liftInstallLock);

  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");

  if (!isGod) return null;

  const onRequestCode = async () => {
    setBusy(true);
    try {
      const result = await requestLift({ note: "Demande manuelle depuis panneau sécurité" });
      if ((result as any).ok || (result as any).alreadyValidated) {
        toast.success("Code envoyé à l'email de secours");
      } else {
        toast.error(`Refusé: ${(result as any).reason}`);
      }
    } catch (e: any) {
      toast.error(`Erreur: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const onLift = async () => {
    if (code.length < 8) { toast.error("Code ≥ 8 caractères"); return; }
    setBusy(true);
    try {
      const result = await liftLock({ code: code.trim() });
      if ((result as any).ok || (result as any).alreadyValidated) {
        toast.success("Verrou levé ! GOD activé.");
        setCode("");
      } else {
        toast.error(`Refusé: ${(result as any).reason}`);
      }
    } catch (e: any) {
      toast.error(`Erreur: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const validated = (lockState as any)?.validated ?? false;
  const liftAttempts = (lockState as any)?.liftAttempts ?? 0;
  const recoveryEmail = (lockState as any)?.recoveryEmail ?? "general.zsd@gmail.com";
  const validatedAt = (lockState as any)?.validatedAt;
  const validatedBy = (lockState as any)?.validatedByEmail;
  const exists = (lockState as any)?.exists !== false;

  return (
    <div className="space-y-3" id="install-lock">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-ink">
          <span className="text-ok">##</span> Sécurité GOD Mode
        </p>
        <span className="text-[10px] uppercase tracking-widest text-warn">super-admin / god only</span>
      </div>

      <div className="rounded-lg border border-warn/30 bg-warn/[0.04] p-4 space-y-3">
        {/* État du verrou */}
        <div className="flex items-center gap-2">
          {validated ? (
            <LockKeyhole className="size-4 text-ok" />
          ) : (
            <Lock className="size-4 text-warn" />
          )}
          <span className="text-[12px] font-semibold text-ink">
            Verrou d'installation
          </span>
          <span
            className={cn(
              "inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]",
              validated
                ? "border-ok/40 bg-ok/10 text-ok"
                : "border-warn/40 bg-warn/10 text-warn",
            )}
          >
            {validated ? "LEVÉ" : "VERROUILLÉ"}
          </span>
        </div>

        <div className="grid gap-2 text-[11px] text-dim">
          <div className="flex items-center gap-2">
            <Mail className="size-3 text-dim" />
            <span>Email de secours : <span className="font-mono text-ink">{recoveryEmail}</span></span>
          </div>
          <div>
            Tentatives de levée : <span className="font-mono font-semibold text-ink">{liftAttempts}</span>
          </div>
          {validatedAt && (
            <div>
              Levé le : <span className="font-mono text-ink">{new Date(validatedAt).toLocaleString("fr-FR")}</span>
              {validatedBy && <> par <span className="font-mono text-ink">{validatedBy}</span></>}
            </div>
          )}
          {!exists && (
            <div className="text-warn">Aucun verrou trouvé — bootstrap requis.</div>
          )}
        </div>

        {/* Actions */}
        {!validated && (
          <div className="space-y-2 pt-2 border-t border-warn/20">
            <p className="text-[10px] text-warn uppercase tracking-[0.18em]">
              Procédure de réinitialisation
            </p>
            <ol className="list-decimal ml-4 text-[11px] text-dim space-y-1">
              <li>Cliquez « Demander le code » — un OTP est envoyé à <span className="font-mono text-ink">{recoveryEmail}</span>.</li>
              <li>Saisissez le code reçu (valide 30 min, max 5 tentatives).</li>
              <li>Le verrou est levé → le compte GOD est activé.</li>
            </ol>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                className="font-mono text-[11px]"
                onClick={onRequestCode}
                disabled={busy}
              >
                <Mail className="size-3 mr-1" />
                {busy ? "..." : "Demander le code"}
              </Button>
            </div>
            <div className="flex items-center gap-2">
              <Input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Code reçu par email"
                className="h-8 w-56 font-mono text-[12px]"
                minLength={8}
              />
              <Button
                size="sm"
                className="font-mono text-[11px] bg-ok text-black hover:bg-ok/80"
                onClick={onLift}
                disabled={busy || code.length < 8}
              >
                <LockKeyhole className="size-3 mr-1" />
                {busy ? "..." : "Lever le verrou"}
              </Button>
            </div>
          </div>
        )}

        {validated && (
          <div className="pt-2 border-t border-ok/20">
            <p className="text-[11px] text-ok">
              ✅ Verrou levé — GOD mode actif. L'email {recoveryEmail} reçoit les logs de sécurité.
            </p>
          </div>
        )}
      </div>

      <IrcGodObservability overview={ircOverview as any} />
    </div>
  );
}

function IrcGodObservability({ overview }: { overview: any }) {
  const sessions = overview?.sessions ?? [];
  const active = sessions.filter((session: any) => !session.closedAt);
  const formatTime = (timestamp?: number) =>
    timestamp ? new Date(timestamp).toLocaleTimeString("fr-FR") : "—";

  return (
    <div className="rounded-lg border border-ok/30 bg-ok/[0.03] p-4 space-y-3" id="irc-god-observability">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[12px] font-semibold text-ink">
            <span className="mr-1.5 text-ok">##</span> Observabilité IRC
          </p>
          <p className="mt-0.5 text-[10px] text-dim">
            Source IRC uniquement · lecture seule · aucune donnée de compte utilisateur
          </p>
        </div>
        <Pill tone="ok">GOD · READ ONLY</Pill>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Metric label="Sessions chargées" value={String(overview?.totalCount ?? 0)} />
        <Metric label="Sessions actives" value={String(overview?.activeCount ?? 0)} accent />
        <Metric label="Dernière lecture" value={formatTime(overview?.generatedAt)} />
        <Metric label="Écriture" value="désactivée" />
      </div>

      {sessions.length === 0 ? (
        <div className="rounded border border-dashed border-ink/25 px-3 py-4 text-center text-[11px] text-dim">
          Aucune session IRC observée pour le moment. Ce panneau n&apos;affiche ni comptes ni positions utilisateur.
        </div>
      ) : (
        <div className="space-y-2">
          {active.slice(0, 4).map((session: any) => (
            <div key={session.id} className="rounded border border-ink/15 bg-card/40 px-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-mono font-semibold text-ink">{session.pair}</span>
                <span className="text-dim">{session.provider.toUpperCase()} · {session.strategy}</span>
                <Pill tone="ok" pulse>active</Pill>
              </div>
              <div className="mt-1 grid grid-cols-2 gap-1 text-[10px] text-dim sm:grid-cols-4">
                <span>capital: <b className="text-ink">{session.capitalUsd} USD</b></span>
                <span>signal: <b className="text-ok">{session.currentSignal ?? "—"}</b></span>
                <span>action: <b className="text-ink">{session.currentAction ?? "WAIT"}</b></span>
                <span>ticks: <b className="text-ink">{session.ticksProcessed}</b></span>
              </div>
              <p className="mt-1 text-[10px] text-dim">
                dernier tick {formatTime(session.lastTickAt)} · {session.events.length} événement(s) visibles
              </p>
            </div>
          ))}
          {active.length === 0 && (
            <p className="rounded border border-ink/15 px-3 py-3 text-[11px] text-dim">
              Pas de session IRC active. Les dernières sessions clôturées restent consultables dans le journal IRC.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function Metric({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded border border-ink/15 bg-card/40 px-2.5 py-2">
      <p className="text-[9px] uppercase tracking-[0.14em] text-dim">{label}</p>
      <p className={cn("mt-0.5 truncate font-mono text-[12px] font-semibold", accent ? "text-ok" : "text-ink")}>{value}</p>
    </div>
  );
}
