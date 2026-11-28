// Test d'intégration : vrai serveur Fastify + Socket.IO, vrais clients socket.io-client.
// La base de données est remplacée par une fausse table de sessions (aucun Postgres requis).
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { io as connect, type Socket } from "socket.io-client";
import type {
  AckResult,
  ChatMessage,
  ClientToServerEvents,
  GameSnapshot,
  JoinResult,
  QuizSnapshot,
  RoomState,
  ServerToClientEvents,
} from "@nakamagames/shared";
import { buildApp } from "../app";
import { parseConfig } from "../config";
import type { AppContext } from "../context";
import type { User } from "../db/schema";
import type { SessionStore } from "../auth/sessions";
import { RoomManager } from "../rooms/manager";
import { QuestionBank } from "../games/quiz/bank";
import { createQuizModule } from "../games/quiz/module";
import { QuizService } from "../games/quiz/service";
import { UndercoverService } from "../games/undercover/service";
import { WordBank } from "../games/undercover/words";
import { BluffService } from "../games/bluff/service";
import { BluffWordBank } from "../games/bluff/words";
import { LocalMediaStore } from "../media/store";
import { createRealtime } from "./index";

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

const alice: User = {
  id: "11111111-1111-4111-8111-111111111111",
  discordId: "80351110224678912",
  username: "alice",
  displayName: "Alice",
  avatarHash: null,
  createdAt: new Date(),
  lastLoginAt: new Date(),
};

const fakeSessions = {
  validate: async (token: string) =>
    token === "session-alice" ? { user: alice, expiresAt: new Date(), renewed: false } : null,
} as unknown as SessionStore;

let url: string;
let cleanup: () => Promise<void>;
const clients: Client[] = [];

beforeAll(async () => {
  const config = parseConfig({
    NODE_ENV: "test",
    LOG_LEVEL: "fatal",
    POSTGRES_USER: "x",
    POSTGRES_PASSWORD: "x",
    POSTGRES_DB: "x",
    DISCORD_CLIENT_ID: "1",
    DISCORD_CLIENT_SECRET: "x",
    SESSION_SECRET: "x".repeat(40),
  });
  if (!config.success) throw config.error;
  const quizBank = new QuestionBank(
    ["Canberra", "Au", "Loire"].map((answer, i) => ({
      id: `q${i}`,
      tags: ["geo"],
      prompt: `Question ${answer} ?`,
      answers: [answer],
      image: null,
      credit: null,
    })),
    [{ id: "geo", name: "Géo" }],
  );
  const ctx: AppContext = {
    config: config.data,
    db: {} as AppContext["db"],
    sessions: fakeSessions,
    discord: { clientId: "1", clientSecret: "x", redirectUri: "http://localhost/cb" },
    rooms: new RoomManager({
      graceMs: 200,
      games: new Map([
        [
          "quiz",
          createQuizModule({
            bank: quizBank,
            mediaBaseUrl: "https://m",
            timings: { countdownMs: 50, revealMs: 50 },
          }),
        ],
      ]),
    }),
    quiz: new QuizService({} as AppContext["db"], quizBank, new LocalMediaStore("unused")),
    undercover: new UndercoverService({} as AppContext["db"], new WordBank()),
    bluff: new BluffService({} as AppContext["db"], new BluffWordBank()),
  };
  const app = await buildApp(ctx);
  const ioServer = createRealtime(app, ctx);
  await app.listen({ host: "127.0.0.1", port: 0 });
  url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  cleanup = async () => {
    clients.forEach((c) => c.disconnect());
    ctx.rooms.dispose();
    await ioServer.close();
    await app.close();
  };
});

afterAll(() => cleanup());

