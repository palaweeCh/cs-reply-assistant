import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useApi } from "../api/ApiContext";
import { readAdminToken, writeAdminToken } from "../api/token";
import { queryKeys } from "../hooks/queries";

export interface AdminAuth {
  /** True only when the stored token was confirmed by GET /api/admin/whoami. */
  isAdmin: boolean;
  hasToken: boolean;
  checking: boolean;
  /** Checks the token with the server first; stores it only when it is an admin token. */
  saveToken(token: string): Promise<boolean>;
  clearToken(): void;
  dialogOpen: boolean;
  openDialog(): void;
  closeDialog(): void;
}

const AdminAuthContext = createContext<AdminAuth | null>(null);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(() => readAdminToken());
  const [dialogOpen, setDialogOpen] = useState(false);

  const whoami = useQuery({
    queryKey: queryKeys.whoami(token),
    queryFn: () => api.whoami(),
    enabled: token !== null,
    staleTime: Infinity,
  });

  const saveToken = useCallback(
    async (candidate: string) => {
      const trimmed = candidate.trim();
      if (!trimmed) return false;
      const result = await api.whoami(trimmed);
      if (result.role !== "admin") return false;
      writeAdminToken(trimmed);
      queryClient.setQueryData(queryKeys.whoami(trimmed), result);
      setToken(trimmed);
      // Some admin reads depend on the role (e.g. query-log question text), so fetch them again.
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
      return true;
    },
    [api, queryClient],
  );

  const clearToken = useCallback(() => {
    writeAdminToken(null);
    setToken(null);
    void queryClient.invalidateQueries({ queryKey: ["admin"] });
  }, [queryClient]);

  const value = useMemo<AdminAuth>(
    () => ({
      isAdmin: token !== null && whoami.data?.role === "admin",
      hasToken: token !== null,
      checking: token !== null && whoami.isPending,
      saveToken,
      clearToken,
      dialogOpen,
      openDialog: () => setDialogOpen(true),
      closeDialog: () => setDialogOpen(false),
    }),
    [token, whoami.data, whoami.isPending, saveToken, clearToken, dialogOpen],
  );

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}

export function useAdminAuth(): AdminAuth {
  const value = useContext(AdminAuthContext);
  if (!value) throw new Error("useAdminAuth must be used inside <AdminAuthProvider>");
  return value;
}
