import type { GameId, GameSettings } from "./games";

// --- Codes de salon ---
// Sans I, O, 0, 1 pour éviter les confusions quand on dicte le code.
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 6;

/** Met en forme une saisie utilisateur (« ab-c 12 3 » → « ABC123 »). */
export function normalizeRoomCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isValidRoomCode(code: string): boolean {
  if (code.length !== ROOM_CODE_LENGTH) return false;
  return [...code].every((c) => ROOM_CODE_ALPHABET.includes(c));
}

// --- Limites ---
export const ROOM_PLAYERS_MIN = 2;
export const ROOM_PLAYERS_MAX = 16;
export const ROOM_PLAYERS_DEFAULT = 10;
export const GUEST_NAME_MIN = 2;
export const GUEST_NAME_MAX = 20;
export const CHAT_MESSAGE_MAX = 300;
/** Délai pendant lequel un joueur déconnecté garde sa place (et l'hôte son rôle). */
export const RECONNECT_GRACE_MS = 30_000;

// --- État d'un salon, tel qu'envoyé aux clients ---
export type RoomStatus = "lobby" | "playing";

export interface RoomPlayer {
  /** Identifiant public du joueur (compte ou invité). */
  id: string;
  displayName: string;
  avatarUrl: string | null;
  isGuest: boolean;
  connected: boolean;
  joinedAt: number;
}

export interface RoomSettings {
  maxPlayers: number;
  isPublic: boolean;
}

export interface RoomState extends RoomSettings {
  code: string;
  gameId: GameId;
  hostId: string;
  status: RoomStatus;
  /** Réglages de la partie (propres au jeu), modifiables par l'hôte entre deux parties. */
  gameSettings: GameSettings;
  /** Dans l'ordre d'arrivée. */
  players: RoomPlayer[];
}

/**
 * Règle : seul un hôte connecté avec Discord peut lancer une partie.
 * Un invité peut devenir hôte (si les comptes sont partis) mais ne peut pas lancer.
 */
export function hostCanStartGame(state: Pick<RoomState, "hostId" | "players">): boolean {
  const host = state.players.find((p) => p.id === state.hostId);
  return host !== undefined && !host.isGuest;
}

export interface ChatMessage {
  id: string;
  at: number;
  kind: "player" | "system";
  playerId?: string;
  displayName?: string;
  text: string;
}

/** Aperçu d'un salon avant de le rejoindre (GET /api/rooms/:code). */
export interface RoomPreview {
  code: string;
  gameId: GameId;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  status: RoomStatus;
}

/** Salon public listé sur l'accueil (GET /api/rooms/public). */
export type PublicRoomSummary = RoomPreview;

export type RoomErrorCode =
  | "invalid"
  | "not_found"
  | "full"
  | "banned"
  | "auth_required"
  | "not_host"
  | "not_in_room"
  | "rate_limited"
  | "too_many_rooms"
  | "game_running"
  | "no_game"
  | "no_questions"
  | "spoiler"
  | "not_enough_players"
  | "no_words"
  | "not_your_turn"
  | "own_word"
  | "too_few_players"
  | "found_theme"
  | "no_bluff_words";

export const ROOM_ERROR_MESSAGES: Record<RoomErrorCode, string> = {
  invalid: "Requête invalide.",
  not_found: "Ce salon n'existe pas (ou plus).",
  full: "Ce salon est complet.",
  banned: "Tu as été exclu de ce salon.",
  auth_required: "Connecte-toi avec Discord pour faire ça.",
  not_host: "Seul l'hôte peut faire ça.",
  not_in_room: "Tu n'es pas dans ce salon.",
  rate_limited: "Doucement ! Réessaie dans quelques secondes.",
  too_many_rooms: "Trop de salons ouverts en ce moment, réessaie plus tard.",
  game_running: "Impossible pendant une partie.",
  no_game: "Aucune partie en cours.",
  no_questions: "Aucune question disponible pour ces thèmes.",
  spoiler: "Message bloqué : il contient la réponse 😉",
  not_enough_players:
    "Pas assez de joueurs : il en faut au moins 3, et plus de civils que d'imposteurs.",
  no_words: "Aucune paire de mots disponible.",
  not_your_turn: "Ce n'est pas ton tour.",
  own_word: "Ton indice ne peut pas contenir ton mot 😉",
  too_few_players: "Pas assez de joueurs pour lancer la partie.",
  found_theme: "Le thème de ce joueur a déjà été trouvé.",
  no_bluff_words: "Aucun mot disponible pour le Bluff.",
};

export type RoomLeftReason = "kicked" | "replaced";

/** Réponse (accusé de réception) des actions Socket.IO. */
export type AckResult<T = object> = ({ ok: true } & T) | { ok: false; error: RoomErrorCode };
export type Ack<T = object> = (result: AckResult<T>) => void;
