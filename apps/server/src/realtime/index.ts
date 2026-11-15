import type { FastifyInstance } from "fastify";
import { Server } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents } from "@nakamagames/shared";
import type { AppContext } from "../context";
import type { User } from "../db/schema";
import { SESSION_COOKIE } from "../auth/sessions";
import { VERSION } from "../app";

interface SocketData {
  user: User | null;
}

export function createRealtime(app: FastifyInstance, ctx: AppContext) {
  // Socket.IO partage le même serveur HTTP que Fastify.
  const io = new Server<ClientToServerEvents, ServerToClientEvents, object, SocketData>(
    app.server,
    {
      path: "/socket.io",
      // Le front est servi sur la même origine (proxy Vite en dev, Caddy en prod) : pas de CORS.
      serveClient: false,
    },
  );

  // Identification à la connexion : on relit le cookie de session envoyé avec la poignée de main.
  io.use(async (socket, next) => {
    try {
      const cookies = app.parseCookie(socket.handshake.headers.cookie ?? "");
      const token = cookies[SESSION_COOKIE];
      socket.data.user = token ? ((await ctx.sessions.validate(token))?.user ?? null) : null;
      next();
    } catch (err) {
      app.log.error({ err }, "authentification socket échouée");
      next(new Error("erreur serveur"));
    }
  });

  io.on("connection", (socket) => {
    app.log.debug({ id: socket.id, userId: socket.data.user?.id }, "socket connecté");
    socket.emit("server:hello", { serverVersion: VERSION, serverTime: Date.now() });

    socket.on("client:ping", (ack) => {
      if (typeof ack === "function") ack(Date.now());
    });

    socket.on("disconnect", (reason) => {
      app.log.debug({ id: socket.id, reason }, "socket déconnecté");
    });
  });

  return io;
}
