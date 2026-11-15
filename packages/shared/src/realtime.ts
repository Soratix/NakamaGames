// Contrat des événements Socket.IO, partagé client/serveur.
// Le serveur et le client sont typés avec ces interfaces : un événement mal nommé
// ou un mauvais format de données provoque une erreur de compilation.

export interface ServerHello {
  serverVersion: string;
  serverTime: number;
}

/** Événements envoyés par le serveur vers le client. */
export interface ServerToClientEvents {
  "server:hello": (payload: ServerHello) => void;
}

/** Événements envoyés par le client vers le serveur. */
export interface ClientToServerEvents {
  /** Mesure de latence : le serveur rappelle `ack` avec son horodatage. */
  "client:ping": (ack: (serverTime: number) => void) => void;
}
