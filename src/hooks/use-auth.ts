import { api } from "@/convex/_generated/api";
import { useAuthActions } from "@convex-dev/auth/react";
import { useConvexAuth, useQuery } from "convex/react";

export function useAuth() {
  const { isLoading: isAuthLoading, isAuthenticated } = useConvexAuth();
  const user = useQuery(api.users.currentUser);
  const { signIn, signOut } = useAuthActions();

  const isLoading = isAuthLoading || user === undefined;

  const role = (user?.role ?? "viewer") as string;
  const isSuperAdmin = role === "super_admin";
  const isAdmin = isSuperAdmin || role === "admin";
  const isModerator = isAdmin || role === "moderator";
  const isViewer = role === "viewer";

  return {
    isLoading,
    isAuthenticated,
    user,
    signIn,
    signOut,
    // Role helpers
    role,
    isSuperAdmin,
    isAdmin,
    isModerator,
    isViewer,
  };
}
