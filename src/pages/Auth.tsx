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
} from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";

interface AuthProps {
  redirectAfterAuth?: string;
}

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

  const handlePinSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPinLoading(true);
    setPinError(null);
    try {
      const formData = new FormData(event.currentTarget);
      await signIn("pin", {
        // un mot sans espace : "papa ours" → "papaours"
        username: String(formData.get("username") ?? "").replace(
          /\s+/g,
          "",
        ),
        pin: String(formData.get("pin") ?? ""),
      });
      navigate(redirect);
    } catch (error) {
      console.error("PIN sign-in error:", error);
      setPinError("Identifiants invalides — username ou PIN incorrect.");
      setPinLoading(false);
    }
  };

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
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <Link
          to="/"
          className="mb-8 flex items-center justify-center gap-2"
        >
          <span className="flex size-8 items-center justify-center rounded border border-ink/15 bg-ink text-[13px] font-bold text-paper">
            S
          </span>
          <span className="text-[15px] font-bold tracking-tight text-ink">
            STRATOS
            <span className="font-medium text-dim">://auth</span>
          </span>
        </Link>

        <Card className="border shadow-[0_16px_44px_-22px_rgba(28,27,24,0.4)]">
          <CardHeader className="text-center">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ok">
              $ stratos login
            </p>
            <CardTitle className="mt-1 text-xl">Accès console</CardTitle>
            <CardDescription>
              Connexion par username et PIN code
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
              <form onSubmit={handlePinSubmit}>
                <CardContent className="pb-2 pt-4">
                  <label className="grid gap-1.5 text-[11px] text-dim">
                    username
                    <Input
                      name="username"
                      placeholder="papaours (sans espace)"
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      className="font-mono"
                      disabled={pinLoading}
                      required
                    />
                  </label>
                  <label className="mt-3 grid gap-1.5 text-[11px] text-dim">
                    pin code
                    <div className="relative">
                      <Lock className="absolute left-3 top-3 h-4 w-4 text-dim" />
                      <Input
                        name="pin"
                        type="password"
                        placeholder="••••••••"
                        autoComplete="current-password"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        className="pl-9 font-mono tracking-[0.3em]"
                        disabled={pinLoading}
                        required
                      />
                    </div>
                  </label>
                  {pinError && (
                    <p className="mt-2 text-[12px] text-danger">{pinError}</p>
                  )}
                </CardContent>
                <CardFooter className="flex-col gap-2">
                  <Button
                    type="submit"
                    className="w-full font-mono"
                    disabled={pinLoading}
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
                </CardFooter>
              </form>
            </TabsContent>

            {/* ---- Email OTP ---- */}
            <TabsContent value="email">
              {step === "signIn" ? (
                <form onSubmit={handleEmailSubmit}>
                  <CardContent className="pb-2 pt-4">
                    <label className="grid gap-1.5 text-[11px] text-dim">
                      e-mail
                      <div className="relative">
                        <Mail className="absolute left-3 top-3 h-4 w-4 text-dim" />
                        <Input
                          name="email"
                          placeholder="nom@exemple.com"
                          type="email"
                          className="pl-9 font-mono"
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
                      className="w-full font-mono"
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
                        onKeyDown={(e) => {
                          if (
                            e.key === "Enter" &&
                            otp.length === 6 &&
                            !emailLoading
                          ) {
                            const form = (
                              e.target as HTMLElement
                            ).closest("form");
                            if (form) form.requestSubmit();
                          }
                        }}
                      >
                        <InputOTPGroup>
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
                      className="w-full font-mono"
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

          <div className="rounded-b-lg border-t bg-muted py-3 text-center text-[11px] text-dim">              <p className="font-mono">
                <span className="text-ok">$</span> super admin :{" "}
                <span className="text-ink">papaours</span> · PIN 24862684 ·
                premier sign-in crée le compte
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
