import { randomInt } from "node:crypto";
import { z } from "zod";
import {
  UNDERCOVER_ELIMINATION_MS,
  UNDERCOVER_GUESS_MS,
  UNDERCOVER_LIMITS,
  UNDERCOVER_WORD_MS,
  isCorrectAnswer,
  revealsAnswer,
  type UndercoverActionResult,
  type UndercoverClue,
  type UndercoverPhase,
  type UndercoverRole,
  type UndercoverSettings,
  type UndercoverSnapshot,
  type UndercoverVoteResult,
  type UndercoverWinner,
} from "@nakamagames/shared";
import { RoomError } from "../../rooms/room";
import type { GameHost, GameInstance } from "../types";

export interface UndercoverTimings {
  wordMs: number;
  eliminationMs: number;
  guessMs: number;
}

export const DEFAULT_UNDERCOVER_TIMINGS: UndercoverTimings = {
  wordMs: UNDERCOVER_WORD_MS,
  eliminationMs: UNDERCOVER_ELIMINATION_MS,
  guessMs: UNDERCOVER_GUESS_MS,
};

const Action = z.discriminatedUnion("type", [
  z.object({ type: z.literal("clue"), text: z.string().max(UNDERCOVER_LIMITS.clue * 2) }),
  z.object({ type: z.literal("vote"), target: z.string().max(64) }),
  z.object({ type: z.literal("guess"), text: z.string().max(UNDERCOVER_LIMITS.word * 2) }),
  z.object({ type: z.literal("skip") }),
]);

