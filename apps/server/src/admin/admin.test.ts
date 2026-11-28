// Tests de l'administration : contrôle d'accès, validation, envoi d'image (vraie conversion
// sharp + stockage local dans un dossier temporaire). Pas de base de données requise.
import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../app";
import { parseConfig } from "../config";
import type { AppContext } from "../context";
import type { User } from "../db/schema";
import type { SessionStore } from "../auth/sessions";
import { QuestionBank } from "../games/quiz/bank";
import { QuizService } from "../games/quiz/service";
import { UndercoverService } from "../games/undercover/service";
import { WordBank } from "../games/undercover/words";
import { BluffService } from "../games/bluff/service";
import { BluffWordBank } from "../games/bluff/words";
import { LocalMediaStore } from "../media/store";
import { RoomManager } from "../rooms/manager";

const user = (id: string, discordId: string): User => ({
  id,
  discordId,
  username: id,
  displayName: id,
  avatarHash: null,
  createdAt: new Date(),
  lastLoginAt: new Date(),
});
const admin = user("11111111-1111-4111-8111-111111111111", "999");
const player = user("22222222-2222-4222-8222-222222222222", "111");

const sessions = {
  validate: async (token: string) => {
    const u = token === "admin" ? admin : token === "player" ? player : null;
    return u ? { user: u, expiresAt: new Date(), renewed: false } : null;
  },
} as unknown as SessionStore;

let app: FastifyInstance;
let mediaDir: string;
const ORIGIN = "http://localhost:5173";

beforeAll(async () => {
  mediaDir = await mkdtemp(path.join(os.tmpdir(), "media-"));
  const config = parseConfig({
    NODE_ENV: "test",
    LOG_LEVEL: "fatal",
    POSTGRES_USER: "x",
    POSTGRES_PASSWORD: "x",
    POSTGRES_DB: "x",
    DISCORD_CLIENT_ID: "1",
    DISCORD_CLIENT_SECRET: "x",
    SESSION_SECRET: "x".repeat(40),
    ADMIN_DISCORD_IDS: " 999 , pas-un-id ",
  });
  if (!config.success) throw config.error;
  const bank = new QuestionBank();
  const ctx: AppContext = {
    config: config.data,
    db: {} as AppContext["db"],
    sessions,
    discord: { clientId: "1", clientSecret: "x", redirectUri: "http://localhost/cb" },
    rooms: new RoomManager({ games: new Map() }),
    quiz: new QuizService({} as AppContext["db"], bank, new LocalMediaStore(mediaDir)),
    undercover: new UndercoverService({} as AppContext["db"], new WordBank()),
    bluff: new BluffService({} as AppContext["db"], new BluffWordBank()),
  };
  app = await buildApp(ctx);
});

afterAll(async () => {
  await app.close();
  await rm(mediaDir, { recursive: true, force: true });
});

const as = (token?: string) => (token ? { cookie: `ng_session=${token}` } : {});

