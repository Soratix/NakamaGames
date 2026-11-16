import path from "node:path";
import { dbConnection, loadConfig } from "./config";
import { QuestionBank } from "./games/quiz/bank";
import { createQuizModule } from "./games/quiz/module";
import { createDatabase, runMigrations } from "./db/client";
import { SessionStore } from "./auth/sessions";
import { buildApp } from "./app";
import { createRealtime } from "./realtime";
import { RoomManager } from "./rooms/manager";
import type { AppContext } from "./context";

const config = loadConfig();
const conn = dbConnection(config);

// Migrations SQL appliquées avant d'accepter la moindre requête.
try {
  await runMigrations(conn);
} catch (err) {
  // Message volontairement sobre : jamais de détails de connexion (mot de passe) dans les logs.
  const code = (err as { cause?: { code?: string } }).cause?.code ?? "inconnue";
  console.error(
    `Impossible de migrer la base ${conn.database} sur ${conn.host}:${conn.port} (cause : ${code}).`,
  );
  process.exit(1);
}

// Questions du quiz (content/quiz/*.csv|json). Les lignes invalides sont signalées et ignorées.
const { bank: quizBank, report } = await QuestionBank.load(path.resolve("content/quiz"));

const database = createDatabase(conn);
const ctx: AppContext = {
  config,
  db: database.db,
  sessions: new SessionStore(database.db),
  discord: {
    clientId: config.DISCORD_CLIENT_ID,
    clientSecret: config.DISCORD_CLIENT_SECRET,
    redirectUri: `${config.PUBLIC_URL}/api/auth/discord/callback`,
  },
  rooms: new RoomManager({
    games: new Map([
      ["quiz", createQuizModule({ bank: quizBank, mediaBaseUrl: config.MEDIA_BASE_URL })],
    ]),
  }),
  quizBank,
};

const app = await buildApp(ctx);
app.log.info(
  `quiz : ${report.questions} question(s) chargée(s) depuis ${report.files} fichier(s), ${quizBank.themes().length} thème(s)`,
);
for (const error of report.errors) app.log.warn(`quiz : ${error}`);
const io = createRealtime(app, ctx);

// Ménage horaire des sessions expirées.
const purgeTimer = setInterval(
  () => {
    ctx.sessions
      .purgeExpired()
      .then((n) => n > 0 && app.log.info(`${n} session(s) expirée(s) supprimée(s)`))
      .catch((err) => app.log.error({ err }, "purge des sessions échouée"));
  },
  60 * 60 * 1000,
);
purgeTimer.unref();

// --- Arrêt propre (docker stop envoie SIGTERM) ---
async function shutdown(signal: string) {
  app.log.info(`${signal} reçu, arrêt en cours…`);
  clearInterval(purgeTimer);
  ctx.rooms.dispose();
  await io.close();
  await app.close();
  await database.close();
  process.exit(0);
}
process.once("SIGTERM", () => void shutdown("SIGTERM"));
process.once("SIGINT", () => void shutdown("SIGINT"));

try {
  await app.listen({ host: config.API_HOST, port: config.API_PORT });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
