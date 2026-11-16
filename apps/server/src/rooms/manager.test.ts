import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@nakamagames/shared";
import { QuestionBank } from "../games/quiz/bank";
import { createQuizModule } from "../games/quiz/module";
import { RoomManager } from "./manager";
import type { PlayerIdentity } from "./room";

const p = (id: string): PlayerIdentity => ({
  id,
  displayName: id,
  avatarUrl: null,
  isGuest: false,
});

describe("RoomManager", () => {
  let messages: string[];
  let manager: RoomManager;

  beforeEach(() => {
    vi.useFakeTimers();
    messages = [];
    manager = new RoomManager({
      games: new Map([
        ["quiz", createQuizModule({ bank: new QuestionBank(), mediaBaseUrl: "https://m" })],
      ]),
      graceMs: 30_000,
      events: {
        changed: () => {},
        message: (_r, m: ChatMessage) => messages.push(m.text),
        gameChanged: () => {},
      },
    });
  });
  afterEach(() => {
    manager.dispose();
    vi.useRealTimers();
  });

  it("crée un salon et le supprime quand le dernier joueur part", () => {
    const room = manager.create(p("host"), "quiz");
    expect(manager.get(room.code)).toBe(room);
    manager.leave("host");
    expect(manager.get(room.code)).toBeUndefined();
  });

  it("un joueur n'est que dans un salon à la fois", () => {
    const r1 = manager.create(p("host1"), "quiz");
    const r2 = manager.create(p("host2"), "quiz");
    manager.join(r1.code, p("a"));
    manager.join(r2.code, p("a"));
    expect(r1.has("a")).toBe(false);
    expect(manager.roomOf("a")).toBe(r2);
  });

  it("garde la place d'un joueur déconnecté pendant le délai de grâce", () => {
    const room = manager.create(p("host"), "quiz");
    manager.join(room.code, p("a"));
    manager.disconnected("a");
    expect(room.getPlayer("a")?.connected).toBe(false);

    vi.advanceTimersByTime(29_000);
    const { rejoined } = manager.join(room.code, p("a"));
    expect(rejoined).toBe(true);
    expect(room.getPlayer("a")?.connected).toBe(true);

    vi.advanceTimersByTime(10_000); // l'ancienne minuterie ne doit plus agir
    expect(room.has("a")).toBe(true);
  });

  it("transfère l'hôte après 30 s de déconnexion", () => {
    const room = manager.create(p("host"), "quiz");
    manager.join(room.code, p("a"));
    manager.disconnected("host");
    expect(room.hostId).toBe("host"); // garde son rôle pendant le délai

    vi.advanceTimersByTime(30_000);
    expect(room.has("host")).toBe(false);
    expect(room.hostId).toBe("a");
    expect(messages).toContain("host a quitté le salon (déconnecté).");
    expect(messages).toContain("a est le nouvel hôte.");
  });

  it("supprime le salon si tout le monde se déconnecte durablement", () => {
    const room = manager.create(p("host"), "quiz");
    manager.disconnected("host");
    vi.advanceTimersByTime(30_000);
    expect(manager.get(room.code)).toBeUndefined();
  });

  it("ne liste que les salons publics non complets", () => {
    const pub = manager.create(p("h1"), "quiz", { isPublic: true, maxPlayers: 2 });
    manager.create(p("h2"), "quiz"); // privé
    expect(manager.listPublic().map((r) => r.code)).toEqual([pub.code]);
    manager.join(pub.code, p("a")); // complet
    expect(manager.listPublic()).toEqual([]);
  });

  it("refuse des réglages invalides à la création sans quitter le salon actuel", () => {
    const room = manager.create(p("host"), "quiz");
    expect(() => manager.create(p("host"), "quiz", { maxPlayers: 99 })).toThrow();
    expect(manager.roomOf("host")).toBe(room);
  });
});
