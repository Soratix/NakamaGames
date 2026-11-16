import { useSyncExternalStore } from "react";
import { io, type Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "@nakamagames/shared";

export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

interface Snapshot {
  socket: AppSocket | null;
  connected: boolean;
  /** Code du salon dont le joueur fait partie (pour le bandeau « revenir au salon »). */
  currentRoom: string | null;
}

const GUEST_TOKEN_KEY = "ng_guest_token";

/** Écart entre l'horloge du serveur et celle du navigateur (pour des chronos synchronisés). */
let clockOffset = 0;

/** Heure du serveur estimée (ms), pour comparer aux échéances envoyées par le serveur. */
export function serverNow(): number {
  return Date.now() + clockOffset;
}

/** Mesure l'écart d'horloge : heure serveur + moitié de l'aller-retour réseau. */
function syncClock(socket: AppSocket) {
  const sentAt = Date.now();
  socket.emit("client:ping", (serverTime) => {
    const receivedAt = Date.now();
    clockOffset = serverTime + (receivedAt - sentAt) / 2 - receivedAt;
  });
}

/** Jeton secret d'invité, propre à ce navigateur : permet de retrouver sa place après une coupure. */
function guestToken(): string {
  let token = localStorage.getItem(GUEST_TOKEN_KEY);
  if (!token || !/^[A-Za-z0-9_-]{20,64}$/.test(token)) {
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    token = btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    localStorage.setItem(GUEST_TOKEN_KEY, token);
  }
  return token;
}

/**
 * Connexion Socket.IO unique pour toute l'application, exposée aux composants React
 * via useSyncExternalStore (« magasin » externe auquel les composants s'abonnent).
 */
class SocketStore {
  private snapshot: Snapshot = { socket: null, connected: false, currentRoom: null };
  private readonly listeners = new Set<() => void>();
  private identity: string | null = null;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;

  private update(patch: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((l) => l());
  }

  /** (Re)connecte avec l'identité courante : id du compte, ou « guest ». Sans effet si inchangée. */
  connect(identity: string) {
    if (identity === this.identity) return;
    this.snapshot.socket?.disconnect();
    this.identity = identity;

    const socket: AppSocket = io({ path: "/socket.io", auth: { guestToken: guestToken() } });
    socket.on("connect", () => {
      syncClock(socket);
      this.update({ connected: true });
    });
    socket.on("disconnect", () => this.update({ connected: false }));
    socket.on("room:left", ({ code }) => {
      if (this.snapshot.currentRoom === code) this.update({ currentRoom: null });
    });
    this.update({ socket, connected: false, currentRoom: null });
  }

  setCurrentRoom(code: string | null) {
    if (code !== this.snapshot.currentRoom) this.update({ currentRoom: code });
  }
}

export const socketStore = new SocketStore();

export function useSocketState(): Snapshot {
  return useSyncExternalStore(socketStore.subscribe, socketStore.getSnapshot);
}
