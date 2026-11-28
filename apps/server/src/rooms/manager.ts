import { randomInt } from "node:crypto";
import {
  RECONNECT_GRACE_MS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ROOM_PLAYERS_DEFAULT,
  type ChatMessage,
  type GameActionResult,
  type GameId,
  type PublicRoomSummary,
  type RoomPreview,
  type RoomSettings,
} from "@nakamagames/shared";
import type { GameHost, GameModule, GameRegistry } from "../games/types";
import { Room, RoomError, type PlayerIdentity } from "./room";

/** Notifications émises par le gestionnaire (branchées sur Socket.IO par la couche temps réel). */
export interface RoomEvents {
  /** L'état du salon a changé : à diffuser à ses membres. */
  changed(room: Room): void;
  /** Nouveau message (système) dans le salon. */
  message(room: Room, message: ChatMessage): void;
  /** L'état de la partie a changé : à envoyer à chaque joueur (vue personnalisée). */
  gameChanged(room: Room): void;
}

export interface RoomManagerOptions {
  games: GameRegistry;
  events?: RoomEvents;
  graceMs?: number;
  maxRooms?: number;
  now?: () => number;
}

export function generateRoomCode(): string {
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

/**
 * Tous les salons en cours, en mémoire (un seul processus serveur : pas besoin de Redis).
 * Un joueur est dans un salon au plus : en rejoindre un autre le fait quitter le précédent.
 */
export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly playerRoom = new Map<string, string>();
  private readonly graceTimers = new Map<string, NodeJS.Timeout>();
  private events: RoomEvents;
  private readonly games: GameRegistry;
  private readonly graceMs: number;
  private readonly maxRooms: number;
  private readonly now: () => number;

  constructor(opts: RoomManagerOptions) {
    this.games = opts.games;
    this.events = opts.events ?? { changed: () => {}, message: () => {}, gameChanged: () => {} };
    this.graceMs = opts.graceMs ?? RECONNECT_GRACE_MS;
    this.maxRooms = opts.maxRooms ?? 200;
    this.now = opts.now ?? Date.now;
  }

  /** Branche les notifications (fait par la couche temps réel au démarrage). */
  setEvents(events: RoomEvents) {
    this.events = events;
  }

  get roomCount() {
    return this.rooms.size;
  }

  get(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  /** Salon actuel d'un joueur. */
  roomOf(playerId: string): Room | undefined {
    const code = this.playerRoom.get(playerId);
    return code ? this.rooms.get(code) : undefined;
  }

  create(host: PlayerIdentity, gameId: GameId, settings: Partial<RoomSettings> = {}): Room {
    if (this.rooms.size >= this.maxRooms) throw new RoomError("too_many_rooms");
    const module = this.module(gameId);

    let code: string;
    do code = generateRoomCode();
    while (this.rooms.has(code));

    const room = new Room(
      code,
      gameId,
      host,
      {
        maxPlayers: settings.maxPlayers ?? ROOM_PLAYERS_DEFAULT,
        isPublic: settings.isPublic ?? false,
      },
      this.now,
    );
    room.gameSettings = module.defaultSettings();
    // Réglages validés par la même règle que les modifications ultérieures (lève une erreur si invalides).
    if (settings.maxPlayers !== undefined) room.updateSettings(host.id, settings);

    this.leave(host.id); // quitte son salon précédent éventuel
    this.rooms.set(code, room);
    this.playerRoom.set(host.id, code);
    return room;
  }

  /** Fait entrer (ou revenir) un joueur. `rejoined` = il était déjà membre du salon. */
  join(code: string, identity: PlayerIdentity): { room: Room; rejoined: boolean } {
    const room = this.rooms.get(code);
    if (!room) throw new RoomError("not_found");
    room.assertCanJoin(identity.id);

    if (this.playerRoom.get(identity.id) !== code) this.leave(identity.id);
    this.clearGrace(identity.id);

    const rejoined = room.has(identity.id);
    room.addPlayer(identity);
    this.playerRoom.set(identity.id, code);
    if (!rejoined)
      this.events.message(room, room.system(`${identity.displayName} a rejoint le salon.`));
    this.events.changed(room);
    room.game?.playersChanged();
    return { room, rejoined };
  }

  /** Départ volontaire (ou fin du délai de reconnexion). */
  leave(playerId: string, reason: "left" | "timeout" = "left"): void {
    this.clearGrace(playerId);
    const code = this.playerRoom.get(playerId);
    if (!code) return;
    this.playerRoom.delete(playerId);
    const room = this.rooms.get(code);
    if (!room) return;

    const { removed, newHost } = room.removePlayer(playerId);
    if (room.size === 0) {
      room.game?.dispose();
      this.rooms.delete(code);
      return;
    }
    if (removed) {
      const suffix = reason === "timeout" ? " (déconnecté)" : "";
      this.events.message(room, room.system(`${removed.displayName} a quitté le salon${suffix}.`));
    }
    if (newHost)
      this.events.message(room, room.system(`${newHost.displayName} est le nouvel hôte.`));
    this.events.changed(room);
    room.game?.playersChanged();
  }

  /** Connexion perdue : le joueur garde sa place pendant le délai de grâce. */
  disconnected(playerId: string): void {
    const room = this.roomOf(playerId);
    if (!room) return;
    room.setConnected(playerId, false);
    this.events.changed(room);
    room.game?.playersChanged();
    this.clearGrace(playerId);
    const timer = setTimeout(() => this.leave(playerId, "timeout"), this.graceMs);
    timer.unref?.();
    this.graceTimers.set(playerId, timer);
  }

  kick(byId: string, targetId: string): Room {
    const room = this.requireRoomOf(byId);
    const target = room.kick(byId, targetId);
    this.clearGrace(targetId);
    this.playerRoom.delete(targetId);
    this.events.message(room, room.system(`${target.displayName} a été exclu du salon.`));
    this.events.changed(room);
    room.game?.playersChanged();
    return room;
  }

  transferHost(byId: string, targetId: string): void {
    const room = this.requireRoomOf(byId);
    const target = room.transferHost(byId, targetId);
    this.events.message(room, room.system(`${target.displayName} est le nouvel hôte.`));
    this.events.changed(room);
  }

  updateSettings(byId: string, patch: Partial<RoomSettings>): void {
    const room = this.requireRoomOf(byId);
    room.updateSettings(byId, patch);
    this.events.changed(room);
  }

  // --- Parties ---

  updateGameSettings(byId: string, patch: unknown): void {
    const room = this.requireRoomOf(byId);
    room.assertHost(byId);
    if (room.game?.running) throw new RoomError("game_running");
    room.gameSettings = this.module(room.gameId).mergeSettings(room.gameSettings, patch);
    this.events.changed(room);
  }

  startGame(byId: string): void {
    const room = this.requireRoomOf(byId);
    room.assertCanStart(byId);
    if (room.game?.running) throw new RoomError("game_running");

    const game = this.module(room.gameId).create(
      this.gameHost(room),
      room.gameSettings,
      room.memory,
    );
    room.game?.dispose();
    room.game = game;
    room.status = "playing";
    this.events.message(room, room.system("La partie commence !"));
    this.events.changed(room);
    game.start();
  }

  stopGame(byId: string): void {
    const room = this.requireRoomOf(byId);
    room.assertHost(byId);
    if (!room.game?.running) throw new RoomError("no_game");
    room.game.dispose();
    room.game = null;
    room.status = "lobby";
    this.events.message(room, room.system("Partie arrêtée par l'hôte."));
    this.events.changed(room);
    this.events.gameChanged(room);
  }

  gameAction(playerId: string, payload: unknown): GameActionResult {
    const room = this.requireRoomOf(playerId);
    if (!room.game?.running) throw new RoomError("no_game");
    return room.game.action(playerId, payload);
  }

  /** Le message peut-il être diffusé dans le chat ? (anti-spoiler pendant une question) */
  allowChat(room: Room, playerId: string, text: string): boolean {
    return !room.game?.running || room.game.allowChat(playerId, text);
  }

  preview(code: string): RoomPreview | undefined {
    const room = this.rooms.get(code);
    return room ? toPreview(room) : undefined;
  }

  listPublic(): PublicRoomSummary[] {
    return [...this.rooms.values()]
      .filter((r) => r.settings.isPublic && r.size < r.settings.maxPlayers)
      .map(toPreview);
  }

  /** Arrêt du serveur : annule les minuteries et les parties. */
  dispose(): void {
    for (const t of this.graceTimers.values()) clearTimeout(t);
    this.graceTimers.clear();
    for (const room of this.rooms.values()) room.game?.dispose();
  }

  private module(gameId: GameId): GameModule {
    const module = this.games.get(gameId);
    if (!module) throw new RoomError("invalid");
    return module;
  }

  /** Ce que la partie peut faire sur son salon. */
  private gameHost(room: Room): GameHost {
    return {
      players: () => room.playerList(),
      hostId: () => room.hostId,
      changed: () => this.events.gameChanged(room),
      message: (text) => this.events.message(room, room.system(text)),
      finished: () => {
        room.status = "lobby";
        this.events.message(room, room.system("Partie terminée !"));
        this.events.changed(room);
      },
    };
  }

  private requireRoomOf(playerId: string): Room {
    const room = this.roomOf(playerId);
    if (!room) throw new RoomError("not_in_room");
    return room;
  }

  private clearGrace(playerId: string) {
    const t = this.graceTimers.get(playerId);
    if (t) {
      clearTimeout(t);
      this.graceTimers.delete(playerId);
    }
  }
}

function toPreview(room: Room): RoomPreview {
  return {
    code: room.code,
    gameId: room.gameId,
    hostName: room.host?.displayName ?? "?",
    playerCount: room.size,
    maxPlayers: room.settings.maxPlayers,
    status: room.status,
  };
}