function shuffle<T>(list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const roleName = (role: UndercoverRole) => (role === "impostor" ? "un imposteur" : "un civil");

/**
 * Une partie d'Undercover : découverte des mots → (tours d'indices → vote) × N → résultats.
 * Le serveur garde les rôles et les mots : chaque joueur ne reçoit que son propre mot.
 */
export class UndercoverGame implements GameInstance {
  private phase: UndercoverPhase = "word";
  private endsAt: number | null = null;
  private durationMs = 0;
  private timer: NodeJS.Timeout | null = null;
  private _running = false;

  /** Joueurs de la partie (présents au lancement), dans l'ordre de parole. */
  private readonly order: string[];
  /** Pseudos au lancement (un joueur parti n'est plus dans la liste du salon). */
  private readonly names = new Map<string, string>();
  private readonly roles = new Map<string, UndercoverRole>();
  private readonly alive: Set<string>;
  /** Rôles connus de tous (éliminés avec révélation, joueurs partis). */
  private readonly revealed = new Map<string, UndercoverRole>();

  private cycle = 1;
  private round = 1;
  /** Ordre de parole du tour en cours, et position dans ce tour. */
  private speakers: string[] = [];
  private turnPos = 0;
  private readonly clues: UndercoverClue[] = [];

  private candidates: string[] = [];
  private readonly votes = new Map<string, string>();
  private revoting = false;
  /** Votes terminés (un nouveau vote après égalité compte avec le vote d'origine). */
  private votesDone = 0;
  private lastVote: UndercoverVoteResult | null = null;

  private guesser: string | null = null;
  private guess: { text: string; correct: boolean } | null = null;
  private winner: UndercoverWinner | null = null;

  constructor(
    private readonly host: GameHost,
    private readonly settings: UndercoverSettings,
    private readonly words: { civil: string; impostor: string },
    private readonly timings: UndercoverTimings = DEFAULT_UNDERCOVER_TIMINGS,
  ) {
    const players = host.players();
    for (const p of players) this.names.set(p.id, p.displayName);
    this.order = shuffle(players.map((p) => p.id));
    for (const id of shuffle(this.order).slice(0, settings.impostorCount)) {
      this.roles.set(id, "impostor");
    }
    for (const id of this.order) if (!this.roles.has(id)) this.roles.set(id, "civil");
    this.alive = new Set(this.order);
  }

  get running() {
    return this._running;
  }

  start() {
    this._running = true;
    this.enter("word", this.timings.wordMs, () => this.startRound());
  }

  dispose() {
    this._running = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Change de phase ; `durationMs` null = sans chrono (la phase avance sur action des joueurs). */
  private enter(phase: UndercoverPhase, durationMs: number | null, then: (() => void) | null) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.phase = phase;
    this.durationMs = durationMs ?? 0;
    this.endsAt = durationMs === null ? null : Date.now() + durationMs;
    if (durationMs !== null && then) {
      this.timer = setTimeout(then, durationMs);
      this.timer.unref?.();
    }
    this.host.changed();
  }

  private name(id: string) {
    return this.host.players().find((p) => p.id === id)?.displayName ?? this.names.get(id) ?? "?";
  }

  private isConnected(id: string) {
    return this.host.players().some((p) => p.id === id && p.connected);
  }

  private aliveOrder() {
    return this.order.filter((id) => this.alive.has(id));
  }

  // --- Indices ---

  private startRound() {
    // Le premier à parler change à chaque cycle.
    const alive = this.aliveOrder();
    const shift = (this.cycle - 1) % Math.max(1, alive.length);
    this.speakers = [...alive.slice(shift), ...alive.slice(0, shift)];
    this.turnPos = 0;
    this.nextTurn();
  }

  /** Passe au prochain joueur présent ; à la fin du tour, tour suivant ou vote. */
  private nextTurn() {
    while (this.turnPos < this.speakers.length) {
      const id = this.speakers[this.turnPos]!;
      if (this.alive.has(id) && this.isConnected(id)) {
        const ms = this.settings.clueTime > 0 ? this.settings.clueTime * 1000 : null;
        this.enter("clues", ms, () => this.passTurn());
        return;
      }
      // Absent : il passe son tour (les joueurs partis n'apparaissent pas dans les indices).
      if (this.alive.has(id)) this.addClue(id, null);
      this.turnPos++;
    }
    if (this.round < this.settings.cluesPerVote) {
      this.round++;
      this.startRound();
    } else {
      this.startVote(this.aliveOrder());
    }
  }

  private addClue(playerId: string, text: string | null) {
    this.clues.push({ playerId, text, cycle: this.cycle, round: this.round });
  }

  private passTurn() {
    const id = this.speakers[this.turnPos];
    if (id && this.alive.has(id)) this.addClue(id, null);
    this.turnPos++;
    this.nextTurn();
  }

  private get turnPlayer(): string | null {
    return this.phase === "clues" ? (this.speakers[this.turnPos] ?? null) : null;
  }

  // --- Vote ---

  private startVote(candidates: string[]) {
    this.votes.clear();
    this.candidates = candidates;
    const ms = this.settings.voteTime > 0 ? this.settings.voteTime * 1000 : null;
    this.enter("vote", ms, () => this.resolveVote());
  }

  /** Votants attendus : joueurs en vie et connectés. */
  private everyoneVoted(): boolean {
    const voters = this.aliveOrder().filter((id) => this.isConnected(id));
    return voters.length > 0 && voters.every((id) => this.votes.has(id));
  }

  private resolveVote() {
    const counts = new Map(this.candidates.map((id) => [id, 0]));
    for (const [voter, target] of this.votes) {
      if (this.alive.has(voter) && counts.has(target)) counts.set(target, counts.get(target)! + 1);
    }
    const tally = [...counts]
      .map(([playerId, votes]) => ({ playerId, votes }))
      .sort((a, b) => b.votes - a.votes);
    const ballots = [...this.votes].map(([voter, target]) => ({ voter, target }));
    const top = tally[0]?.votes ?? 0;
    const tied = tally.filter((t) => t.votes === top).map((t) => t.playerId);

    const base = { tally, ballots, revote: false, random: false };
    if (tied.length === 1) return this.eliminate(tied[0]!, base);

    const rule = this.settings.tieRule;
    if (rule === "revote" && !this.revoting) {
      this.revoting = true;
      this.lastVote = { ...base, eliminated: null, role: null, revote: true };
      this.host.message(
        `Égalité ! Nouveau vote entre ${tied.map((id) => this.name(id)).join(", ")}.`,
      );
      this.enter("elimination", this.timings.eliminationMs, () => this.startVote(tied));
      return;
    }
    if (rule === "random") {
      return this.eliminate(tied[randomInt(tied.length)]!, { ...base, random: true });
    }
    this.eliminate(null, base);
  }

  private eliminate(
    target: string | null,
    base: Omit<UndercoverVoteResult, "eliminated" | "role">,
  ) {
    this.revoting = false;
    this.votesDone++;
    const role = target ? this.roles.get(target)! : null;
    if (target) {
      this.alive.delete(target);
      if (this.settings.revealRole) this.revealed.set(target, role!);
    }
    this.lastVote = {
      ...base,
      eliminated: target,
      role: target && this.settings.revealRole ? role : null,
    };
    if (!target) this.host.message("Personne n'est éliminé.");
    else if (this.settings.revealRole) {
      this.host.message(`${this.name(target)} est éliminé : c'était ${roleName(role!)}.`);
    } else this.host.message(`${this.name(target)} est éliminé.`);

    // Dernière chance : l'imposteur démasqué tente de deviner le mot des civils.
    if (target && role === "impostor" && this.settings.lastChance) {
      this.guesser = target;
      this.guess = null;
      this.enter("guess", this.timings.guessMs, () => this.afterGuess(false));
      return;
    }
    this.continueOrFinish(target);
  }

  private afterGuess(correct: boolean) {
    if (this.phase !== "guess") return;
    if (correct) return this.finish("impostors");
    this.continueOrFinish(this.guesser);
  }

  private continueOrFinish(eliminated: string | null) {
    const winner =
      this.settings.endMode === "single"
        ? eliminated && this.roles.get(eliminated) === "impostor"
          ? "civils"
          : "impostors"
        : this.checkEnd();
    if (winner) return this.finish(winner);
    this.enter("elimination", this.timings.eliminationMs, () => this.nextCycle());
  }

  /** Conditions de fin (mode élimination, ou départ d'un joueur). */
  private checkEnd(): UndercoverWinner | null {
    const alive = this.aliveOrder();
    const impostors = alive.filter((id) => this.roles.get(id) === "impostor").length;
    const civils = alive.length - impostors;
    if (impostors === 0) return "civils";
    // Au-delà, plus de partie possible : il reste trop peu de monde.
    if (civils === 0 || alive.length <= 2) return "impostors";
    if (this.settings.endMode === "single") return null;
    const s = this.settings;
    if (s.winAtParity && impostors >= civils) return "impostors";
    if (s.winAtPlayersLeft > 0 && alive.length <= s.winAtPlayersLeft) return "impostors";
    if (s.maxVotes > 0 && this.votesDone >= s.maxVotes) return "impostors";
    return null;
  }

  private nextCycle() {
    this.cycle++;
    this.round = 1;
    this.guesser = null;
    this.guess = null;
    this.startRound();
  }

  private finish(winner: UndercoverWinner) {
    this.winner = winner;
    this._running = false;
    this.host.message(
      winner === "civils" ? "Les civils ont gagné ! 🎉" : "Les imposteurs ont gagné ! 🕵️",
    );
    this.enter("results", null, null);
    this.host.finished();
  }

  // --- Actions des joueurs ---

  action(playerId: string, payload: unknown): UndercoverActionResult {
    const parsed = Action.safeParse(payload);
    if (!parsed.success) throw new RoomError("invalid");
    const a = parsed.data;

    if (a.type === "skip") {
      if (playerId !== this.host.hostId()) throw new RoomError("not_host");
      if (this.phase === "clues") this.passTurn();
      else if (this.phase === "vote") this.resolveVote();
      else throw new RoomError("invalid");
      return {};
    }

    if (a.type === "clue") {
      if (this.phase !== "clues") throw new RoomError("no_game");
      if (this.turnPlayer !== playerId) throw new RoomError("not_your_turn");
      const text = a.text.replace(/\s+/g, " ").trim().slice(0, UNDERCOVER_LIMITS.clue);
      if (!text) throw new RoomError("invalid");
      if (revealsAnswer(text, [this.wordOf(playerId)!])) throw new RoomError("own_word");
      this.addClue(playerId, text);
      this.turnPos++;
      this.nextTurn();
      return {};
    }

    if (a.type === "vote") {
      if (this.phase !== "vote") throw new RoomError("no_game");
      if (!this.alive.has(playerId)) throw new RoomError("invalid");
      if (a.target === playerId || !this.candidates.includes(a.target)) {
        throw new RoomError("invalid");
      }
      this.votes.set(playerId, a.target);
      if (this.everyoneVoted()) this.resolveVote();
      else this.host.changed();
      return {};
    }

    // Proposition de l'imposteur démasqué.
    if (this.phase !== "guess" || playerId !== this.guesser || this.guess) {
      throw new RoomError("invalid");
    }
    const text = a.text.trim().slice(0, UNDERCOVER_LIMITS.word);
    if (!text) throw new RoomError("invalid");
    const correct = isCorrectAnswer(text, [this.words.civil]);
    this.guess = { text, correct };
    this.host.message(
      correct
        ? `${this.name(playerId)} a deviné le mot des civils : « ${this.words.civil} » !`
        : `${this.name(playerId)} propose « ${text} »… raté !`,
    );
    this.afterGuess(correct);
    return { correct };
  }

  private wordOf(playerId: string): string | null {
    const role = this.roles.get(playerId);
    if (!role) return null;
    return role === "impostor" ? this.words.impostor : this.words.civil;
  }

  /**
   * Chat libre, comme autour d'une table : écrire son mot, c'est se trahir soi-même.
   * Tout filtre ferait fuir des informations : bloquer l'autre mot confirmerait ce mot à
   * l'auteur, et bloquer le mot de l'auteur révélerait aux autres qui n'a pas quel mot.
   */
  allowChat(): boolean {
    return true;
  }

  /** Départs (la partie continue sans eux), déconnexions et reconnexions. */
  playersChanged() {
    if (!this._running) return this.host.changed();
    const present = new Set(this.host.players().map((p) => p.id));
    let someoneLeft = false;
    for (const id of this.aliveOrder()) {
      if (present.has(id)) continue;
      someoneLeft = true;
      this.alive.delete(id);
      const role = this.roles.get(id)!;
      this.revealed.set(id, role);
      this.votes.delete(id);
      for (const [voter, target] of this.votes) if (target === id) this.votes.delete(voter);
      this.host.message(`${this.name(id)} a quitté la partie : c'était ${roleName(role)}.`);
    }
    if (this.phase === "guess" && this.guesser && !present.has(this.guesser)) {
      return this.afterGuess(false);
    }
    if (someoneLeft) {
      const winner = this.checkEnd();
      if (winner) return this.finish(winner);
      if (this.phase === "vote") {
        this.candidates = this.candidates.filter((id) => this.alive.has(id));
        if (this.candidates.length < 2) return this.startVote(this.aliveOrder());
      }
    }
    // Le joueur dont c'est le tour est parti ou déconnecté : il passe son tour.
    const turn = this.turnPlayer;
    if (turn && (!this.alive.has(turn) || !this.isConnected(turn))) return this.passTurn();
    if (this.phase === "vote" && this.everyoneVoted()) return this.resolveVote();
    this.host.changed();
  }

  snapshotFor(playerId: string): UndercoverSnapshot {
    const ended = this.phase === "results";
    const showVote =
      this.phase === "elimination" || this.phase === "guess" || this.phase === "results";
    const yourRole = this.roles.get(playerId) ?? null;
    return {
      gameId: "undercover",
      phase: this.phase,
      endsAt: this.endsAt,
      durationMs: this.durationMs,
      yourWord: this.wordOf(playerId),
      yourRole: ended || this.settings.impostorKnows ? yourRole : null,
      impostorCount: this.settings.impostorCount,
      players: this.order.map((id) => ({
        playerId: id,
        alive: this.alive.has(id),
        role: ended ? this.roles.get(id)! : (this.revealed.get(id) ?? null),
        word: ended ? this.wordOf(id) : null,
      })),
      turnPlayerId: this.turnPlayer,
      cycle: this.cycle,
      round: this.round,
      cluesPerVote: this.settings.cluesPerVote,
      clues: [...this.clues],
      candidates: this.phase === "vote" ? [...this.candidates] : [],
      voted: this.phase === "vote" ? [...this.votes.keys()] : [],
      yourVote: this.phase === "vote" ? (this.votes.get(playerId) ?? null) : null,
      lastVote: showVote ? this.lastVote : null,
      guesser: this.phase === "guess" || ended ? this.guesser : null,
      guess: this.guess,
      winner: this.winner,
      words: ended ? { ...this.words } : null,
    };
  }
}
