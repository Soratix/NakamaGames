import type { Config } from "./config";
import type { Database } from "./db/client";
import type { DiscordOAuthConfig } from "./auth/discord";
import type { SessionStore } from "./auth/sessions";
import type { RoomManager } from "./rooms/manager";
import type { QuizService } from "./games/quiz/service";
import type { UndercoverService } from "./games/undercover/service";
import type { BluffService } from "./games/bluff/service";

/** Dépendances partagées par les routes et le temps réel (facilite les tests). */
export interface AppContext {
  config: Config;
  db: Database;
  sessions: SessionStore;
  discord: DiscordOAuthConfig;
  rooms: RoomManager;
  /** Questions du quiz (base + banque en mémoire + stockage des images). */
  quiz: QuizService;
  /** Paires de mots d'Undercover. */
  undercover: UndercoverService;
  /** Mots du Bluff. */
  bluff: BluffService;
}
