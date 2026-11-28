import type {
  GameActionResult,
  GameId,
  GameSettings,
  GameSnapshot,
  RoomPlayer,
} from "@nakamagames/shared";

// Contrat commun à tous les mini-jeux. Le salon (Room/RoomManager) ne connaît que ces
// interfaces : ajouter un jeu = écrire un GameModule et l'enregistrer dans le registre.

/** Ce que le salon met à disposition d'une partie en cours. */
export interface GameHost {
  /** Joueurs actuellement dans le salon (ordre d'arrivée). */
  players(): RoomPlayer[];
  /** Hôte actuel du salon. */
  hostId(): string;
  /** L'état a changé : le salon envoie snapshotFor(joueur) à chacun. */
  changed(): void;
  /** Message système dans le chat du salon. */
  message(text: string): void;
  /** La partie est terminée (le salon repasse en attente). */
  finished(): void;
}

export interface GameInstance {
  readonly running: boolean;
  start(): void;
  /** État de la partie tel que le voit ce joueur (sans les informations cachées). */
  snapshotFor(playerId: string): GameSnapshot;
  /** Action d'un joueur (ex. proposition de réponse). Lève une RoomError si refusée. */
  action(playerId: string, payload: unknown): GameActionResult;
  /** Le message de chat peut-il être diffusé ? (ex. anti-spoiler) */
  allowChat(playerId: string, text: string): boolean;
  /** Arrivée, départ, déconnexion ou reconnexion d'un joueur. */
  playersChanged(): void;
  /** Arrêt immédiat (annule les minuteries). */
  dispose(): void;
}

export interface GameModule {
  id: GameId;
  defaultSettings(): GameSettings;
  /** Applique une modification de réglages (validée) ; lève RoomError("invalid") sinon. */
  mergeSettings(current: GameSettings, patch: unknown): GameSettings;
  /**
   * Crée une partie. `memory` persiste d'une partie à l'autre dans le même salon
   * (ex. questions déjà posées).
   */
  create(host: GameHost, settings: GameSettings, memory: Map<string, unknown>): GameInstance;
}

export type GameRegistry = ReadonlyMap<GameId, GameModule>;
