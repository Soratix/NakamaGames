import { z } from "zod";
import {
  BLUFF_DECOY_MAX,
  BLUFF_DECOY_TARGET,
  BLUFF_LIMITS,
  BLUFF_POINTS,
  BLUFF_REVEAL_MS,
  BLUFF_WORD_MS,
  normalizeAnswer,
  type BluffActionResult,
  type BluffOption,
  type BluffPhase,
  type BluffRoundResult,
  type BluffSettings,
  type BluffSnapshot,
} from "@nakamagames/shared";
import { RoomError } from "../../rooms/room";
import type { GameHost, GameInstance } from "../types";
import { shuffle, type BluffWord } from "./words";

export interface BluffTimings {
  wordMs: number;
  revealMs: number;
}

export const DEFAULT_BLUFF_TIMINGS: BluffTimings = {
  wordMs: BLUFF_WORD_MS,
  revealMs: BLUFF_REVEAL_MS,
};

const Action = z.discriminatedUnion("type", [
  z.object({ type: z.literal("define"), text: z.string().max(BLUFF_LIMITS.definition * 2) }),
  z.object({ type: z.literal("vote"), option: z.string().max(16) }),
  z.object({ type: z.literal("skip") }),
]);

type Author = NonNullable<BluffOption["author"]>;

interface Option {
  id: string;
  text: string;
  author: Author;
}

const clean = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, BLUFF_LIMITS.definition);

/** Deux définitions identiques, à la ponctuation et aux majuscules près. */
const sameText = (a: string, b: string) => normalizeAnswer(a) === normalizeAnswer(b);

/**
 * Une partie de Bluff : pour chaque mot, écriture des fausses définitions → vote → résultat.
 * Le serveur garde la vraie définition et les auteurs jusqu'à la fin de la manche.
 */
export class BluffGame implements GameInstance {
  private phase: BluffPhase = "word";
  private endsAt: number | null = null;
  private durationMs = 0;
  private timer: NodeJS.Timeout | null = null;
  private _running = false;

  /** Joueurs de la partie (présents au lancement), dans l'ordre d'arrivée. */
  private readonly order: string[];
  private readonly scores = new Map<string, number>();
  private readonly left = new Set<string>();

  private index = 0;
  /** Fausses définitions de la manche, par joueur. */
  private readonly definitions = new Map<string, string>();
  /** Joueurs qui ont écrit la vraie définition (elle n'est pas proposée en double). */
  private readonly knowers = new Map<string, string>();
  private options: Option[] = [];
  private readonly votes = new Map<string, string>();
  private lastRound: BluffRoundResult | null = null;
  /** Définitions de réserve déjà servies pendant la partie. */
  private readonly usedDecoys = new Set<string>();

  constructor(
    private readonly host: GameHost,
    private readonly settings: BluffSettings,
    /** Un mot par manche. */
    private readonly words: readonly BluffWord[],
    /** Définitions d'autres mots, pour les fausses définitions de réserve. */
    private readonly decoyPool: readonly string[],
    private readonly timings: BluffTimings = DEFAULT_BLUFF_TIMINGS,
  ) {
    this.order = host.players().map((p) => p.id);
    for (const id of this.order) this.scores.set(id, 0);
  }

  get running() {
    return this._running;
  }

  private get current(): BluffWord {
    return this.words[this.index]!;
  }

  start() {
    this._running = true;
    this.startRound();
  }

