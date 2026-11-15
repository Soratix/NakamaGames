import { createContext, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { PublicUser } from "@nakamagames/shared";
import { api } from "../api";

export interface AuthState {
  /** undefined = chargement en cours, null = non connecté. */
  user: PublicUser | null | undefined;
  logout: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

export const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null | undefined>(undefined);

  useEffect(() => {
    api
      .me()
      .then((r) => setUser(r.user))
      .catch(() => setUser(null));
  }, []);

  const logout = useCallback(async () => {
    await api.logout();
    setUser(null);
  }, []);

  const deleteAccount = useCallback(async () => {
    await api.deleteAccount();
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, logout, deleteAccount }), [user, logout, deleteAccount]);
  return <AuthContext value={value}>{children}</AuthContext>;
}