function client(opts: { session?: string; guestToken?: string } = {}): Promise<Client> {
  const c: Client = connect(url, {
    path: "/socket.io",
    transports: ["websocket"],
    forceNew: true,
    auth: opts.guestToken ? { guestToken: opts.guestToken } : {},
    extraHeaders: opts.session ? { cookie: `ng_session=${opts.session}` } : {},
  });
  clients.push(c);
  return new Promise((resolve, reject) => {
    c.once("connect", () => resolve(c));
    c.once("connect_error", reject);
  });
}

/** Appelle un événement avec accusé de réception et renvoie la réponse. */
function call<T>(c: Client, event: keyof ClientToServerEvents, payload?: unknown) {
  return new Promise<AckResult<T>>((resolve) => {
    const emit = c.emit as unknown as (...args: unknown[]) => void;
    if (payload === undefined) emit.call(c, event, resolve);
    else emit.call(c, event, payload, resolve);
  });
}

function next<E extends keyof ServerToClientEvents>(c: Client, event: E) {
  return new Promise<Parameters<ServerToClientEvents[E]>[0]>((resolve) => {
    c.once(event, ((arg: never) => resolve(arg)) as never);
  });
}

const token = (n: number) => `guest-token-${n}-abcdefghijklmnop`;

describe("salons en temps réel", () => {
  it("parcours complet : création, invités, chat, exclusion, transfert d'hôte", async () => {
    const host = await client({ session: "session-alice" });

    // Un invité ne peut pas créer de salon.
    const guest1 = await client({ guestToken: token(1) });
    expect(await call(guest1, "room:create", { gameId: "quiz" })).toEqual({
      ok: false,
      error: "auth_required",
    });

    const created = await call<{ code: string }>(host, "room:create", {
      gameId: "quiz",
      maxPlayers: 4,
    });
    expect(created.ok).toBe(true);
    const roomCode = created.ok ? created.code : "";

    // Aperçu REST du salon.
    const preview = await (await fetch(`${url}/api/rooms/${roomCode.toLowerCase()}`)).json();
    expect(preview).toMatchObject({ code: roomCode, hostName: "Alice", playerCount: 1 });

    // Invité : pseudo obligatoire et validé.
    expect(await call(guest1, "room:join", { code: roomCode })).toEqual({
      ok: false,
      error: "invalid",
    });
    const hostSeesJoin = next(host, "room:state");
    const joined = await call<JoinResult>(guest1, "room:join", {
      code: roomCode,
      guestName: "  Bob   le   pirate ",
    });
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;
    expect(joined.state.players.map((p) => p.displayName)).toEqual(["Alice", "Bob le pirate"]);
    expect(joined.you).toMatch(/^g_/);
    expect(joined.you).not.toContain(token(1)); // le jeton secret n'est jamais exposé
    expect((await hostSeesJoin).players).toHaveLength(2);

    // Chat diffusé à tous.
    const hostGetsChat = next(host, "chat:message");
    expect(await call(guest1, "chat:send", { text: "  Salut !  " })).toEqual({ ok: true });
    const msg = (await hostGetsChat) as ChatMessage;
    expect(msg).toMatchObject({ kind: "player", displayName: "Bob le pirate", text: "Salut !" });

    // Seul l'hôte gère le salon.
    expect(await call(guest1, "room:settings", { isPublic: true })).toEqual({
      ok: false,
      error: "not_host",
    });

    // Exclusion : l'invité est prévenu et ne peut plus revenir.
    const kicked = next(guest1, "room:left");
    expect(await call(host, "room:kick", { playerId: joined.you })).toEqual({ ok: true });
    expect(await kicked).toEqual({ code: roomCode, reason: "kicked" });
    expect(await call(guest1, "room:join", { code: roomCode, guestName: "Bob" })).toEqual({
      ok: false,
      error: "banned",
    });

    // Transfert d'hôte vers un second invité.
    const guest2 = await client({ guestToken: token(2) });
    const j2 = await call<JoinResult>(guest2, "room:join", { code: roomCode, guestName: "Chloé" });
    if (!j2.ok) throw new Error("join échoué");
    const newState = next(guest2, "room:state");
    expect(await call(host, "room:transfer-host", { playerId: j2.you })).toEqual({ ok: true });
    expect(((await newState) as RoomState).hostId).toBe(j2.you);
  });

  it("un nouvel onglet remplace l'ancien sans dupliquer le joueur", async () => {
    const host = await client({ session: "session-alice" });
    const created = await call<{ code: string }>(host, "room:create", { gameId: "quiz" });
    if (!created.ok) throw new Error("création échouée");

    const tab1 = await client({ guestToken: token(3) });
    await call(tab1, "room:join", { code: created.code, guestName: "Dan" });
    const tab2 = await client({ guestToken: token(3) });
    const replaced = next(tab1, "room:left");
    const j = await call<JoinResult>(tab2, "room:join", { code: created.code, guestName: "Dan" });
    expect(await replaced).toEqual({ code: created.code, reason: "replaced" });
    expect(j.ok && j.state.players.filter((p) => p.displayName === "Dan")).toHaveLength(1);
  });

  it("partie de quiz : thèmes, lancement, réponses, anti-spoiler, fin", async () => {
    const tags = await (await fetch(`${url}/api/games/quiz/tags`)).json();
    expect(tags).toEqual({ tags: [{ id: "geo", name: "Géo", count: 3 }], total: 3 });
    const filtered = await (await fetch(`${url}/api/games/quiz/count?exclude=geo`)).json();
    expect(filtered).toEqual({ count: 0 });

    const host = await client({ session: "session-alice" });
    const created = await call<{ code: string }>(host, "room:create", { gameId: "quiz" });
    if (!created.ok) throw new Error("création échouée");
    const guest = await client({ guestToken: token(5) });
    const joined = await call<JoinResult>(guest, "room:join", {
      code: created.code,
      guestName: "Fanny",
    });
    if (!joined.ok) throw new Error("join échoué");
    expect(joined.game).toBeNull();

    expect(await call(guest, "game:start")).toEqual({ ok: false, error: "not_host" });
    expect(await call(host, "game:settings", { questionCount: 3, timePerQuestion: 10 })).toEqual({
      ok: true,
    });

    // Attend la première question (après le compte à rebours).
    const firstQuestion = new Promise<QuizSnapshot>((resolve) => {
      const onState = (s: GameSnapshot | null) => {
        if (s?.gameId === "quiz" && s.phase === "question") {
          guest.off("game:state", onState);
          resolve(s);
        }
      };
      guest.on("game:state", onState);
    });
    expect(await call(host, "game:start")).toEqual({ ok: true });
    const question = await firstQuestion;
    const answer = question.question!.prompt.replace(/^Question (.+) \?$/, "$1");

    // Le chat refuse la réponse pendant la question.
    expect(await call(guest, "chat:send", { text: `facile, ${answer}` })).toEqual({
      ok: false,
      error: "spoiler",
    });

    expect(await call(guest, "game:action", { type: "answer", text: "zzz" })).toEqual({
      ok: true,
      correct: false,
    });
    const res = await call<{ correct: boolean; points: number }>(guest, "game:action", {
      type: "answer",
      text: answer.toLowerCase(),
    });
    expect(res).toMatchObject({ ok: true, correct: true, points: 100 });

    // L'hôte arrête la partie : tout le monde reçoit un état vide.
    const cleared = next(guest, "game:state");
    expect(await call(host, "game:stop")).toEqual({ ok: true });
    expect(await cleared).toBeNull();
  });

  it("refuse un code de salon inconnu ou invalide", async () => {
    const guest = await client({ guestToken: token(4) });
    expect(await call(guest, "room:join", { code: "ZZZZZZ", guestName: "Eve" })).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await call(guest, "room:join", { code: "nope", guestName: "Eve" })).toEqual({
      ok: false,
      error: "invalid",
    });
  });
});
