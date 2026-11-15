import { describe, expect, it } from "vitest";
import { isValidRoomCode } from "@nakamagames/shared";
import { Room, type RoomError, type PlayerIdentity } from "./room";
import { generateRoomCode } from "./manager";

const p = (id: string, isGuest = false): PlayerIdentity => ({
  id,
  displayName: id.toUpperCase(),
  avatarUrl: null,
  isGuest,
});

const newRoom = (maxPlayers = 10) =>
  new Room("ABCDEF", "quiz", p("host"), { maxPlayers, isPublic: false });

const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as RoomError).code;
  }
  return null;
};

describe("Room", () => {
  it("place le créateur comme hôte et premier joueur", () => {
    const room = newRoom();
    expect(room.hostId).toBe("host");
    expect(room.toState().players.map((x) => x.id)).toEqual(["host"]);
  });

  it("refuse l'entrée quand le salon est complet, mais laisse revenir un membre", () => {
    const room = newRoom(2);
    room.addPlayer(p("a"));
    expect(code(() => room.assertCanJoin("b"))).toBe("full");
    expect(code(() => room.assertCanJoin("a"))).toBeNull();
  });

  it("transfère l'hôte au plus ancien joueur connecté quand l'hôte part", () => {
    const room = newRoom();
    room.addPlayer(p("a"));
    room.addPlayer(p("b"));
    room.setConnected("a", false);
    const { newHost } = room.removePlayer("host");
    expect(newHost?.id).toBe("b"); // « a » est déconnecté
    expect(room.hostId).toBe("b");
  });

  it("préfère un compte Discord à un invité pour le nouvel hôte", () => {
    const room = newRoom();
    room.addPlayer(p("guest", true));
    room.addPlayer(p("account"));
    expect(room.removePlayer("host").newHost?.id).toBe("account");
  });

  it("laisse un invité devenir hôte s'il n'y a plus de compte, sans pouvoir lancer", () => {
    const room = newRoom();
    room.addPlayer(p("guest", true));
    expect(code(() => room.assertCanStart("host"))).toBeNull();
    room.removePlayer("host");
    expect(room.hostId).toBe("guest");
    expect(code(() => room.assertCanStart("guest"))).toBe("auth_required");
  });

  it("à défaut, transfère au plus ancien même déconnecté", () => {
    const room = newRoom();
    room.addPlayer(p("a"));
    room.setConnected("a", false);
    expect(room.removePlayer("host").newHost?.id).toBe("a");
  });

  it("l'exclusion est réservée à l'hôte et empêche de revenir", () => {
    const room = newRoom();
    room.addPlayer(p("a"));
    room.addPlayer(p("b"));
    expect(code(() => room.kick("a", "b"))).toBe("not_host");
    expect(code(() => room.kick("host", "host"))).toBe("invalid");
    room.kick("host", "b");
    expect(room.has("b")).toBe(false);
    expect(code(() => room.assertCanJoin("b"))).toBe("banned");
  });

  it("valide les réglages", () => {
    const room = newRoom();
    room.addPlayer(p("a"));
    room.addPlayer(p("b"));
    expect(code(() => room.updateSettings("a", { isPublic: true }))).toBe("not_host");
    expect(code(() => room.updateSettings("host", { maxPlayers: 1 }))).toBe("invalid");
    expect(code(() => room.updateSettings("host", { maxPlayers: 17 }))).toBe("invalid");
    expect(code(() => room.updateSettings("host", { maxPlayers: 2 }))).toBe("invalid"); // 3 présents
    room.updateSettings("host", { maxPlayers: 3, isPublic: true });
    expect(room.settings).toEqual({ maxPlayers: 3, isPublic: true });
  });

  it("garde les 50 derniers messages du chat", () => {
    const room = newRoom();
    for (let i = 0; i < 60; i++) room.system(`m${i}`);
    const history = room.chatHistory();
    expect(history).toHaveLength(50);
    expect(history[0]?.text).toBe("m10");
  });
});

describe("generateRoomCode", () => {
  it("produit des codes valides de 6 caractères sans ambiguïté", () => {
    for (let i = 0; i < 200; i++) {
      const c = generateRoomCode();
      expect(isValidRoomCode(c)).toBe(true);
      expect(c).not.toMatch(/[IO01]/);
    }
  });
});
