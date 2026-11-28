import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BluffSettings, BluffSnapshot } from "@nakamagames/shared";
import { RoomManager } from "../../rooms/manager";
import type { PlayerIdentity, Room } from "../../rooms/room";
import { createBluffModule } from "./module";
import { BluffWordBank } from "./words";

const player = (id: string): PlayerIdentity => ({
  id,
  displayName: id.toUpperCase(),
  avatarUrl: null,
  isGuest: false,
});

const TIMINGS = { wordMs: 1000, revealMs: 2000 };
const WORDS = [
  { id: "w1", word: "Callipyge", definition: "Qui a de belles fesses" },
  { id: "w2", word: "Pétrichor", definition: "Odeur de la terre après la pluie" },
  { id: "w3", word: "Glabelle", definition: "Espace entre les sourcils" },
  { id: "w4", word: "Ferret", definition: "Embout au bout d'un lacet" },
  { id: "w5", word: "Vespéral", definition: "Qui se rapporte au soir" },
  { id: "w6", word: "Gnomon", definition: "Tige d'un cadran solaire" },
];

describe("partie de Bluff", () => {
  let manager: RoomManager;
  let room: Room;
  let messages: string[];

  const snap = (id: string) => room.game!.snapshotFor(id) as BluffSnapshot;
  const act = (id: string, payload: unknown) => manager.gameAction(id, payload);
  const trueOption = (id: string) => {
    const word = WORDS.find((w) => w.word === snap(id).word)!;
    return snap(id).options.find((o) => o.text === word.definition)!;
  };
  const optionOf = (viewer: string, author: string) =>
    snap(viewer).options.find((o) => o.text === `def de ${author}`)!;

  function setup(ids: string[], settings: Partial<BluffSettings> = {}) {
    room = manager.create(player(ids[0]!), "bluff");
    for (const id of ids.slice(1)) manager.join(room.code, player(id));
    manager.updateGameSettings(ids[0]!, { decoys: false, ...settings });
  }

  /** Lance la partie et passe l'affichage du mot. */
  function start() {
    manager.startGame(room.hostId);
    vi.advanceTimersByTime(TIMINGS.wordMs);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    messages = [];
    manager = new RoomManager({
      games: new Map([
        ["bluff", createBluffModule({ words: new BluffWordBank(WORDS), timings: TIMINGS })],
      ]),
      events: {
        changed: () => {},
        gameChanged: () => {},
        message: (_r, m) => messages.push(m.text),
      },
    });
  });

  afterEach(() => {
    manager.dispose();
    vi.useRealTimers();
  });

  it("valide les réglages et refuse de jouer seul", () => {
    setup(["host"]);
    expect(() => manager.startGame("host")).toThrow("too_few_players");
    expect(() => manager.updateGameSettings("host", { rounds: 2 })).toThrow("invalid");
    expect(() => manager.updateGameSettings("host", { writeTime: 10 })).toThrow("invalid");
    manager.updateGameSettings("host", { rounds: 3, writeTime: 0, voteTime: 30 });
    manager.join(room.code, player("bob"));
    expect(() => manager.startGame("host")).not.toThrow();
  });

  it("cache la vraie définition, mélange les définitions et compte les points", () => {
    setup(["host", "bob", "cid"], { rounds: 3 });
    start();
    expect(snap("host").phase).toBe("write");
    expect(snap("host").definition).toBeNull();
    expect(snap("host").options).toEqual([]);

    for (const id of ["host", "bob", "cid"]) act(id, { type: "define", text: `def de ${id}` });
    const s = snap("bob");
    expect(s.phase).toBe("vote");
    expect(s.options).toHaveLength(4);
    expect(s.options.every((o) => o.author === null && o.voters === null)).toBe(true);
    expect(s.options.filter((o) => o.mine).map((o) => o.text)).toEqual(["def de bob"]);

    // On ne vote pas pour sa propre définition.
    expect(() => act("bob", { type: "vote", option: optionOf("bob", "bob").id })).toThrow(
      "invalid",
    );
    act("host", { type: "vote", option: trueOption("host").id });
    act("bob", { type: "vote", option: optionOf("bob", "host").id });
    act("cid", { type: "vote", option: optionOf("cid", "host").id });

    const r = snap("host");
    expect(r.phase).toBe("reveal");
    expect(r.definition).not.toBeNull();
    // host : +2 (vraie définition) +2 (bob et cid piégés).
    expect(r.lastRound!.points).toEqual([
      { playerId: "host", points: 4 },
      { playerId: "bob", points: 0 },
      { playerId: "cid", points: 0 },
    ]);
    expect(optionOf("host", "host").voters!.sort()).toEqual(["bob", "cid"]);
    expect(optionOf("host", "host").author).toEqual({ kind: "player", playerId: "host" });
    expect(trueOption("host").author).toEqual({ kind: "true" });

    vi.advanceTimersByTime(TIMINGS.revealMs + TIMINGS.wordMs);
    expect(snap("host").round).toBe(2);
    expect(snap("host").phase).toBe("write");
    expect(snap("host").yourDefinition).toBeNull();
  });

  it("recopier la vraie définition : +2 sans voter, sans doublon ni retour en arrière", () => {
    setup(["host", "bob", "cid"]);
    start();
    // Ancienne action « Je connais » : n'existe plus.
    expect(() => act("host", { type: "know", text: "des fesses superbes" })).toThrow("invalid");
    const word = WORDS.find((w) => w.word === snap("bob").word)!;
    act("bob", { type: "define", text: `${word.definition.toUpperCase()} !` });
    expect(snap("bob").yourKnew).toBe(true);
    // Il sait maintenant que c'est la bonne : impossible de la changer en fausse définition.
    expect(() => act("bob", { type: "define", text: "def de bob" })).toThrow("invalid");
    act("host", { type: "define", text: "def de host" });
    act("cid", { type: "define", text: "def de cid" });

    const s = snap("cid");
    expect(s.phase).toBe("vote");
    expect(s.options).toHaveLength(3);
    expect(s.players.filter((p) => p.knew).map((p) => p.playerId)).toEqual(["bob"]);
    expect(() => act("bob", { type: "vote", option: trueOption("bob").id })).toThrow("invalid");
    act("host", { type: "vote", option: optionOf("host", "cid").id });
    act("cid", { type: "vote", option: trueOption("cid").id });

    const r = snap("host");
    expect(r.phase).toBe("reveal");
    expect(r.lastRound!.points).toEqual([
      { playerId: "host", points: 0 },
      { playerId: "bob", points: 2 },
      { playerId: "cid", points: 3 },
    ]);
    expect(r.lastRound!.knowers.map((k) => k.playerId)).toEqual(["bob"]);
  });

  it("ajoute des définitions de réserve quand on est peu nombreux", () => {
    setup(["host", "bob"], { decoys: true, rounds: 3 });
    start();
    act("host", { type: "define", text: "def de host" });
    act("bob", { type: "define", text: "def de bob" });
    const options = snap("host").options;
    // 1 vraie + 2 des joueurs + 2 de réserve (prises dans les autres mots).
    expect(options).toHaveLength(5);
    // Les définitions de réserve sont celles d'autres mots de la banque.
    const others = WORDS.filter((w) => w.word !== snap("host").word).map((w) => w.definition);
    const decoy = options.find(
      (o) => !o.mine && o.text !== "def de bob" && o.text !== trueOption("host").text,
    )!;
    act("host", { type: "vote", option: decoy.id });
    act("bob", { type: "vote", option: trueOption("bob").id });
    const r = snap("host");
    const decoys = r.options.filter((o) => o.author?.kind === "decoy");
    expect(decoys).toHaveLength(2);
    expect(decoys.every((o) => others.includes(o.text))).toBe(true);
    // Personne ne marque grâce à une définition de réserve.
    expect(r.lastRound!.points).toEqual([
      { playerId: "host", points: 0 },
      { playerId: "bob", points: 2 },
    ]);
  });

  it("avance au chrono, et l'hôte peut passer à la suite", () => {
    setup(["host", "bob", "cid"], { writeTime: 30, voteTime: 15 });
    start();
    act("host", { type: "define", text: "def de host" });
    expect(() => act("bob", { type: "skip" })).toThrow("not_host");
    vi.advanceTimersByTime(30_000);
    expect(snap("host").phase).toBe("vote");
    // Seule la définition de l'hôte et la vraie sont proposées.
    expect(snap("bob").options).toHaveLength(2);
    act("host", { type: "skip" });
    expect(snap("host").phase).toBe("reveal");
    act("host", { type: "skip" });
    expect(snap("host").round).toBe(2);
  });

  it("termine après la dernière manche et annonce le gagnant", () => {
    setup(["host", "bob"], { rounds: 3 });
    start();
    for (let round = 1; round <= 3; round++) {
      act("host", { type: "define", text: "def de host" });
      act("bob", { type: "define", text: "def de bob" });
      act("host", { type: "vote", option: trueOption("host").id });
      act("bob", { type: "vote", option: optionOf("bob", "host").id });
      if (round < 3) vi.advanceTimersByTime(TIMINGS.revealMs + TIMINGS.wordMs);
    }
    const s = snap("host");
    expect(s.phase).toBe("results");
    expect(s.history).toHaveLength(3);
    expect(s.players.find((p) => p.playerId === "host")!.score).toBe(9);
    expect(room.status).toBe("lobby");
    expect(messages.some((m) => /HOST remporte la partie avec 9 pts/.test(m))).toBe(true);
  });

  it("raccourcit la partie s'il y a moins de mots que de manches", () => {
    setup(["host", "bob"], { rounds: 10 });
    start();
    expect(snap("host").rounds).toBe(WORDS.length);
  });

  it("continue sans un joueur qui part, et ignore les spectateurs", () => {
    setup(["host", "bob", "cid"]);
    start();
    manager.join(room.code, player("late"));
    expect(snap("late").playing).toBe(false);
    expect(() => act("late", { type: "define", text: "coucou" })).toThrow("invalid");
    act("host", { type: "define", text: "def de host" });
    act("bob", { type: "define", text: "def de bob" });
    manager.leave("cid");
    expect(snap("host").phase).toBe("vote");
    expect(snap("host").players.find((p) => p.playerId === "cid")!.left).toBe(true);
  });
});
