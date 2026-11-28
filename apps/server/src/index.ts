import path from "node:path";
import { dbConnection, loadConfig } from "./config";
import { QuestionBank, parseQuestionDir } from "./games/quiz/bank";
import { createQuizModule } from "./games/quiz/module";
import { QuizService } from "./games/quiz/service";
import { createBluffModule } from "./games/bluff/module";
import { BluffService } from "./games/bluff/service";
import { BluffWordBank } from "./games/bluff/words";
import { createListeModule } from "./games/liste/module";
import { createUndercoverModule } from "./games/undercover/module";
import { UndercoverService } from "./games/undercover/service";
import { WordBank } from "./games/undercover/words";
import { FtpMediaStore, LocalMediaStore } from "./media/store";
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

const database = createDatabase(conn);

// Stockage des images : FTP vers OVH si configuré, sinon sur le serveur lui-même.
const media =
  config.MEDIA_FTP_HOST && config.MEDIA_FTP_USER && config.MEDIA_FTP_PASSWORD
    ? new FtpMediaStore({
        host: config.MEDIA_FTP_HOST,
        user: config.MEDIA_FTP_USER,
        password: config.MEDIA_FTP_PASSWORD,
        dir: config.MEDIA_FTP_DIR,
        secure: config.MEDIA_FTP_SECURE,
        publicBase: config.MEDIA_BASE_URL,
      })
    : new LocalMediaStore(config.MEDIA_LOCAL_DIR);

// Questions du quiz : en base. Au tout premier démarrage (table vide), import des fichiers
// d'exemple de content/quiz pour avoir de quoi jouer.
const quizBank = new QuestionBank();
const quiz = new QuizService(database.db, quizBank, media);
const startupNotes: string[] = [];
if ((await quiz.count()) === 0) {
  const seed = await parseQuestionDir(path.resolve("content/quiz"));
  const { imported } = await quiz.importMany(seed.questions);
  startupNotes.push(`quiz : base vide, ${imported} question(s) d'exemple importée(s)`);
  startupNotes.push(...seed.errors.map((e) => `quiz : ${e}`));
}
await quiz.reload();

// Paires de mots d'Undercover : en base (paires de départ insérées par la migration).
const words = new WordBank();
const undercover = new UndercoverService(database.db, words);
await undercover.reload();

// Mots du Bluff : en base (mots de départ insérés par la migration).
const bluffWords = new BluffWordBank();
const bluff = new BluffService(database.db, bluffWords);
await bluff.reload();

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
      ["quiz", createQuizModule({ bank: quizBank, mediaBaseUrl: media.publicBase })],
      ["undercover", createUndercoverModule({ words })],
      ["liste", createListeModule()],
      ["bluff", createBluffModule({ words: bluffWords })],
    ]),
  }),
  quiz,
  undercover,
  bluff,
};

const app = await buildApp(ctx);
for (const note of startupNotes) app.log.info(note);
app.log.info(
  `quiz : ${quizBank.size} question(s), ${quizBank.tags().length} tag(s) utilisé(s) ; undercover : ${words.size} paire(s) ; bluff : ${bluffWords.size} mot(s) ; images : ${media.kind === "ftp" ? `FTP → ${media.publicBase}` : `locales (${config.MEDIA_LOCAL_DIR})`} ; ${config.ADMIN_DISCORD_IDS.length} admin(s)`,
);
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
