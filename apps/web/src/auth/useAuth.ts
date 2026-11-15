import { use } from "react";
import { AuthContext, type AuthState } from "./AuthContext";

export function useAuth(): AuthState {
  const ctx = use(AuthContext);
  if (!ctx) throw new Error("useAuth doit être utilisé dans <AuthProvider>");
  return ctx;
}
