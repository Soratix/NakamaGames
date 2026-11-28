import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ListeSnapshot } from "@nakamagames/shared";
import { RoomManager } from "../../rooms/manager";
import type { PlayerIdentity, Room } from "../../rooms/room";
import { createListeModule } from "./module";

const player = (id: string): PlayerIdentity => ({
  id,
  displayName: id.toUpperCase(),
  avatarUrl: null,
  isGuest: false,
});

const THEMES: Record<string, string> = {
  host: "fruits rouges",
  bob: "animaux de la ferme",
  cid: "capitales européennes",
};

describe("partie de la Liste", () => {
  let manager: RoomManager;
  let room: Room;
  let messages: string[];

  const snap = (id: string) => room.game!.snapshotFor(id) as ListeSnapshot;
  const act = (id: string, payload: unknown) => manager.gameAction(id, payload);
  const turn = () => snap("host").turnPlayerId!;

  function setup(ids: string[]) {
    room = manager.create(player(ids[0]!), "liste");
    for (const id of ids.slice(1)) manager.join(room.code, player(id));
  }

  function writeThemes(ids: string[]) {
    for (const id of ids) act(id, { type: "theme", text: THEMES[id]! });
  }

  beforeEach(() => {
    messages = [];
    manager = new RoomManager({
      games: new Map([["liste", createListeModule()]]),
      events: {
        changed: () => {},
        gameChanged: () => {},
        message: (_r, m) => messages.push(m.text),
      },
    });
  });

  afterEach(() => manager.dispose());

  it("refuse de lancer seul, puis attend tous les thèmes", () => {
    setup(["host"]);
    expect(() => manager.startGame("host")).toThrow("too_few_players");
    manager.join(room.code, player("bob"));
    manager.join(room.code, player("cid"));
    manager.startGame("host");

    act("host", { type: "theme", text: "  fruits   rouges " });
    expect(snap("host").phase).toBe("themes");
    expect(snap("host").yourTheme).toBe("fruits rouges");
    // Les autres voient que le thème est prêt, pas son contenu.
    const seen = snap("bob").players.find((p) => p.playerId === "host")!;
    expect(seen).toMatchObject({ ready: true, theme: null });

    act("bob", { type: "theme", text: THEMES.bob });
    act("cid", { type: "theme", text: THEMES.cid });
    expect(snap("host").phase).toBe("turn");
    expect(snap("host").turnPlayerId).not.toBeNull();
  });

  it("mot proposé, jugé par les autres, puis thème deviné et validé", () => {
    setup(["host", "bob", "cid"]);
    manager.startGame("host");
    writeThemes(["host", "bob", "cid"]);

    const a = turn();
    const [b, c] = ["host", "bob", "cid"].filter((id) => id !== a) as [string, string];
    expect(() => act(b, { type: "word", text: "Paris" })).toThrow("not_your_turn");

    act(a, { type: "word", text: "Paris" });
    expect(snap(a).phase).toBe("judging");
    expect(() => act(a, { type: "judge", fits: true })).toThrow("invalid");
    act(b, { type: "judge", fits: true });
    // Réponse cachée aux autres pendant le jugement.
    const pending = snap(c).words[0]!.answers.find((x) => x.playerId === b)!;
    expect(pending).toMatchObject({ answered: true, fits: null });
    act(c, { type: "judge", fits: false });

    const s = snap(a);
    expect(s.phase).toBe("turn");
    expect(s.turnWordDone).toBe(true);
    expect(s.words[0]!.answers.find((x) => x.playerId === b)!.fits).toBe(true);
    expect(() => act(a, { type: "word", text: "Lyon" })).toThrow("invalid");

    // Proposition approximative : la cible valide.
    act(a, { type: "guess", target: b, text: "un truc" });
    expect(snap(a).phase).toBe("guessing");
    expect(() => act(a, { type: "validate", correct: true })).toThrow("not_your_turn");
    act(b, { type: "validate", correct: true });

    const after = snap(c);
    expect(after.phase).toBe("turn");
    expect(after.turnPlayerId).not.toBe(a);
    const found = after.players.find((p) => p.playerId === b)!;
    expect(found).toMatchObject({ found: true, foundBy: a, theme: THEMES[b] });
    expect(after.players.find((p) => p.playerId === a)!.score).toBe(1);
  });

  it("valide d'office une proposition identique et termine quand tout est trouvé", () => {
    setup(["host", "bob"]);
    manager.startGame("host");
    writeThemes(["host", "bob"]);

    const a = turn();
    const b = a === "host" ? "bob" : "host";
    // Deviner directement (réglage par défaut), avec une faute de frappe.
    expect(act(a, { type: "guess", target: b, text: THEMES[b]!.replace("s", "") })).toEqual({
      correct: true,
    });
    expect(snap(a).turnPlayerId).toBe(b);

    act(b, { type: "word", text: "fraise" });
    act(a, { type: "judge", fits: a === "host" });
    act(b, { type: "guess", target: a, text: "n'importe quoi" });
    act(a, { type: "validate", correct: false });
    expect(snap(a).turnPlayerId).toBe(b);

    act(b, { type: "guess", target: a, text: THEMES[a]! });
    const end = snap(b);
    expect(end.phase).toBe("results");
    expect(end.players.every((p) => p.theme !== null)).toBe(true);
    expect(room.status).toBe("lobby");
  });

  it("sans deviner direct, il faut d'abord proposer un mot", () => {
    setup(["host", "bob"]);
    manager.updateGameSettings("host", { directGuess: false });
    expect(() => manager.updateGameSettings("host", { autre: 1 })).toThrow("invalid");
    manager.startGame("host");
    writeThemes(["host", "bob"]);
    const a = turn();
    const b = a === "host" ? "bob" : "host";
    expect(() => act(a, { type: "guess", target: b, text: "x" })).toThrow("invalid");
    expect(() => act(a, { type: "pass" })).toThrow("invalid");
    act(a, { type: "word", text: "vache" });
    act(b, { type: "judge", fits: false });
    act(a, { type: "pass" });
    expect(turn()).toBe(b);
  });

  it("ne filtre pas le chat (un refus confirmerait un thème caché)", () => {
    setup(["host", "bob"]);
    manager.startGame("host");
    writeThemes(["host", "bob"]);
    expect(manager.allowChat(room, "bob", "c'est des Fruits rouges ?")).toBe(true);
    expect(manager.allowChat(room, "bob", "bonne chance")).toBe(true);
  });

  it("un départ fait passer le tour et la partie continue", () => {
    setup(["host", "bob", "cid"]);
    manager.startGame("host");
    writeThemes(["host", "bob", "cid"]);
    const a = turn();
    manager.leave(a);
    const rest = ["host", "bob", "cid"].filter((id) => id !== a);
    const s = snap(rest[0]!);
    expect(s.phase).toBe("turn");
    expect(rest).toContain(s.turnPlayerId);
    expect(messages.some((m) => m.includes("a quitté la partie"))).toBe(true);
  });

  it("l'hôte peut débloquer le jugement et terminer la partie", () => {
    setup(["host", "bob", "cid"]);
    manager.startGame("host");
    writeThemes(["host", "bob", "cid"]);
    const a = turn();
    act(a, { type: "word", text: "pomme" });
    expect(() => act("bob", { type: "skip" })).toThrow("not_host");
    act("host", { type: "skip" });
    expect(snap("host").phase).toBe("turn");
    act("host", { type: "end" });
    expect(snap("host").phase).toBe("results");
  });
});
