import { createHash } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { Server, type Socket } from "socket.io";
import { z } from "zod";
import {
  CHAT_MESSAGE_MAX,
  GUEST_NAME_MAX,
  GUEST_NAME_MIN,
  getGame,
  isValidRoomCode,
  normalizeRoomCode,
  type AckResult,
  type ClientToServerEvents,
  type RoomErrorCode,
  type ServerToClientEvents,
} from "@nakamagames/shared";
import type { AppContext } from "../context";
import type { User } from "../db/schema";
import { SESSION_COOKIE } from "../auth/sessions";
import { VERSION } from "../app";
import { RoomError, type PlayerIdentity } from "../rooms/room";
import { toPublicUser } from "../users/repository";

interface SocketData {
  user: User | null;
  /** Identifiant public du joueur (compte : id utilisateur ; invité : dérivé de son jeton secret). */
  playerId: string | null;
  guestName?: string;
}

type IO = Server<ClientToServerEvents, ServerToClientEvents, object, SocketData>;
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, object, SocketData>;

const channel = (code: string) => `room:${code}`;

// --- Validation des données reçues (un client peut envoyer n'importe quoi) ---
const GuestToken = z.string().regex(/^[A-Za-z0-9_-]{20,64}$/);
const RoomCode = z.string().max(20).transform(normalizeRoomCode).refine(isValidRoomCode);
const Settings = z.object({
  maxPlayers: z.number().int().optional(),
  isPublic: z.boolean().optional(),
});
const CreatePayload = Settings.extend({ gameId: z.string().max(30) });
const GuestName = z
  .string()
  .transform((s) => s.replace(/\s+/g, " ").trim())
  .pipe(z.string().min(GUEST_NAME_MIN).max(GUEST_NAME_MAX));
const JoinPayload = z.object({ code: RoomCode, guestName: z.string().max(100).optional() });
const TargetPayload = z.object({ playerId: z.string().max(64) });
const ChatPayload = z.object({
  text: z
    .string()
    .transform((s) => s.trim())
    .pipe(z.string().min(1).max(CHAT_MESSAGE_MAX)),
});

/** Anti-spam du chat : 5 messages par fenêtre de 5 secondes et par joueur. */
class ChatLimiter {
  private readonly history = new Map<string, number[]>();
  allow(playerId: string, now = Date.now()): boolean {
    const recent = (this.history.get(playerId) ?? []).filter((t) => now - t < 5000);
    if (recent.length >= 5) {
      this.history.set(playerId, recent);
      return false;
    }
    recent.push(now);
    this.history.set(playerId, recent);
    return true;
  }
}

function guestPlayerId(token: string) {
  return "g_" + createHash("sha256").update(token).digest("base64url").slice(0, 22);
}

