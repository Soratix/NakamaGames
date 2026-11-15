import { useEffect } from "react";
import { useAuth } from "../auth/useAuth";
import { socketStore } from "./socketStore";

/** Ouvre la connexion temps réel une fois l'identité connue, et la renouvelle si elle change. */
export function SocketConnector() {
  const { user } = useAuth();
  const identity = user === undefined ? null : (user?.id ?? "guest");

  useEffect(() => {
    if (identity) socketStore.connect(identity);
  }, [identity]);

  return null;
}
