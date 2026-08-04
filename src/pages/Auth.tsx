import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { useAuth } from "@/hooks/use-auth";
import {
  ArrowRight,
  Hash,
  Loader2,
  Lock,
  Mail,
  User,
} from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";

interface AuthProps {
  redirectAfterAuth?: string;
}

const PIN_LENGTH = 8;

function resolveRedirectAfterAuth(
  returnTo: string | null,
  fallback = "/dashboard",
) {
  if (returnTo?.startsWith("/") && !returnTo.startsWith("//")) {
    return returnTo;
  }
  return fallback;
}

function Auth({ redirectAfterAuth }: AuthProps = {}) {
  const { isLoading: authLoading, isAuthenticated, signIn } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirect = resolveRedirectAfterAuth(
    searchParams.get("returnTo"),
    redirectAfterAuth,
  );

  const [tab, setTab] = useState<"pin" | "email">("pin");

  // PIN flow
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [pinLoading, setPinLoading] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  // Email OTP flow
  const [step, setStep] = useState<"signIn" | { email: string }>("signIn");
  const [otp, setOtp] = useState("");
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && isAuthenticated) {
      navigate(redirect);
    }
  }, [authLoading, isAuthenticated, navigate, redirect]);

  /** Filtrage digit-only pour les input OTP (gère également le paste). */
  function digitsOnly(value: string): string {
    return value.replace(/\D/g, "");
  }

  async function handlePinSubmit() {
    if (!username.trim() || pin.length !== PIN_LENGTH) return;
    setPinLoading(true);
    setPinError(null);
    try {
      // Double-sanity : username sans espace, pin = digits exact
      const cleanUsername = username.replace(/\s+/g, "");
      const cleanPin = digitsOnly(pin);
      await signIn("pin", { username: cleanUsername, pin: cleanPin });
      navigate(redirect);
    } catch (error) {
      console.error("PIN sign-in error:", error);
      setPinError("Identifiants invalides — username ou PIN incorrect.");
      setPinLoading(false);
      setPin("");
    }
  }

  const handleEmailSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setEmailLoading(true);
    setEmailError(null);
    try {
      const formData = new FormData(event.currentTarget);
      await signIn("email-otp", formData);
      setStep({ email: formData.get("email") as string });
      setEmailLoading(false);
    } catch (error) {
      console.error("Email sign-in error:", error);
      setEmailError(
        error instanceof Error
          ? error.message
          : "Échec de l'envoi du code. Veuillez réessayer.",
      );
      setEmailLoading(false);
    }
  };

  const handleOtpSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setEmailLoading(true);
    setEmailError(null);
    try {
      const formData = new FormData(event.currentTarget);
      await signIn("email-otp", formData);
      navigate(redirect);
    } catch (error) {
      console.error("OTP verification error:", error);
      setEmailError("Le code de vérification est incorrect.");
      setEmailLoading(false);
      setOtp("");
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-terminal-grid">
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 py-10">
        <Link
          to="/"
          className="mb-8 flex items-center justify-center gap-2"
        >
          <span className="flex size-8 items-center justify-center rounded border border-ink/15 bg-ink text-[13px] font-bold text-paper">
            S
          </span>
          <span className="text-[15px] font-bold tracking-tight text-ink">
            TradeYogi
            <span className="font-medium text-dim">://auth</span>
          </span>
        </Link>

        {searchParams.get("reason") === "timeout" && (
          <div className="mb-4 rounded-lg border border-warn/40 bg-warn/10 px-4 py-3 text-center">
            <p className="text-[12px] font-semibold text-warn">
              Session expirée après 5 minutes d&apos;inactivité
            </p>
            <p className="mt-0.5 text-[11px] text-dim">
              Pour la sécurité de vos ordres, reconnectez-vous pour continuer.
            </p>
          </div>
        )}

        <Card className="border shadow-[0_16px_44px_-22px_rgba(28,27,24,0.4)]">
          <CardHeader className="text-center">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ok">
              $ tradeyogi login
            </p>
            <CardTitle className="mt-1 text-xl">Accès console</CardTitle>
            <CardDescription>
              Connexion par username et PIN code ({PIN_LENGTH} chiffres)
            </CardDescription>
          </CardHeader>

          <Tabs
            value={tab}
            onValueChange={(v) => setTab(v as "pin" | "email")}
            className="px-6"
          >
            <TabsList className="grid w-full grid-cols-2 font-mono">
              <TabsTrigger value="pin">
                <Hash className="mr-1.5 size-3.5" />
                PIN
              </TabsTrigger>
              <TabsTrigger value="email">
                <Mail className="mr-1.5 size-3.5" />
                E-mail
              </TabsTrigger>
            </TabsList>

            {/* ---- Username + PIN ---- */}
            <TabsContent value="pin">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handlePinSubmit();
                }}
              >
                <CardContent className="space-y-4 pb-2 pt-4">
                  {/* Username */}
                  <label className="grid gap-1.5 text-[11px] text-dim">
                    <span className="font-mono uppercase tracking-wider">
                      username
                    </span>
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-dim" />
                      <Input
                        value={username}
                        onChange={(e) =>
                          setUsername(e.target.value.replace(/\s+/g, ""))
                        }
                        placeholder={import.meta.env.DEV
                          ? "votre identifiant (username)"
                          : "votre identifiant"}
                        autoComplete="username"
                        autoCapitalize="none"
                        spellCheck={false}
                        className="h-11 pl-9 font-mono text-[14px]"
                        disabled={pinLoading}
                        required
                      />
                    </div>
                  </label>

                  {/* PIN — saisie digit-only par blocs de 4 */}
                  <div className="grid gap-1.5">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-dim">
                      pin code — {PIN_LENGTH} chiffres
                    </span>

                    <div className="flex justify-center pt-1">
                      <InputOTP
                        value={pin}
                        onChange={(value) => setPin(digitsOnly(value))}
                        maxLength={PIN_LENGTH}
                        disabled={pinLoading}
                        autoFocus
                        inputMode="numeric"
                        pattern="[0-9]*"
                        onKeyDown={(e) => {
                          // Bloque toute touche non-digit (lettres, symboles)
                          const allowed = [
                            "Backspace",
                            "Delete",
                            "ArrowLeft",
                            "ArrowRight",
                            "Tab",
                            "Enter",
                            "Home",
                            "End",
                          ];
                          if (
                            !allowed.includes(e.key) &&
                            !/^[0-9]$/.test(e.key)
                          ) {
                            e.preventDefault();
                          }
                          if (
                            e.key === "Enter" &&
                            pin.length === PIN_LENGTH &&
                            username.trim() &&
                            !pinLoading
                          ) {
                            e.preventDefault();
                            handlePinSubmit();
                          }
                        }}
                        onPaste={(e) => {
                          const pasted = e.clipboardData
                            .getData("text")
                            .replace(/\D/g, "")
                            .slice(0, PIN_LENGTH);
                          if (pasted) {
                            e.preventDefault();
                            setPin(pasted);
                          }
                        }}
                        containerClassName="gap-2"
                      >
                        <InputOTPGroup className="gap-1.5 *:data-[slot=input-otp-slot]:h-11 *:data-[slot=input-otp-slot]:w-9 *:data-[slot=input-otp-slot]:text-[16px] *:data-[slot=input-otp-slot]:font-mono *:data-[slot=input-otp-slot]:font-semibold">
                          {Array.from({ length: PIN_LENGTH }).map((_, index) => (
                            <InputOTPSlot key={index} index={index} />
                          ))}
                        </InputOTPGroup>
                      </InputOTP>
                    </div>

                    <div className="flex items-center justify-center gap-1.5 pt-1 text-[10px] text-dim">
                      <Lock className="size-3" />
                      <span>
                        saisie 0–9 uniquement ·{" "}
                        <button
                          type="button"
                          className="text-ok underline-offset-2 transition-colors hover:text-ok/80 hover:underline disabled:opacity-50"
                          onClick={() => setPin("")}
                          disabled={pinLoading || pin.length === 0}
                        >
                          effacer
                        </button>
                      </span>
                    </div>
                  </div>

                  {pinError && (
                    <p className="text-center text-[12px] text-danger">
                      {pinError}
                    </p>
                  )}
                </CardContent>
                <CardFooter className="flex-col gap-2">
                  <Button
                    type="submit"
                    className="h-11 w-full font-mono"
                    disabled={
                      pinLoading || pin.length !== PIN_LENGTH || !username.trim()
                    }
                  >
                    {pinLoading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Vérification…
                      </>
                    ) : (
                      <>
                        Se connecter
                        <ArrowRight className="ml-2 h-4 w-4" />
                      </>
                    )}
                  </Button>
                  <p className="text-center text-[10.5px] text-dim">
                    {pin.length}/{PIN_LENGTH} chiffres saisis
                  </p>
                </CardFooter>
              </form>
            </TabsContent>

            {/* ---- Email OTP ---- */}
            <TabsContent value="email">
              {step === "signIn" ? (
                <form onSubmit={handleEmailSubmit}>
                  <CardContent className="pb-2 pt-4">
                    <label className="grid gap-1.5 text-[11px] text-dim">
                      <span className="font-mono uppercase tracking-wider">
                        e-mail
                      </span>
                      <div className="relative">
                        <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-dim" />
                        <Input
                          name="email"
                          placeholder="nom@exemple.com"
                          type="email"
                          className="h-11 pl-9 font-mono text-[14px]"
                          disabled={emailLoading}
                          required
                        />
                      </div>
                    </label>
                    {emailError && (
                      <p className="mt-2 text-[12px] text-danger">
                        {emailError}
                      </p>
                    )}
                  </CardContent>
                  <CardFooter className="flex-col gap-2">
                    <Button
                      type="submit"
                      className="h-11 w-full font-mono"
                      disabled={emailLoading}
                    >
                      {emailLoading ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Envoi du code…
                        </>
                      ) : (
                        <>
                          Recevoir un code
                          <ArrowRight className="ml-2 h-4 w-4" />
                        </>
                      )}
                    </Button>
                  </CardFooter>
                </form>
              ) : (
                <form onSubmit={handleOtpSubmit}>
                  <CardContent className="pb-2 pt-4">
                    <input type="hidden" name="email" value={step.email} />
                    <input type="hidden" name="code" value={otp} />
                    <p className="text-center text-[12px] text-dim">
                      Code envoyé à{" "}
                      <span className="font-semibold text-ink">
                        {step.email}
                      </span>
                    </p>
                    <div className="mt-3 flex justify-center">
                      <InputOTP
                        value={otp}
                        onChange={setOtp}
                        maxLength={6}
                        disabled={emailLoading}
                        autoFocus
                        containerClassName="gap-2"
                      >
                        <InputOTPGroup className="gap-1.5 *:data-[slot=input-otp-slot]:h-11 *:data-[slot=input-otp-slot]:w-9">
                          {Array.from({ length: 6 }).map((_, index) => (
                            <InputOTPSlot key={index} index={index} />
                          ))}
                        </InputOTPGroup>
                      </InputOTP>
                    </div>
                    {emailError && (
                      <p className="mt-2 text-center text-[12px] text-danger">
                        {emailError}
                      </p>
                    )}
                    <p className="mt-3 text-center text-[12px] text-dim">
                      Code non reçu ?{" "}
                      <Button
                        type="button"
                        variant="link"
                        className="h-auto p-0"
                        onClick={() => setStep("signIn")}
                      >
                        Réessayer
                      </Button>
                    </p>
                  </CardContent>
                  <CardFooter className="flex-col gap-2">
                    <Button
                      type="submit"
                      className="h-11 w-full font-mono"
                      disabled={emailLoading || otp.length !== 6}
                    >
                      {emailLoading ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Vérification…
                        </>
                      ) : (
                        <>
                          Vérifier le code
                          <ArrowRight className="ml-2 h-4 w-4" />
                        </>
                      )}
                    </Button>
                  </CardFooter>
                </form>
              )}
            </TabsContent>
          </Tabs>

          <div className="rounded-b-lg border-t bg-muted py-3 text-center text-[11px] text-dim">
            <p className="font-mono">
              <span className="text-ok">$</span> identifiants fournis à l&apos;onboarding
              · <Link to="/install-lift" className="text-ink transition-colors hover:text-ok">
                procédure email de secours
              </Link>{" "}
              si le compte admin (rôle GOD) est verrouillé
            </p>
          </div>
        </Card>

        <p className="mt-6 text-center text-[11px] text-dim">
          <Link to="/" className="transition-colors hover:text-ok">
            ← Retour à la page d&apos;accueil
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function AuthPage(props: AuthProps) {
  return (
    <Suspense>
      <Auth {...props} />
    </Suspense>
  );
}