export function createRealtime(app: FastifyInstance, ctx: AppContext) {
  // Socket.IO partage le même serveur HTTP que Fastify.
  const io: IO = new Server(app.server, {
    path: "/socket.io",
    // Le front est servi sur la même origine (proxy Vite en dev, Caddy en prod) : pas de CORS.
    serveClient: false,
    maxHttpBufferSize: 16_000, // messages courts uniquement
  });
  const rooms = ctx.rooms;
  /** Socket actif de chaque joueur (un seul à la fois : le dernier onglet ouvert gagne). */
  const playerSockets = new Map<string, string>();
  const chatLimiter = new ChatLimiter();

  // Branche les notifications du gestionnaire de salons sur Socket.IO.
  rooms.setEvents({
    changed: (room) => io.to(channel(room.code)).emit("room:state", room.toState()),
    message: (room, message) => io.to(channel(room.code)).emit("chat:message", message),
    // Vue personnalisée par joueur (chacun voit si lui-même a trouvé, etc.).
    gameChanged: (room) => {
      for (const player of room.playerList()) {
        const socketId = playerSockets.get(player.id);
        const socket = socketId ? io.sockets.sockets.get(socketId) : undefined;
        socket?.emit("game:state", room.game ? room.game.snapshotFor(player.id) : null);
      }
    },
  });

  // Identification à la connexion : cookie de session (compte) ou jeton d'invité.
  io.use(async (socket, next) => {
    try {
      const cookies = app.parseCookie(socket.handshake.headers.cookie ?? "");
      const token = cookies[SESSION_COOKIE];
      const user = token ? ((await ctx.sessions.validate(token))?.user ?? null) : null;
      socket.data.user = user;
      if (user) {
        socket.data.playerId = user.id;
      } else {
        const guest = GuestToken.safeParse(
          (socket.handshake.auth as { guestToken?: unknown }).guestToken,
        );
        socket.data.playerId = guest.success ? guestPlayerId(guest.data) : null;
      }
      next();
    } catch (err) {
      app.log.error({ err }, "authentification socket échouée");
      next(new Error("erreur serveur"));
    }
  });

  function identityOf(socket: AppSocket, guestName?: string): PlayerIdentity | null {
    const { user, playerId } = socket.data;
    if (user) {
      const pub = toPublicUser(user);
      return {
        id: user.id,
        displayName: pub.displayName,
        avatarUrl: pub.avatarUrl,
        isGuest: false,
      };
    }
    if (!playerId || !guestName) return null;
    return { id: playerId, displayName: guestName, avatarUrl: null, isGuest: true };
  }

  /** Exécute une action et répond par un accusé { ok } ou { ok: false, error }. */
  function handle<T extends object>(
    socket: AppSocket,
    ack: ((r: AckResult<T>) => void) | undefined,
    action: () => T,
  ) {
    const reply = typeof ack === "function" ? ack : () => {};
    try {
      reply({ ok: true, ...action() });
    } catch (err) {
      if (err instanceof RoomError) return reply({ ok: false, error: err.code });
      if (err instanceof z.ZodError) return reply({ ok: false, error: "invalid" });
      app.log.error({ err, socket: socket.id }, "erreur dans un événement socket");
      reply({ ok: false, error: "invalid" satisfies RoomErrorCode });
    }
  }

  /** Associe ce socket au salon (et éjecte l'éventuel ancien onglet du même joueur). */
  function attach(socket: AppSocket, playerId: string, code: string) {
    const previous = playerSockets.get(playerId);
    if (previous && previous !== socket.id) {
      const old = io.sockets.sockets.get(previous);
      if (old) {
        for (const r of old.rooms) if (r.startsWith("room:")) old.leave(r);
        old.emit("room:left", { code, reason: "replaced" });
      }
    }
    for (const r of socket.rooms) if (r.startsWith("room:") && r !== channel(code)) socket.leave(r);
    socket.join(channel(code));
    playerSockets.set(playerId, socket.id);
  }

  function detach(playerId: string) {
    const socketId = playerSockets.get(playerId);
    playerSockets.delete(playerId);
    const socket = socketId ? io.sockets.sockets.get(socketId) : undefined;
    if (socket) for (const r of socket.rooms) if (r.startsWith("room:")) socket.leave(r);
    return socket;
  }

  io.on("connection", (socket) => {
    socket.emit("server:hello", { serverVersion: VERSION, serverTime: Date.now() });

    socket.on("client:ping", (ack) => {
      if (typeof ack === "function") ack(Date.now());
    });

    socket.on("room:create", (payload, ack) =>
      handle(socket, ack, () => {
        // Créer un salon nécessite un compte (les invités rejoignent seulement).
        const identity = socket.data.user ? identityOf(socket) : null;
        if (!identity) throw new RoomError("auth_required");
        const { gameId, ...settings } = CreatePayload.parse(payload);
        const game = getGame(gameId);
        if (!game) throw new RoomError("invalid");
        const room = rooms.create(identity, game.id, settings);
        attach(socket, identity.id, room.code);
        return { code: room.code };
      }),
    );

    socket.on("room:join", (payload, ack) =>
      handle(socket, ack, () => {
        const { code, guestName } = JoinPayload.parse(payload);
        let name: string | undefined;
        if (!socket.data.user) {
          if (!socket.data.playerId) throw new RoomError("auth_required");
          name = GuestName.parse(guestName ?? "");
        }
        const identity = identityOf(socket, name);
        if (!identity) throw new RoomError("auth_required");
        const room = rooms.get(code);
        if (!room) throw new RoomError("not_found");
        room.assertCanJoin(identity.id);
        attach(socket, identity.id, code);
        rooms.join(code, identity);
        return {
          state: room.toState(),
          you: identity.id,
          chat: room.chatHistory(),
          game: room.game ? room.game.snapshotFor(identity.id) : null,
        };
      }),
    );

    socket.on("room:leave", (ack) =>
      handle(socket, ack, () => {
        const playerId = socket.data.playerId;
        if (playerId && playerSockets.get(playerId) === socket.id) {
          detach(playerId);
          rooms.leave(playerId);
        }
        return {};
      }),
    );

    socket.on("room:settings", (payload, ack) =>
      handle(socket, ack, () => {
        rooms.updateSettings(requirePlayer(socket), Settings.parse(payload));
        return {};
      }),
    );

    socket.on("room:kick", (payload, ack) =>
      handle(socket, ack, () => {
        const { playerId: target } = TargetPayload.parse(payload);
        const room = rooms.kick(requirePlayer(socket), target);
        detach(target)?.emit("room:left", { code: room.code, reason: "kicked" });
        return {};
      }),
    );

    socket.on("room:transfer-host", (payload, ack) =>
      handle(socket, ack, () => {
        const { playerId: target } = TargetPayload.parse(payload);
        rooms.transferHost(requirePlayer(socket), target);
        return {};
      }),
    );

    socket.on("chat:send", (payload, ack) =>
      handle(socket, ack, () => {
        const playerId = requirePlayer(socket);
        const room = rooms.roomOf(playerId);
        const player = room?.getPlayer(playerId);
        if (!room || !player) throw new RoomError("not_in_room");
        const { text } = ChatPayload.parse(payload);
        if (!chatLimiter.allow(playerId)) throw new RoomError("rate_limited");
        if (!rooms.allowChat(room, playerId, text)) throw new RoomError("spoiler");
        const message = room.addChat({
          kind: "player",
          playerId,
          displayName: player.displayName,
          text,
        });
        io.to(channel(room.code)).emit("chat:message", message);
        return {};
      }),
    );

    // --- Parties ---
    socket.on("game:settings", (payload, ack) =>
      handle(socket, ack, () => {
        rooms.updateGameSettings(requirePlayer(socket), payload);
        return {};
      }),
    );

    socket.on("game:start", (ack) =>
      handle(socket, ack, () => {
        rooms.startGame(requirePlayer(socket));
        return {};
      }),
    );

    socket.on("game:stop", (ack) =>
      handle(socket, ack, () => {
        rooms.stopGame(requirePlayer(socket));
        return {};
      }),
    );

    socket.on("game:action", (payload, ack) =>
      handle(socket, ack, () => rooms.gameAction(requirePlayer(socket), payload)),
    );

    socket.on("disconnect", () => {
      const playerId = socket.data.playerId;
      // Seul le socket actif compte (un ancien onglet remplacé ne déclenche rien).
      if (playerId && playerSockets.get(playerId) === socket.id) {
        playerSockets.delete(playerId);
        rooms.disconnected(playerId);
      }
    });
  });

  /** Le joueur de ce socket, à condition que ce socket soit bien son socket actif. */
  function requirePlayer(socket: AppSocket): string {
    const playerId = socket.data.playerId;
    if (!playerId || playerSockets.get(playerId) !== socket.id) throw new RoomError("not_in_room");
    return playerId;
  }

  return io;
}
