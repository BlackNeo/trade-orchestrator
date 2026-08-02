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
import { cn } from "@/lib/utils";
import { ShieldAlert, ShieldCheck, ShieldOff, ShieldQuestion, Trash2, KeyRound, UserPlus, RefreshCw, UserX } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const ROLE_ICON: Record<string, typeof ShieldCheck> = {
  super_admin: ShieldAlert,
  admin: ShieldCheck,
  moderator: ShieldOff,
  viewer: ShieldQuestion,
};

const ROLE_COLOR: Record<string, string> = {
  super_admin: "text-danger",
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
              <TermCell colSpan={4} className="py-6 text-center text-dim">Aucun utilisateur.</TermCell>
            </TermRow>
          )}
        </TermTable>
      </div>

      <div className="rounded-lg border border-warn/30 bg-warn/[0.04] px-3.5 py-3 text-[11px] text-dim">
        <p><span className="font-semibold text-warn">Rappel :</span> Le compte super_admin ne peut jamais être supprimé. Les nouveaux inscrits reçoivent le rôle viewer (démo uniquement). Pour changer le rôle d&apos;un utilisateur, utilisez le sélecteur ci-dessus.</p>
      </div>
    </div>
  );
}
