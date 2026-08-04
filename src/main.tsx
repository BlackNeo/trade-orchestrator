import '@vly-ai/integrations';
import { Toaster } from "@/components/ui/sonner";
import { RequireAuth } from "@/components/RequireAuth";
import { ThemeProvider } from "@/components/theme-provider";
import { VlyToolbar } from "../vly-toolbar-readonly.tsx";
import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { ConvexReactClient } from "convex/react";
import React, { StrictMode, useEffect, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes, useLocation } from "react-router";
import { I18nProvider } from "./hooks/use-i18n";
import { PwaInstallPrompt } from "./components/PwaInstallPrompt";
import "./index.css";

// Lazy load route components for better code splitting
const Landing = lazy(() => import("./pages/Landing.tsx"));
const AuthPage = lazy(() => import("./pages/Auth.tsx"));
const Dashboard = lazy(() => import("./pages/Dashboard.tsx"));
const InstallLift = lazy(() => import("./pages/InstallLift.tsx"));
const AuditReport = lazy(() => import("./pages/AuditReport.tsx"));
const PublicAuditReport = lazy(() => import("./pages/PublicAuditReport.tsx"));
const Tech = lazy(() => import("./pages/Tech.tsx"));
const Legal = lazy(() => import("./pages/Legal.tsx"));
const CookieBanner = lazy(() => import("./components/CookieBanner.tsx").then(m => ({ default: m.CookieBanner })));
const NotFound = lazy(() => import("./pages/NotFound.tsx"));

function RouteLoading() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="animate-pulse text-muted-foreground">Loading...</div>
    </div>
  );
}

class ToolbarErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(err: Error) { console.warn("[VlyToolbar] Caught, toolbar disabled:", err.message); }
  render() { return this.state.hasError ? null : this.props.children; }
}

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string; stack: string }
> {
  state = { hasError: false, message: "", stack: "" };
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || "Unknown runtime error", stack: error.stack || "" };
  }
  componentDidCatch(err: Error) { console.error("[WebContainer preview] Root crash:", err); }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground p-6">
          <div className="max-w-lg text-center">
            <p className="text-sm font-semibold">Preview runtime error</p>
            <p className="mt-2 text-xs text-muted-foreground break-words">{this.state.message}</p>
            {this.state.stack && (
              <pre className="mt-3 text-left text-[10px] leading-4 text-muted-foreground/80 max-h-40 overflow-auto rounded border border-border/60 p-2">{this.state.stack}</pre>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL as string);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

function RouteSyncer() {
  const location = useLocation();
  useEffect(() => {
    window.parent.postMessage({ type: "iframe-route-change", path: location.pathname }, "*");
  }, [location.pathname]);
  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (event.data?.type === "navigate") {
        if (event.data.direction === "back") window.history.back();
        if (event.data.direction === "forward") window.history.forward();
      }
    }
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);
  return null;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RootErrorBoundary>
      <ToolbarErrorBoundary>
        <VlyToolbar />
      </ToolbarErrorBoundary>
      <ConvexAuthProvider client={convex}>
        <ThemeProvider>
        <BrowserRouter>
          <I18nProvider>
          <RouteSyncer />
          <Suspense fallback={<RouteLoading />}>
            <Routes>
              {/* Unprefixed (defaults to fr) */}
              <Route path="/" element={<Landing />} />
              <Route path="/audit" element={<AuditReport />} />
              <Route path="/audit-v3" element={<AuditReport />} />
              <Route path="/audit-stratos.html" element={<AuditReport />} />
              <Route path="/audit-stratos-v3.html" element={<AuditReport />} />
              <Route path="/audit-public" element={<PublicAuditReport />} />
              {/* Pages légales publiques — RGPD/CNIL */}
              <Route path="/legal/:doc?" element={<Legal />} />
              <Route path="/mentions-legales" element={<Legal />} />
              <Route path="/politique-confidentialite" element={<Legal />} />
              <Route path="/auth" element={<AuthPage redirectAfterAuth="/dashboard" />} />
              <Route path="/install-lift" element={<InstallLift />} />
              <Route path="/tech" element={<Tech />} />
              <Route path="/dashboard/*" element={<RequireAuth><Dashboard /></RequireAuth>} />

              {/* i18n-prefixed routes (en, es, fr) */}
              <Route path="/:lang(en|es|fr)" element={<Landing />} />
              <Route path="/:lang(en|es|fr)/audit" element={<AuditReport />} />
              <Route path="/:lang(en|es|fr)/audit-v3" element={<AuditReport />} />
              <Route path="/:lang(en|es|fr)/audit-stratos.html" element={<AuditReport />} />
              <Route path="/:lang(en|es|fr)/audit-stratos-v3.html" element={<AuditReport />} />
              <Route path="/:lang(en|es|fr)/audit-public" element={<PublicAuditReport />} />
              <Route path="/:lang(en|es|fr)/legal/:doc?" element={<Legal />} />
              <Route path="/:lang(en|es|fr)/auth" element={<AuthPage redirectAfterAuth="/dashboard" />} />
              <Route path="/:lang(en|es|fr)/install-lift" element={<InstallLift />} />
              <Route path="/:lang(en|es|fr)/tech" element={<Tech />} />
              <Route path="/:lang(en|es|fr)/dashboard/*" element={<RequireAuth><Dashboard /></RequireAuth>} />

              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
          {/* CookieBanner DOIT être sous BrowserRouter — il utilise <Link> */}
          <Suspense fallback={null}>
            <CookieBanner />
          </Suspense>
          <PwaInstallPrompt />
          </I18nProvider>
        </BrowserRouter>
        <Toaster />
        </ThemeProvider>
      </ConvexAuthProvider>
    </RootErrorBoundary>
  </StrictMode>,
);
