import { createContext, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { PublicUser } from "@nakamagames/shared";
import { api } from "../api";

export interface AuthState {
  /** undefined = chargement en cours, null = non connecté. */
  user: PublicUser | null | undefined;
  /** Accès à l'administration (gestion des questions). */
  isAdmin: boolean;
  logout: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

export const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null | undefined>(undefined);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    api
      .me()
      .then((r) => {
        setUser(r.user);
        setIsAdmin(r.isAdmin);
      })
      .catch(() => setUser(null));
  }, []);

  const logout = useCallback(async () => {
    await api.logout();
    setUser(null);
    setIsAdmin(false);
  }, []);

  const deleteAccount = useCallback(async () => {
    await api.deleteAccount();
    setUser(null);
    setIsAdmin(false);
  }, []);

  const value = useMemo(
    () => ({ user, isAdmin, logout, deleteAccount }),
    [user, isAdmin, logout, deleteAccount],
  );
  return <AuthContext value={value}>{children}</AuthContext>;
}