  dispose() {
    this._running = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Change de phase ; `durationMs` null = sans chrono (la phase avance sur action des joueurs). */
  private enter(phase: BluffPhase, durationMs: number | null, then: (() => void) | null) {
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

  private isConnected(id: string) {
    return this.host.players().some((p) => p.id === id && p.connected);
  }

  /** Joueurs de la partie encore là. */
  private active() {
    return this.order.filter((id) => !this.left.has(id));
  }

  private isPlayer(id: string) {
    return this.order.includes(id) && !this.left.has(id);
  }

  // --- Manches ---

  private startRound() {
    this.definitions.clear();
    this.knowers.clear();
    this.votes.clear();
    this.options = [];
    this.lastRound = null;
    this.enter("word", this.timings.wordMs, () => this.startWrite());
  }

  private startWrite() {
    const ms = this.settings.writeTime > 0 ? this.settings.writeTime * 1000 : null;
    this.enter("write", ms, () => this.startVote());
  }

  /** Joueurs attendus pour écrire : présents et connectés. */
  private everyoneWrote() {
    const writers = this.active().filter((id) => this.isConnected(id));
    return (
      writers.length > 0 && writers.every((id) => this.definitions.has(id) || this.knowers.has(id))
    );
  }

  private startVote() {
    const fakes = [...this.definitions].map(([playerId, text]) => ({
      text,
      author: { kind: "player", playerId } as Author,
    }));
    const decoys = this.settings.decoys ? this.pickDecoys(fakes.length) : [];
    const all = shuffle([
      { text: this.current.definition, author: { kind: "true" } as Author },
      ...fakes,
      ...decoys.map((text) => ({ text, author: { kind: "decoy" } as Author })),
    ]);
    this.options = all.map((o, i) => ({ id: String(i + 1), ...o }));
    if (this.voters().length === 0) return this.reveal();
    const ms = this.settings.voteTime > 0 ? this.settings.voteTime * 1000 : null;
    this.enter("vote", ms, () => this.reveal());
  }

  /** Fausses définitions de réserve, pour qu'il y ait assez de choix à 2 ou 3 joueurs. */
  private pickDecoys(fakeCount: number): string[] {
    const wanted = Math.min(BLUFF_DECOY_MAX, Math.max(0, BLUFF_DECOY_TARGET - fakeCount));
    if (wanted === 0) return [];
    const taken = [this.current.definition, ...this.definitions.values()];
    const pool = shuffle(
      this.decoyPool.filter((d) => !this.usedDecoys.has(d) && !taken.some((t) => sameText(t, d))),
    );
    const picked = pool.slice(0, wanted);
    for (const d of picked) this.usedDecoys.add(d);
    return picked;
  }

  /** Votants : joueurs présents et connectés qui n'ont pas dit connaître le mot. */
  private voters() {
    return this.active().filter((id) => this.isConnected(id) && !this.knowers.has(id));
  }

  private everyoneVoted() {
    const voters = this.voters();
    return voters.length > 0 && voters.every((id) => this.votes.has(id));
  }

  private reveal() {
    const points = new Map(this.order.map((id) => [id, 0]));
    const add = (id: string, n: number) => {
      if (!this.left.has(id)) points.set(id, points.get(id)! + n);
    };
    for (const [voter, optionId] of this.votes) {
      if (this.left.has(voter)) continue;
      const option = this.options.find((o) => o.id === optionId);
      if (!option) continue;
      if (option.author.kind === "true") add(voter, BLUFF_POINTS.found);
      else if (option.author.kind === "player" && option.author.playerId !== voter) {
        add(option.author.playerId, BLUFF_POINTS.fooled);
      }
    }
    for (const id of this.knowers.keys()) add(id, BLUFF_POINTS.found);
    for (const [id, n] of points) this.scores.set(id, this.scores.get(id)! + n);

    this.lastRound = {
      points: this.active().map((playerId) => ({ playerId, points: points.get(playerId)! })),
      knowers: [...this.knowers].map(([playerId, text]) => ({ playerId, text })),
    };
    const last = this.index >= this.words.length - 1;
    this.host.message(`« ${this.current.word} » : ${this.current.definition}`);
    if (last) return this.finish();
    this.enter("reveal", this.timings.revealMs, () => this.nextRound());
  }

  private nextRound() {
    this.index++;
    this.startRound();
  }

  private finish() {
    this._running = false;
    const ranking = this.active().sort((a, b) => this.scores.get(b)! - this.scores.get(a)!);
    const best = ranking.length > 0 ? this.scores.get(ranking[0]!)! : 0;
    const winners = ranking.filter((id) => this.scores.get(id) === best);
    const names = winners.map((id) => this.name(id)).join(", ");
    if (winners.length > 0) {
      this.host.message(
        winners.length > 1
          ? `Égalité en tête : ${names} (${best} pts) ! 🎭`
          : `${names} remporte la partie avec ${best} pts ! 🎭`,
      );
    }
    this.enter("results", null, null);
    this.host.finished();
  }

  private name(id: string) {
    return this.host.players().find((p) => p.id === id)?.displayName ?? "?";
  }

  // --- Actions des joueurs ---

  action(playerId: string, payload: unknown): BluffActionResult {
    const parsed = Action.safeParse(payload);
    if (!parsed.success) throw new RoomError("invalid");
    const a = parsed.data;

    if (a.type === "skip") {
      if (playerId !== this.host.hostId()) throw new RoomError("not_host");
      if (this.phase === "write") this.startVote();
      else if (this.phase === "vote") this.reveal();
      else if (this.phase === "reveal") this.nextRound();
      else throw new RoomError("invalid");
      return {};
    }

    if (!this.isPlayer(playerId)) throw new RoomError("invalid");

    if (a.type === "define") {
      if (this.phase !== "write") throw new RoomError("no_game");
      const text = clean(a.text);
      if (!text) throw new RoomError("invalid");
      // Plus de retour en arrière : il vient d'apprendre que c'est la vraie définition.
      if (this.knowers.has(playerId)) throw new RoomError("invalid");
      this.definitions.delete(playerId);
      // Vraie définition recopiée : pas proposée en double ; +2 comme si on l'avait trouvée, sans voter.
      if (sameText(text, this.current.definition)) {
        this.knowers.set(playerId, text);
      } else {
        this.definitions.set(playerId, text);
      }
      if (this.everyoneWrote()) this.startVote();
      else this.host.changed();
      return {};
    }

    if (this.phase !== "vote") throw new RoomError("no_game");
    if (this.knowers.has(playerId)) throw new RoomError("invalid");
    const option = this.options.find((o) => o.id === a.option);
    if (!option) throw new RoomError("invalid");
    if (option.author.kind === "player" && option.author.playerId === playerId) {
      throw new RoomError("invalid");
    }
    this.votes.set(playerId, option.id);
    if (this.everyoneVoted()) this.reveal();
    else this.host.changed();
    return {};
  }

  /** Chat libre : personne ne connaît la vraie définition, sauf qui l'a déjà dit. */
  allowChat(): boolean {
    return true;
  }

  /** Départs (la partie continue sans eux), déconnexions et reconnexions. */
  playersChanged() {
    if (!this._running) return this.host.changed();
    const present = new Set(this.host.players().map((p) => p.id));
    for (const id of this.active()) {
      if (present.has(id)) continue;
      this.left.add(id);
      this.votes.delete(id);
      // Sa définition reste au vote si le vote a commencé (d'autres ont pu voter pour elle).
      if (this.phase === "write") {
        this.definitions.delete(id);
        this.knowers.delete(id);
      }
    }
    if (this.phase === "write" && this.everyoneWrote()) return this.startVote();
    if (this.phase === "vote" && this.everyoneVoted()) return this.reveal();
    this.host.changed();
  }

  snapshotFor(playerId: string): BluffSnapshot {
    const revealed = this.phase === "reveal" || this.phase === "results";
    const showOptions = this.phase === "vote" || revealed;
    const ownOption = (o: Option) => o.author.kind === "player" && o.author.playerId === playerId;
    const history = this.words
      .slice(0, revealed ? this.index + 1 : this.index)
      .map((w) => ({ word: w.word, definition: w.definition }));
    return {
      gameId: "bluff",
      phase: this.phase,
      endsAt: this.endsAt,
      durationMs: this.durationMs,
      round: this.index + 1,
      rounds: this.words.length,
      word: this.current.word,
      players: this.order.map((id) => ({
        playerId: id,
        score: this.scores.get(id)!,
        ready: this.definitions.has(id) || this.knowers.has(id),
        voted: this.phase === "vote" && this.votes.has(id),
        knew: this.phase !== "write" && this.phase !== "word" && this.knowers.has(id),
        left: this.left.has(id),
      })),
      playing: this.isPlayer(playerId),
      yourDefinition: this.definitions.get(playerId) ?? this.knowers.get(playerId) ?? null,
      yourKnew: this.knowers.has(playerId),
      options: showOptions
        ? this.options.map((o) => ({
            id: o.id,
            text: o.text,
            mine: ownOption(o),
            author: revealed ? o.author : null,
            voters: revealed
              ? [...this.votes].filter(([, opt]) => opt === o.id).map(([voter]) => voter)
              : null,
          }))
        : [],
      yourVote: this.votes.get(playerId) ?? null,
      definition: revealed ? this.current.definition : null,
      lastRound: revealed ? this.lastRound : null,
      history,
    };
  }
}
