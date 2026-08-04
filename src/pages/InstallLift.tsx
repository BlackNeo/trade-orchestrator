/* ============================================================
   TradeYogi — V3.3 — Page /install-lift
   Levée publique du verrou d'installation GOD (procédure email
   de secours — general.zsd@gmail.com).
   ============================================================ */

import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { ArrowLeft, CheckCircle2, KeyRound, Mail, ShieldAlert } from "lucide-react";

const STATUS = {
  IDLE: "idle",
  REQUESTED: "requested",
  VALIDATING: "validating",
  DONE: "done",
  ERROR: "error",
} as const;

type Status = typeof STATUS[keyof typeof STATUS];

export default function InstallLift() {
  const state = useQuery(api.auth.installLock.getInstallLockState);
  const requestCode = useMutation(api.auth.installLock.requestInstallLockLift);
  const consumeCode = useMutation(api.auth.installLock.liftInstallLock);
  const navigate = useNavigate();
  const [status, setStatus] = useState<Status>(STATUS.IDLE);
  const [requestedByEmail, setRequestedByEmail] = useState("");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [recoveryEmail, setRecoveryEmail] = useState<string>("");
  const [debugCode, setDebugCode] = useState<string | null>(null);

  const alreadyValidated = !!state?.validated;
  const locked = state?.exists && !state.validated;

  useEffect(() => {
    if (alreadyValidated) {
      setStatus(STATUS.DONE);
      setMessage("Verrou déjà levé. Vous pouvez vous connecter avec votre compte admin.");
    }
  }, [alreadyValidated]);

  const onRequest = async () => {
    setStatus(STATUS.REQUESTED);
    setMessage(null);
    try {
      const res = await requestCode({ requestedByEmail: requestedByEmail || undefined });
      if (!res) return;
      if ((res as any).ok === false && (res as any).reason === "rate_limited") {
        setStatus(STATUS.ERROR);
        setMessage(
          `Trop de demandes — réessayez dans ${Math.ceil(((res as any).nextAttemptAfterMs ?? 60_000) / 60_000)} min.`,
        );
        return;
      }
      setRecoveryEmail((res as any).recoveryEmail);
      setDebugCode((res as any).code ?? null);
      setMessage(
        `Code envoyé à ${(res as any).recoveryEmail}. Valable ${(res as any).expiresInSec ?? 1800}s.`,
      );
    } catch (err: any) {
      setStatus(STATUS.ERROR);
      setMessage(`Erreur : ${err?.message ?? "inconnue"}`);
    }
  };

  const onConsume = async () => {
    setStatus(STATUS.VALIDATING);
    setMessage(null);
    try {
      const res = await consumeCode({ code });
      if ((res as any).ok) {
        setStatus(STATUS.DONE);
        setMessage(`Verrou levé${(res as any).by ? ` par ${(res as any).by}` : ""}.`);
        setTimeout(() => navigate("/auth"), 1500);
      } else {
        setStatus(STATUS.ERROR);
        const reason = (res as any).reason;
        setMessage(
          reason === "invalid_or_expired"
            ? "Code invalide ou expiré."
            : reason === "rate_limited"
              ? "Trop de tentatives — code révoqué."
              : `Erreur : ${reason ?? "inconnue"}`,
        );
      }
    } catch (err: any) {
      setStatus(STATUS.ERROR);
      setMessage(`Erreur : ${err?.message ?? "inconnue"}`);
    }
  };

  const hint = useMemo(() => {
    if (!locked) return null;
    return (
      <div className="rounded-md border border-amber-700/40 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900">
        <strong>Procédure :</strong> le compte admin (rôle GOD) est volontairement verrouillé
        sur une installation fraîche. Pour le débloquer, demandez un code, puis saisissez
        le code reçu sur l'email de secours.
      </div>
    );
  }, [locked]);

  return (
    <div className="flex min-h-screen flex-col bg-terminal-grid">
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 py-10">
        <Link to="/" className="mb-8 flex items-center justify-center gap-2 text-dim hover:text-ok">
          <ArrowLeft className="size-4" /> retour à l'accueil
        </Link>

        <div className="rounded-lg border border-ink/30 bg-card/40 p-6 shadow-sm">
          <div className="flex items-center gap-2">
            <ShieldAlert className="size-5 text-warn" />
            <h1 className="text-[18px] font-bold tracking-tight text-ink">
              Verrou d'installation TradeYogi
            </h1>
          </div>
          <p className="mt-2 text-[12.5px] leading-relaxed text-dim">
            Le compte <strong>0</strong> (rôle GOD) reste verrouillé tant qu'un code envoyé à
            l'email de secours n'est pas consommé. Cette procédure empêche toute auto-promotion
            GOD silencieuse sur une installation fraîche.
          </p>

          <div className="mt-4 grid gap-3 text-[11.5px] sm:grid-cols-2">
            <div className="rounded-md border border-ink/30 bg-card/30 px-3 py-2">
              <div className="text-[10px] uppercase tracking-[0.18em] text-dim">Statut</div>
              <div className={`mt-0.5 font-semibold ${alreadyValidated ? "text-ok" : "text-warn"}`}>
                {alreadyValidated ? "Levé" : state === undefined ? "…" : locked ? "Verrouillé" : "Inconnu"}
              </div>
            </div>
            <div className="rounded-md border border-ink/30 bg-card/30 px-3 py-2">
              <div className="text-[10px] uppercase tracking-[0.18em] text-dim">Email de secours</div>
              <div className="mt-0.5 font-mono text-[12px] text-ink">
                {state?.recoveryEmail ?? recoveryEmail ?? "—"}
              </div>
            </div>
          </div>

          {hint}

          <div className="mt-6 space-y-4">
            <div>
              <label className="text-[10px] font-semibold uppercase tracking-[0.18em] text-dim">
                1. Demander un code
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  type="email"
                  value={requestedByEmail}
                  onChange={(e) => setRequestedByEmail(e.target.value)}
                  placeholder="votre email (optionnel, traçabilité)"
                  className="flex-1 rounded-md border border-ink/30 bg-card/30 px-3 py-2 text-[12.5px] text-ink outline-none focus:border-ok"
                />
                <button
                  type="button"
                  onClick={onRequest}
                  disabled={status === STATUS.REQUESTED || status === STATUS.DONE}
                  className="inline-flex items-center gap-2 rounded-md border border-ink/40 bg-card/40 px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-ink transition-colors hover:border-ok hover:text-ok disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Mail className="size-3" /> Envoyer
                </button>
              </div>
            </div>

            <div>
              <label className="text-[10px] font-semibold uppercase tracking-[0.18em] text-dim">
                2. Saisir le code reçu
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="code à 12 caractères"
                  className="flex-1 rounded-md border border-ink/30 bg-card/30 px-3 py-2 font-mono text-[13px] text-ink outline-none focus:border-ok"
                />
                <button
                  type="button"
                  onClick={onConsume}
                  disabled={code.length < 8 || status === STATUS.VALIDATING || status === STATUS.DONE}
                  className="inline-flex items-center gap-2 rounded-md border border-ok/60 bg-ok/10 px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-ok transition-colors hover:bg-ok/20 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <KeyRound className="size-3" /> Lever
                </button>
              </div>
              {debugCode ? (
                <p className="mt-2 text-[10px] text-warn">
                  Mode debug actif : le code est <span className="font-mono">{debugCode}</span>
                </p>
              ) : null}
            </div>

            {message ? (
              <div
                className={`rounded-md border px-3 py-2 text-[11.5px] ${
                  status === STATUS.DONE
                    ? "border-ok/40 bg-ok/10 text-ok"
                    : status === STATUS.ERROR
                      ? "border-danger/40 bg-danger/10 text-danger"
                      : "border-ink/30 bg-card/30 text-ink"
                }`}
              >
                {status === STATUS.DONE ? (
                  <CheckCircle2 className="mr-2 inline size-3.5 align-middle" />
                ) : null}
                {message}
              </div>
            ) : null}
          </div>
        </div>

        <p className="mt-6 px-2 text-center text-[10px] uppercase tracking-[0.18em] text-dim">
          procédure d'audit — usage interne, journalisé
        </p>
      </div>
    </div>
  );
}
