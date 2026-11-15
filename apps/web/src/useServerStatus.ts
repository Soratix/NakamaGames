import { useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "@nakamagames/shared";

type Status =
  | { kind: "connecting" }
  | { kind: "error" }
  | { kind: "connected"; version: string; latencyMs: number | null };

/** Vérifie la liaison temps réel avec le serveur (squelette de l'étape 1). */
export function useServerStatus(): Status {
  const [status, setStatus] = useState<Status>({ kind: "connecting" });

  useEffect(() => {
    // Même origine que la page : le proxy (Vite ou Caddy) relaie vers le serveur Node.
    const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io({ path: "/socket.io" });
    let timer: ReturnType<typeof setInterval> | undefined;

    const measure = () => {
      const start = performance.now();
      socket.emit("client:ping", () => {
        const latencyMs = Math.round(performance.now() - start);
        setStatus((s) => (s.kind === "connected" ? { ...s, latencyMs } : s));
      });
    };

    socket.on("server:hello", ({ serverVersion }) => {
      setStatus({ kind: "connected", version: serverVersion, latencyMs: null });
      measure();
      clearInterval(timer);
      timer = setInterval(measure, 5000);
    });
    socket.on("connect_error", () => setStatus({ kind: "error" }));
    socket.on("disconnect", () => setStatus({ kind: "connecting" }));

    return () => {
      clearInterval(timer);
      socket.disconnect();
    };
  }, []);

  return status;
}
