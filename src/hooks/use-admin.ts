import { api } from "@/convex/_generated/api";
import { useAuth } from "./use-auth";
import { useMutation, useQuery } from "convex/react";
import { useCallback } from "react";
import { toast } from "sonner";

export function useAdmin() {
  const { user } = useAuth();
  const users = useQuery(api.users.listAllUsers, { limit: 50 });
  const sessions = useQuery(api.users.mySessions, {});

  const updateRole = useMutation(api.users.updateUserRole);
  const resetPin = useMutation(api.users.resetUserPin);
  const disableUser = useMutation(api.users.disableUser);
  const enableUser = useMutation(api.users.enableUser);

  const isAdmin =
    user?.role === "god" ||
    user?.role === "super_admin" ||
    user?.role === "master" ||
    user?.role === "admin";
  const isSuperAdmin = user?.role === "god" || user?.role === "super_admin";

  const handleUpdateRole = useCallback(
    async (userId: string, role: string) => {
      try {
        await updateRole({ userId: userId as any, role: role as any });
        toast.success(`Rôle mis à jour → ${role}`);
      } catch (err: any) {
        toast.error(`Erreur: ${err.message}`);
      }
    },
    [updateRole],
  );

  const handleResetPin = useCallback(
    async (userId: string, newPin: string) => {
      try {
        await resetPin({ userId: userId as any, newPin });
        toast.success("PIN réinitialisé.");
      } catch (err: any) {
        toast.error(`Erreur: ${err.message}`);
      }
    },
    [resetPin],
  );

  const handleDisable = useCallback(
    async (userId: string, reason?: string) => {
      try {
        await disableUser({ userId: userId as any, reason });
        toast.info("Utilisateur désactivé.");
      } catch (err: any) {
        toast.error(`Erreur: ${err.message}`);
      }
    },
    [disableUser],
  );

  const handleEnable = useCallback(
    async (userId: string) => {
      try {
        await enableUser({ userId: userId as any });
        toast.success("Utilisateur réactivé.");
      } catch (err: any) {
        toast.error(`Erreur: ${err.message}`);
      }
    },
    [enableUser],
  );

  return {
    users: users ?? [],
    sessions: sessions ?? [],
    isLoading: users === undefined,
    isAdmin,
    isSuperAdmin,
    updateRole: handleUpdateRole,
    resetPin: handleResetPin,
    disableUser: handleDisable,
    enableUser: handleEnable,
  };
}
