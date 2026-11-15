import Fastify from "fastify";
import { Server } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents } from "@nakamagames/shared";
import { loadConfig } from "./config";

const VERSION = process.env.APP_VERSION ?? "dev";
const config = loadConfig();
const isDev = config.NODE_ENV === "development";

const app = Fastify({
  logger: {
    level: config.LOG_LEVEL,
    // En dev : logs lisibles. En prod : JSON compact (plus léger, exploitable par `docker logs`).
    ...(isDev && { transport: { target: "pino-pretty", options: { translateTime: "HH:MM:ss" } } }),
  },
  // Derrière Caddy : on fait confiance à l'en-tête X-Forwarded-For pour l'IP réelle.
  trustProxy: !isDev,
});

// --- API REST (tout est préfixé par /api, Caddy route ce préfixe vers ce serveur) ---
app.get("/api/health", async () => ({ status: "ok", version: VERSION }));

// --- Temps réel (Socket.IO partage le même serveur HTTP que Fastify) ---
const io = new Server<ClientToServerEvents, ServerToClientEvents>(app.server, {
  path: "/socket.io",
  // Le front est servi sur la même origine (proxy Vite en dev, Caddy en prod) : pas de CORS.
  serveClient: false,
});

io.on("connection", (socket) => {
  app.log.debug({ id: socket.id }, "socket connecté");
  socket.emit("server:hello", { serverVersion: VERSION, serverTime: Date.now() });

  socket.on("client:ping", (ack) => {
    if (typeof ack === "function") ack(Date.now());
  });

  socket.on("disconnect", (reason) => {
    app.log.debug({ id: socket.id, reason }, "socket déconnecté");
  });
});

// --- Arrêt propre (docker stop envoie SIGTERM) ---
async function shutdown(signal: string) {
  app.log.info(`${signal} reçu, arrêt en cours…`);
  await io.close();
  await app.close();
  process.exit(0);
}
process.once("SIGTERM", () => void shutdown("SIGTERM"));
process.once("SIGINT", () => void shutdown("SIGINT"));

try {
  await app.listen({ host: config.HOST, port: config.PORT });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
