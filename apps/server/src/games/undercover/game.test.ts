import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UndercoverSettings, UndercoverSnapshot } from "@nakamagames/shared";
import { RoomManager } from "../../rooms/manager";
import type { PlayerIdentity, Room } from "../../rooms/room";
import { createUndercoverModule } from "./module";
import { WordBank } from "./words";

const player = (id: string): PlayerIdentity => ({
  id,
  displayName: id.toUpperCase(),
  avatarUrl: null,
  isGuest: false,
});

const TIMINGS = { wordMs: 1000, eliminationMs: 1000, guessMs: 5000 };

describe("partie d'Undercover", () => {
  let manager: RoomManager;
  let room: Room;
  let messages: string[];

  const snap = (id: string) => room.game!.snapshotFor(id) as UndercoverSnapshot;
  const act = (id: string, payload: unknown) => manager.gameAction(id, payload);
  const impostors = () =>
    ["host", "bob", "cid", "dan", "eve"].filter(
      (id) => snap(id).yourWord === "Chien" && room.has(id),
    );

  /** Chaque joueur donne son indice à son tour, jusqu'au vote. */
  function playClues() {
    while (snap("host").phase === "clues") {
      const turn = snap("host").turnPlayerId!;
      act(turn, { type: "clue", text: `indice de ${turn}` });
    }
  }

  /** Tous les joueurs en vie votent pour `target` (et `target` vote pour un autre). */
  function voteAgainst(target: string) {
    const alive = snap("host")
      .players.filter((p) => p.alive)
      .map((p) => p.playerId);
    const other = alive.find((id) => id !== target)!;
    for (const id of alive) act(id, { type: "vote", target: id === target ? other : target });
  }

  function setup(ids: string[], settings: Partial<UndercoverSettings> = {}) {
    room = manager.create(player(ids[0]!), "undercover");
    for (const id of ids.slice(1)) manager.join(room.code, player(id));
    manager.updateGameSettings(ids[0]!, settings);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    messages = [];
    // Toujours la même paire ; le mot des imposteurs est tiré au hasard : on le fixe.
    vi.spyOn(Math, "random").mockReturnValue(0.9);
    manager = new RoomManager({
      games: new Map([
        [
          "undercover",
          createUndercoverModule({
            words: new WordBank([{ id: "p1", wordA: "Chat", wordB: "Chien" }]),
            timings: TIMINGS,
          }),
        ],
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
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("refuse de lancer sans assez de joueurs ou avec trop d'imposteurs", () => {
    setup(["host", "bob"]);
    expect(() => manager.startGame("host")).toThrow("not_enough_players");
    manager.join(room.code, player("cid"));
    manager.join(room.code, player("dan"));
    manager.updateGameSettings("host", { impostorCount: 2 });
    // 4 joueurs : 2 imposteurs = autant que de civils, refusé.
    expect(() => manager.startGame("host")).toThrow("not_enough_players");
    expect(() => manager.updateGameSettings("host", { clueTime: 5 })).toThrow("invalid");
    expect(() => manager.updateGameSettings("host", { endMode: "autre" })).toThrow("invalid");
    manager.updateGameSettings("host", { impostorCount: 1, clueTime: 0, voteTime: 30 });
    expect(() => manager.startGame("host")).not.toThrow();
  });

  it("distribue les mots sans dévoiler les rôles, et donne la parole chacun son tour", () => {
    setup(["host", "bob", "cid", "dan"]);
    manager.startGame("host");
    const words = ["host", "bob", "cid", "dan"].map((id) => snap(id).yourWord);
    expect(words.filter((w) => w === "Chien")).toHaveLength(1);
    expect(words.filter((w) => w === "Chat")).toHaveLength(3);
    expect(snap("host").yourRole).toBeNull();
    expect(snap("host").words).toBeNull();
    expect(snap("host").phase).toBe("word");

    vi.advanceTimersByTime(1000);
    const s = snap("host");
    expect(s.phase).toBe("clues");
    expect(s.endsAt).toBeNull(); // sans chrono par défaut
    const turn = s.turnPlayerId!;
    const notTurn = ["host", "bob", "cid", "dan"].find((id) => id !== turn)!;
    expect(() => act(notTurn, { type: "clue", text: "poils" })).toThrow("not_your_turn");
    // Interdit de donner son propre mot.
    expect(() => act(turn, { type: "clue", text: `un ${snap(turn).yourWord}` })).toThrow(
      "own_word",
    );
    act(turn, { type: "clue", text: "  des   poils " });
    expect(snap("host").clues[0]).toEqual({
      playerId: turn,
      text: "des poils",
      cycle: 1,
      round: 1,
    });
    // Chat libre : tout filtre sur les mots ferait fuir des informations.
    for (const id of ["host", "bob", "cid", "dan"]) {
      expect(manager.allowChat(room, id, "c'est un chat ou un chien ?")).toBe(true);
    }
  });

  it("l'imposteur peut connaître son rôle (réglage)", () => {
    setup(["host", "bob", "cid"], { impostorKnows: true });
    manager.startGame("host");
    const [imp] = impostors();
    expect(snap(imp!).yourRole).toBe("impostor");
    expect(snap(["host", "bob", "cid"].find((id) => id !== imp)!).yourRole).toBe("civil");
  });

  it("vote après 2 tours ; imposteur trouvé → les civils gagnent", () => {
    setup(["host", "bob", "cid", "dan"]);
    manager.startGame("host");
    vi.advanceTimersByTime(1000);
    playClues();
    const s = snap("host");
    expect(s.phase).toBe("vote");
    expect(s.clues).toHaveLength(8); // 4 joueurs × 2 tours
    const [imp] = impostors();
    expect(() => act(imp!, { type: "vote", target: imp })).toThrow("invalid");
    voteAgainst(imp!);
    const end = snap("host");
    expect(end.phase).toBe("results");
    expect(end.winner).toBe("civils");
    expect(end.lastVote).toMatchObject({ eliminated: imp, role: "impostor" });
    expect(end.words).toEqual({ civil: "Chat", impostor: "Chien" });
    expect(room.status).toBe("lobby");
  });

  it("mode vote unique : un civil éliminé → les imposteurs gagnent", () => {
    setup(["host", "bob", "cid", "dan"], { endMode: "single", cluesPerVote: 1 });
    manager.startGame("host");
    vi.advanceTimersByTime(1000);
    playClues();
    const [imp] = impostors();
    const civil = ["host", "bob", "cid", "dan"].find((id) => id !== imp)!;
    voteAgainst(civil);
    expect(snap("host")).toMatchObject({ phase: "results", winner: "impostors" });
  });

  it("mode élimination : on continue jusqu'à la parité", () => {
    setup(["host", "bob", "cid", "dan", "eve"], { cluesPerVote: 1 });
    manager.startGame("host");
    vi.advanceTimersByTime(1000);
    playClues();
    const [imp] = impostors();
    const civils = ["host", "bob", "cid", "dan", "eve"].filter((id) => id !== imp);
    voteAgainst(civils[0]!);
    expect(snap("host").phase).toBe("elimination");
    expect(snap("host").players.find((p) => p.playerId === civils[0])).toMatchObject({
      alive: false,
      role: "civil",
    });
    vi.advanceTimersByTime(1000);
    expect(snap("host")).toMatchObject({ phase: "clues", cycle: 2 });
    playClues();
    expect(snap("host").clues).toHaveLength(5 + 4);
    // Un éliminé ne vote plus.
    expect(() => act(civils[0]!, { type: "vote", target: imp })).toThrow("invalid");
    voteAgainst(civils[1]!);
    // 1 imposteur contre 2 civils : on continue.
    expect(snap("host").phase).toBe("elimination");
    vi.advanceTimersByTime(1000);
    playClues();
    voteAgainst(civils[2]!);
    // 1 contre 1 : parité, les imposteurs gagnent.
    expect(snap("host")).toMatchObject({ phase: "results", winner: "impostors" });
  });

  it("mode élimination : nombre de votes maximum et joueurs restants", () => {
    setup(["host", "bob", "cid", "dan", "eve"], {
      cluesPerVote: 1,
      winAtParity: false,
      maxVotes: 1,
    });
    manager.startGame("host");
    vi.advanceTimersByTime(1000);
    playClues();
    const [imp] = impostors();
    voteAgainst(["host", "bob", "cid", "dan", "eve"].find((id) => id !== imp)!);
    expect(snap("host")).toMatchObject({ phase: "results", winner: "impostors" });

    manager.updateGameSettings("host", { maxVotes: 0, winAtPlayersLeft: 4 });
    manager.startGame("host");
    vi.advanceTimersByTime(1000);
    playClues();
    const [imp2] = impostors();
    voteAgainst(["host", "bob", "cid", "dan", "eve"].find((id) => id !== imp2)!);
    expect(snap("host")).toMatchObject({ phase: "results", winner: "impostors" });
  });

  it("égalité : nouveau vote entre les ex æquo, puis personne", () => {
    setup(["host", "bob", "cid", "dan"], { cluesPerVote: 1 });
    manager.startGame("host");
    vi.advanceTimersByTime(1000);
    playClues();
    act("host", { type: "vote", target: "bob" });
    act("bob", { type: "vote", target: "host" });
    act("cid", { type: "vote", target: "bob" });
    act("dan", { type: "vote", target: "host" });
    expect(snap("host")).toMatchObject({ phase: "elimination", lastVote: { revote: true } });
    vi.advanceTimersByTime(1000);
    expect(snap("host").phase).toBe("vote");
    expect([...snap("host").candidates].sort()).toEqual(["bob", "host"]);
    // Les ex æquo ne peuvent voter que pour l'autre ; nouvelle égalité → personne d'éliminé.
    expect(() => act("cid", { type: "vote", target: "dan" })).toThrow("invalid");
    act("host", { type: "vote", target: "bob" });
    act("bob", { type: "vote", target: "host" });
    act("cid", { type: "vote", target: "bob" });
    act("dan", { type: "vote", target: "host" });
    expect(snap("host").lastVote).toMatchObject({ eliminated: null, revote: false });
    expect(snap("host").players.every((p) => p.alive)).toBe(true);
    expect(messages).toContain("Personne n'est éliminé.");
  });

  it("dernière chance : l'imposteur démasqué devine le mot des civils", () => {
    setup(["host", "bob", "cid", "dan"], { cluesPerVote: 1, lastChance: true });
    manager.startGame("host");
    vi.advanceTimersByTime(1000);
    playClues();
    const [imp] = impostors();
    voteAgainst(imp!);
    expect(snap("host")).toMatchObject({ phase: "guess", guesser: imp });
    expect(() => act("host" === imp ? "bob" : "host", { type: "guess", text: "chat" })).toThrow(
      "invalid",
    );
    expect(act(imp!, { type: "guess", text: "le chat" })).toEqual({ correct: true });
    expect(snap("host")).toMatchObject({ phase: "results", winner: "impostors" });
  });

  it("chrono : un joueur trop lent passe son tour ; l'hôte peut passer un tour", () => {
    setup(["host", "bob", "cid"], { clueTime: 20, cluesPerVote: 1 });
    manager.startGame("host");
    vi.advanceTimersByTime(1000);
    const first = snap("host").turnPlayerId!;
    vi.advanceTimersByTime(20_000);
    expect(snap("host").clues[0]).toMatchObject({ playerId: first, text: null });
    const second = snap("host").turnPlayerId!;
    expect(second).not.toBe(first);
    expect(() => act("bob" === second ? "cid" : "bob", { type: "skip" })).toThrow();
    act("host", { type: "skip" });
    expect(snap("host").clues[1]).toMatchObject({ playerId: second, text: null });
  });

  it("un joueur qui part : son tour est passé et la partie peut se terminer", () => {
    setup(["host", "bob", "cid", "dan"], { cluesPerVote: 1 });
    manager.startGame("host");
    vi.advanceTimersByTime(1000);
    const [imp] = impostors();
    if (imp === "host") manager.transferHost("host", "bob");
    manager.leave(imp!);
    expect(snap(imp === "host" ? "bob" : "host")).toMatchObject({
      phase: "results",
      winner: "civils",
    });
  });

  it("un joueur déconnecté pendant son tour passe son tour", () => {
    setup(["host", "bob", "cid", "dan"], { cluesPerVote: 1 });
    manager.startGame("host");
    vi.advanceTimersByTime(1000);
    const turn = snap("host").turnPlayerId!;
    manager.disconnected(turn);
    const viewer = turn === "host" ? "bob" : "host";
    expect(snap(viewer).clues[0]).toMatchObject({ playerId: turn, text: null });
    expect(snap(viewer).turnPlayerId).not.toBe(turn);
  });
});