describe("administration des questions", () => {
  it("indique qui est admin dans /api/auth/me", async () => {
    const me = await app.inject({ url: "/api/auth/me", headers: as("admin") });
    expect(me.json()).toMatchObject({ isAdmin: true });
    const other = await app.inject({ url: "/api/auth/me", headers: as("player") });
    expect(other.json()).toMatchObject({ isAdmin: false });
  });

  it("refuse les anonymes (401) et les non-admins (403)", async () => {
    const anon = await app.inject({ url: "/api/admin/quiz/questions" });
    expect(anon.statusCode).toBe(401);
    const notAdmin = await app.inject({ url: "/api/admin/quiz/questions", headers: as("player") });
    expect(notAdmin.statusCode).toBe(403);
    const post = await app.inject({
      method: "POST",
      url: "/api/admin/quiz/questions",
      headers: { ...as("player"), origin: ORIGIN },
      payload: { theme: "x", prompt: "xxx", answers: ["y"], image: null, credit: null },
    });
    expect(post.statusCode).toBe(403);
  });

  it("valide la question avant tout enregistrement", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/admin/quiz/questions",
      headers: { ...as("admin"), origin: ORIGIN },
      payload: { theme: "Manga", prompt: "Quel anime ?", answers: [], image: null, credit: null },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/réponse/);

    const badImage = await app.inject({
      method: "POST",
      url: "/api/admin/quiz/questions",
      headers: { ...as("admin"), origin: ORIGIN },
      payload: {
        theme: "M",
        prompt: "Q ?",
        answers: ["a"],
        image: "../../etc/passwd",
        credit: null,
      },
    });
    expect(badImage.statusCode).toBe(400);
  });

  it("convertit une image envoyée en WebP 1280 px et la sert", async () => {
    const png = await sharp({
      create: { width: 3000, height: 1500, channels: 3, background: "#7c3aed" },
    })
      .png()
      .toBuffer();
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(png)], { type: "image/png" }), "perso.png");
    const res = await app.inject({
      method: "POST",
      url: "/api/admin/quiz/images",
      headers: { ...as("admin"), origin: ORIGIN },
      payload: form,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.image).toMatch(/^quiz\/[A-Za-z0-9_-]{16}\.webp$/);
    expect(body).toMatchObject({ width: 1280, height: 640 });
    expect(body.url).toBe(`/api/media/${body.image}`);
    expect(await readdir(path.join(mediaDir, "quiz"))).toHaveLength(1);

    const served = await app.inject({ url: body.url });
    expect(served.statusCode).toBe(200);
    expect(served.headers["content-type"]).toBe("image/webp");
    expect((await sharp(served.rawPayload).metadata()).format).toBe("webp");
  });

  it("refuse un fichier qui n'est pas une image", async () => {
    const form = new FormData();
    form.append("file", new Blob(["pas une image"], { type: "image/png" }), "faux.png");
    const res = await app.inject({
      method: "POST",
      url: "/api/admin/quiz/images",
      headers: { ...as("admin"), origin: ORIGIN },
      payload: form,
    });
    expect(res.statusCode).toBe(400);
  });

  it("ne sert pas de fichier hors du dossier des médias", async () => {
    const res = await app.inject({ url: "/api/media/quiz/..%2F..%2Fpackage.json" });
    expect(res.statusCode).toBe(404);
  });
});

describe("administration d'Undercover", () => {
  it("réserve les paires de mots aux admins et les valide avant enregistrement", async () => {
    const notAdmin = await app.inject({
      url: "/api/admin/undercover/pairs",
      headers: as("player"),
    });
    expect(notAdmin.statusCode).toBe(403);
    const post = (payload: unknown) =>
      app.inject({
        method: "POST",
        url: "/api/admin/undercover/pairs",
        headers: { ...as("admin"), origin: ORIGIN },
        payload: payload as object,
      });
    const empty = await post({ wordA: "Chat", wordB: "  " });
    expect(empty.statusCode).toBe(400);
    const same = await post({ wordA: "Café", wordB: "cafe" });
    expect(same.statusCode).toBe(400);
    expect(same.json().error).toMatch(/différents/);
    const long = await post({ wordA: "x".repeat(41), wordB: "y" });
    expect(long.statusCode).toBe(400);
  });
});

describe("administration du Bluff", () => {
  it("réserve les mots aux admins et les valide avant enregistrement", async () => {
    const notAdmin = await app.inject({ url: "/api/admin/bluff/words", headers: as("player") });
    expect(notAdmin.statusCode).toBe(403);
    const post = (payload: unknown) =>
      app.inject({
        method: "POST",
        url: "/api/admin/bluff/words",
        headers: { ...as("admin"), origin: ORIGIN },
        payload: payload as object,
      });
    const empty = await post({ word: "Callipyge", definition: "  " });
    expect(empty.statusCode).toBe(400);
    const long = await post({ word: "Callipyge", definition: "x".repeat(201) });
    expect(long.statusCode).toBe(400);
    expect(long.json().error).toMatch(/200 caractères/);
  });
});
