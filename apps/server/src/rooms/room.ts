import { randomUUID } from "node:crypto";
import {
  DEFAULT_QUIZ_SETTINGS,
  ROOM_PLAYERS_MAX,
  ROOM_PLAYERS_MIN,
  type ChatMessage,
  type GameId,
  type GameSettings,
  type RoomErrorCode,
  type RoomPlayer,
  type RoomSettings,
  type RoomState,
  type RoomStatus,
} from "@nakamagames/shared";

import type { GameInstance } from "../games/types";

const CHAT_HISTORY = 50;

/** Identité d'un joueur, déterminée par le serveur (compte Discord ou invité). */
export interface PlayerIdentity {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  isGuest: boolean;
}

export class RoomError extends Error {
  constructor(public readonly code: RoomErrorCode) {
    super(code);
  }
}

/**
 * Un salon : joueurs, hôte, réglages et historique de chat.
 * Classe sans réseau ni minuterie : toute la logique se teste simplement.
 */
export class Room {
  hostId: string;
  settings: RoomSettings;
  status: RoomStatus = "lobby";
  /** Réglages de la partie (propres au jeu du salon). */
  gameSettings: GameSettings = { ...DEFAULT_QUIZ_SETTINGS, includeTags: [], excludeTags: [] };
  /** Partie en cours, ou terminée (résultats affichés) ; null avant la première partie. */
  game: GameInstance | null = null;
  /** Mémoire du jeu d'une partie à l'autre (ex. questions déjà posées). */
  readonly memory = new Map<string, unknown>();
  /** Ordre d'insertion = ordre d'arrivée (sert au choix du nouvel hôte). */
  private readonly players = new Map<string, RoomPlayer>();
  private readonly banned = new Set<string>();
  private readonly chat: ChatMessage[] = [];

  constructor(
    readonly code: string,
    readonly gameId: GameId,
    host: PlayerIdentity,
    settings: RoomSettings,
    private readonly now: () => number = Date.now,
  ) {
    this.hostId = host.id;
    this.settings = settings;
    this.addPlayer(host);
  }

  get size() {
    return this.players.size;
  }

  has(playerId: string) {
    return this.players.has(playerId);
  }

  getPlayer(playerId: string) {
    return this.players.get(playerId);
  }

  get host() {
    return this.players.get(this.hostId);
  }

  /** Vérifie qu'un joueur peut entrer (un joueur déjà présent peut toujours revenir). */
  assertCanJoin(playerId: string) {
    if (this.players.has(playerId)) return;
    if (this.banned.has(playerId)) throw new RoomError("banned");
    if (this.players.size >= this.settings.maxPlayers) throw new RoomError("full");
  }

  addPlayer(identity: PlayerIdentity): RoomPlayer {
    const existing = this.players.get(identity.id);
    if (existing) {
      // Retour d'un joueur : pseudo/avatar éventuellement mis à jour, place conservée.
      Object.assign(existing, {
        displayName: identity.displayName,
        avatarUrl: identity.avatarUrl,
        connected: true,
      });
      return existing;
    }
    const player: RoomPlayer = { ...identity, connected: true, joinedAt: this.now() };
    this.players.set(identity.id, player);
    return player;
  }

  /**
   * Retire un joueur ; si c'était l'hôte, le rôle passe au plus ancien joueur, par ordre de
   * préférence : compte connecté, invité connecté, puis n'importe qui.
   * (Un invité peut être hôte, mais ne pourra pas lancer de partie : voir assertCanStart.)
   */
  removePlayer(playerId: string): { removed: RoomPlayer | undefined; newHost: RoomPlayer | null } {
    const removed = this.players.get(playerId);
    if (!removed) return { removed: undefined, newHost: null };
    this.players.delete(playerId);

    let newHost: RoomPlayer | null = null;
    if (playerId === this.hostId && this.players.size > 0) {
      const all = [...this.players.values()];
      newHost =
        all.find((p) => p.connected && !p.isGuest) ?? all.find((p) => p.connected) ?? all[0]!;
      this.hostId = newHost.id;
    }
    return { removed, newHost };
  }

  /** Lancer une partie : réservé à l'hôte, et l'hôte doit avoir un compte Discord. */
  assertCanStart(playerId: string) {
    this.assertHost(playerId);
    if (this.players.get(playerId)?.isGuest) throw new RoomError("auth_required");
  }

  setConnected(playerId: string, connected: boolean) {
    const p = this.players.get(playerId);
    if (p) p.connected = connected;
  }

  assertHost(playerId: string) {
    if (!this.players.has(playerId)) throw new RoomError("not_in_room");
    if (playerId !== this.hostId) throw new RoomError("not_host");
  }

  /** Exclusion par l'hôte : le joueur ne pourra plus revenir dans ce salon. */
  kick(byId: string, targetId: string): RoomPlayer {
    this.assertHost(byId);
    if (targetId === byId) throw new RoomError("invalid");
    const target = this.players.get(targetId);
    if (!target) throw new RoomError("not_in_room");
    this.players.delete(targetId);
    this.banned.add(targetId);
    return target;
  }

  transferHost(byId: string, targetId: string): RoomPlayer {
    this.assertHost(byId);
    const target = this.players.get(targetId);
    if (!target || targetId === byId) throw new RoomError("invalid");
    this.hostId = targetId;
    return target;
  }

  updateSettings(byId: string, patch: Partial<RoomSettings>) {
    this.assertHost(byId);
    if (patch.maxPlayers !== undefined) {
      const max = patch.maxPlayers;
      if (!Number.isInteger(max) || max < ROOM_PLAYERS_MIN || max > ROOM_PLAYERS_MAX) {
        throw new RoomError("invalid");
      }
      // On ne peut pas descendre sous le nombre de joueurs présents.
      if (max < this.players.size) throw new RoomError("invalid");
      this.settings.maxPlayers = max;
    }
    if (patch.isPublic !== undefined) this.settings.isPublic = patch.isPublic;
  }

  addChat(message: Omit<ChatMessage, "id" | "at">): ChatMessage {
    const full: ChatMessage = { id: randomUUID(), at: this.now(), ...message };
    this.chat.push(full);
    if (this.chat.length > CHAT_HISTORY) this.chat.shift();
    return full;
  }

  system(text: string): ChatMessage {
    return this.addChat({ kind: "system", text });
  }

  chatHistory(): ChatMessage[] {
    return [...this.chat];
  }

  /** Joueurs dans l'ordre d'arrivée (copies). */
  playerList(): RoomPlayer[] {
    return [...this.players.values()].map((p) => ({ ...p }));
  }

  toState(): RoomState {
    return {
      code: this.code,
      gameId: this.gameId,
      hostId: this.hostId,
      status: this.status,
      ...this.settings,
      gameSettings: {
        ...this.gameSettings,
        includeTags: [...this.gameSettings.includeTags],
        excludeTags: [...this.gameSettings.excludeTags],
      },
      players: this.playerList(),
    };
  }
}
