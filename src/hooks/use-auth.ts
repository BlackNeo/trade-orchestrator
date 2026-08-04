import { api } from "@/convex/_generated/api";
import { useAuthActions } from "@convex-dev/auth/react";
import { useConvexAuth, useQuery } from "convex/react";
import { canAccess, userMethodAccess } from "@/lib/access";

export function useAuth() {
  const { isLoading: isAuthLoading, isAuthenticated } = useConvexAuth();
  const user = useQuery(api.users.currentUser);
  const { signIn, signOut } = useAuthActions();

  const isLoading = isAuthLoading || user === undefined;

  const role = (user?.role ?? "viewer") as string;
  const isGod = role === "god";
  const isSuperAdmin = isGod || role === "super_admin";
  const isMaster = role === "master";
  const isAdmin = isSuperAdmin || isMaster || role === "admin";
  const isModerator = isAdmin || role === "moderator";
  // V3.4 — avant le chargement de l'auth, user est undefined et role
  // fallback "viewer" provoquait un flash de données seed. On force
  // isViewer=false tant que user n'est pas résolu, et on traite
  // isLoading=true dans les composants pour éviter les fallbacks.
  const isViewer = user !== undefined && role === "viewer";

  // Masquage UI (Phase 3) : % de méthode exposé + helper de seuil
  const methodAccess = userMethodAccess(role, user?.methodAccess ?? undefined);

  return {
    isLoading,
    isAuthenticated,
    user,
    signIn,
    signOut,
    // Role helpers
    role,
    isGod,
    isSuperAdmin,
    isMaster,
    isAdmin,
    isModerator,
    isViewer,
    // Method access helpers
    methodAccess,
    canAccess: (required: number) =>
      canAccess(required, role, user?.methodAccess ?? undefined),
  };
}
