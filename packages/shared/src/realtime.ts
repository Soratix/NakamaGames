// Contrat des événements Socket.IO, partagé client/serveur.
// Le serveur et le client sont typés avec ces interfaces : un événement mal nommé
// ou un mauvais format de données provoque une erreur de compilation.
// Le serveur revalide malgré tout chaque donnée reçue (un client peut être modifié).

import type { Ack, ChatMessage, RoomLeftReason, RoomSettings, RoomState } from "./rooms";

export interface ServerHello {
  serverVersion: string;
  serverTime: number;
}

/** Données d'authentification envoyées à la connexion (les comptes utilisent le cookie de session). */
export interface SocketAuth {
  /** Jeton secret propre au navigateur d'un invité (localStorage). Jamais diffusé aux autres. */
  guestToken?: string;
}

export interface JoinResult {
  state: RoomState;
  /** Identifiant public du joueur courant dans ce salon. */
  you: string;
  chat: ChatMessage[];
}

/** Événements envoyés par le serveur vers le client. */
export interface ServerToClientEvents {
  "server:hello": (payload: ServerHello) => void;
  "room:state": (state: RoomState) => void;
  /** Le joueur a été retiré du salon (exclusion, ou salon ouvert dans un autre onglet). */
  "room:left": (payload: { code: string; reason: RoomLeftReason }) => void;
  "chat:message": (message: ChatMessage) => void;
}

/** Événements envoyés par le client vers le serveur. */
export interface ClientToServerEvents {
  /** Mesure de latence : le serveur rappelle `ack` avec son horodatage. */
  "client:ping": (ack: (serverTime: number) => void) => void;

  "room:create": (
    payload: { gameId: string } & Partial<RoomSettings>,
    ack: Ack<{ code: string }>,
  ) => void;
  "room:join": (payload: { code: string; guestName?: string }, ack: Ack<JoinResult>) => void;
  "room:leave": (ack: Ack) => void;
  "room:settings": (payload: Partial<RoomSettings>, ack: Ack) => void;
  "room:kick": (payload: { playerId: string }, ack: Ack) => void;
  "room:transfer-host": (payload: { playerId: string }, ack: Ack) => void;

  "chat:send": (payload: { text: string }, ack: Ack) => void;
}
