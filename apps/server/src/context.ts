import type { Config } from "./config";
import type { Database } from "./db/client";
import type { DiscordOAuthConfig } from "./auth/discord";
import type { SessionStore } from "./auth/sessions";
import type { RoomManager } from "./rooms/manager";

/** Dépendances partagées par les routes et le temps réel (facilite les tests). */
export interface AppContext {
  config: Config;
  db: Database;
  sessions: SessionStore;
  discord: DiscordOAuthConfig;
  rooms: RoomManager;
}
