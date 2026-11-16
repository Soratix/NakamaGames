import { randomInt } from "node:crypto";
import {
  QUIZ_ANSWER_MAX,
  QUIZ_COUNTDOWN_MS,
  QUIZ_POINTS_MAX,
  QUIZ_REVEAL_MS,
  quizSortPoints,
  quizSpeedPoints,
  type QuizAnswerResult,
  type QuizGuess,
  type QuizPhase,
  type QuizSettings,
  type QuizSnapshot,
} from "@nakamagames/shared";
import { z } from "zod";
import { RoomError } from "../../rooms/room";
import type { GameHost, GameInstance } from "../types";
import { isCorrectAnswer, revealsAnswer } from "@nakamagames/shared";
import type { QuizQuestion } from "./bank";

export interface QuizTimings {
  countdownMs: number;
  revealMs: number;
}

export const DEFAULT_TIMINGS: QuizTimings = {
  countdownMs: QUIZ_COUNTDOWN_MS,
  revealMs: QUIZ_REVEAL_MS,
};

const ATTEMPTS_PER_QUESTION = 60;
const GUESSES_SHOWN = 30;

const Action = z.discriminatedUnion("type", [
  z.object({ type: z.literal("answer"), text: z.string().max(QUIZ_ANSWER_MAX * 2) }),
  z.object({ type: z.literal("sort"), order: z.array(z.string().max(64)).max(20) }),
]);

/**
 * Une partie de quiz : compte à rebours → (question → révélation) × N → résultats.
 * Toute la logique (chronos, points, validation des réponses) est côté serveur :
 * les clients ne reçoivent jamais la réponse avant la révélation.
 */
export class QuizGame implements GameInstance {
  private phase: QuizPhase = "countdown";
  private index = -1;
  private endsAt = 0;
  private durationMs = 0;
  private timer: NodeJS.Timeout | null = null;
  private readonly scores = new Map<string, number>();
  /** Joueurs ayant trouvé la question en cours → points gagnés. */
  private readonly found = new Map<string, number>();
  private readonly attempts = new Map<string, number>();
  private firstFoundAt: number | null = null;
  private firstFoundBy: string | null = null;
  private guesses: QuizGuess[] = [];
  private guessSeq = 0;
  private _running = false;
  /** Questions de tri : ordre de départ (mélangé, le même pour tous) et ordre de chaque joueur. */
  private shuffled: string[] = [];
  private readonly orders = new Map<string, string[]>();

  constructor(
    private readonly host: GameHost,
    private readonly settings: QuizSettings,
    private readonly questions: QuizQuestion[],
    private readonly mediaUrl: (path: string) => string,
    /** Nom affiché d'un tag (à partir de son identifiant). */
    private readonly tagName: (id: string) => string | undefined,
    private readonly timings: QuizTimings = DEFAULT_TIMINGS,
  ) {}

  get running() {
    return this._running;
  }

  private get current(): QuizQuestion | undefined {
    return this.questions[this.index];
  }

  start() {
    this._running = true;
    this.enter("countdown", this.timings.countdownMs, () => this.nextQuestion());
  }

  dispose() {
    this._running = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private enter(phase: QuizPhase, durationMs: number, then: (() => void) | null) {
    if (this.timer) clearTimeout(this.timer);
    this.phase = phase;
    this.durationMs = durationMs;
    this.endsAt = Date.now() + durationMs;
    this.timer = then ? setTimeout(then, durationMs) : null;
    this.timer?.unref?.();
    this.host.changed();
  }

  private nextQuestion() {
    this.index++;
    if (this.index >= this.questions.length) return this.finish();
    this.found.clear();
    this.attempts.clear();
    this.firstFoundAt = null;
    this.firstFoundBy = null;
    this.guesses = [];
    this.orders.clear();
    const q = this.current!;
    this.shuffled = q.kind === "sort" ? shuffleOrder((q.sortItems ?? []).map((i) => i.id)) : [];
    this.enter("question", this.settings.timePerQuestion * 1000, () => this.reveal());
  }

  private reveal() {
    const q = this.current;
    // Tri : l'ordre affiché à la fin du chrono est celui qui compte (pas de validation).
    if (q?.kind === "sort" && this.phase === "question") {
      const correct = (q.sortItems ?? []).map((i) => i.id);
      for (const p of this.host.players()) {
        const points = quizSortPoints(this.orders.get(p.id) ?? this.shuffled, correct);
        this.found.set(p.id, points);
        this.scores.set(p.id, (this.scores.get(p.id) ?? 0) + points);
      }
    }
    this.enter("reveal", this.timings.revealMs, () => this.nextQuestion());
  }

  private finish() {
    this.index = this.questions.length - 1;
    this._running = false;
    this.enter("results", 0, null);
    this.host.finished();
  }

  /** Tous les joueurs connectés ont trouvé : inutile d'attendre la fin du chrono. */
  private everyoneFound(): boolean {
    const connected = this.host.players().filter((p) => p.connected);
    return connected.length > 0 && connected.every((p) => this.found.has(p.id));
  }

  action(playerId: string, payload: unknown): QuizAnswerResult {
    const parsed = Action.safeParse(payload);
    if (!parsed.success) throw new RoomError("invalid");
    const question = this.current;
    if (this.phase !== "question" || !question) throw new RoomError("no_game");

    if (parsed.data.type === "sort") {
      if (question.kind !== "sort") throw new RoomError("invalid");
      const order = parsed.data.order;
      // Doit être une permutation exacte des éléments affichés.
      const ids = [...this.shuffled].sort();
      if (order.length !== ids.length || [...order].sort().some((id, i) => id !== ids[i])) {
        throw new RoomError("invalid");
      }
      this.orders.set(playerId, order);
      return { correct: false };
    }
    if (question.kind === "sort") throw new RoomError("invalid");

    const text = parsed.data.text.trim().slice(0, QUIZ_ANSWER_MAX);
    if (!text) throw new RoomError("invalid");

    const already = this.found.get(playerId);
    if (already !== undefined) return { correct: true, points: already };

    const attempts = (this.attempts.get(playerId) ?? 0) + 1;
    this.attempts.set(playerId, attempts);
    if (attempts > ATTEMPTS_PER_QUESTION) throw new RoomError("rate_limited");

    if (isCorrectAnswer(text, question.answers)) {
      const now = Date.now();
      const points =
        this.settings.scoring === "fixed"
          ? QUIZ_POINTS_MAX
          : quizSpeedPoints(this.firstFoundAt, this.endsAt, now);
      if (this.firstFoundAt === null) {
        this.firstFoundAt = now;
        this.firstFoundBy = playerId;
      }
      this.found.set(playerId, points);
      this.scores.set(playerId, (this.scores.get(playerId) ?? 0) + points);
      if (this.everyoneFound()) this.reveal();
      else this.host.changed();
      return { correct: true, points };
    }

    if (this.settings.showGuesses) {
      const player = this.host.players().find((p) => p.id === playerId);
      this.guesses.push({
        id: ++this.guessSeq,
        playerId,
        displayName: player?.displayName ?? "?",
        text,
      });
      if (this.guesses.length > GUESSES_SHOWN) this.guesses.shift();
      this.host.changed();
    }
    return { correct: false };
  }

  allowChat(_playerId: string, text: string): boolean {
    const question = this.current;
    if (this.phase !== "question" || !question || question.kind === "sort") return true;
    return !revealsAnswer(text, question.answers);
  }

  playersChanged() {
    if (this.phase === "question" && this.found.size > 0 && this.everyoneFound()) this.reveal();
    else this.host.changed();
  }

  snapshotFor(playerId: string): QuizSnapshot {
    const q = this.current;
    const showQuestion = (this.phase === "question" || this.phase === "reveal") && q;
    const showAnswer = this.phase === "reveal" && q;
    const isSort = q?.kind === "sort";
    const item = (i: NonNullable<QuizQuestion["sortItems"]>[number], withDetail: boolean) => ({
      id: i.id,
      text: i.text,
      imageUrl: i.image ? this.mediaUrl(i.image) : null,
      ...(withDetail && { detail: i.detail }),
    });
    const byId = new Map((q?.sortItems ?? []).map((i) => [i.id, i]));
    return {
      gameId: "quiz",
      phase: this.phase,
      index: Math.max(0, this.index),
      total: this.questions.length,
      endsAt: this.endsAt,
      durationMs: this.durationMs,
      question: showQuestion
        ? {
            kind: isSort ? "sort" : "answer",
            prompt: q.prompt,
            imageUrl: q.image ? this.mediaUrl(q.image) : null,
            quote: q.quote ?? null,
            tags: q.tags.map(this.tagName).filter((n): n is string => !!n),
            // Ordre de départ mélangé, sans les détails (ils trahiraient la réponse).
            items: isSort ? this.shuffled.map((id) => item(byId.get(id)!, false)) : null,
          }
        : null,
      answer: showAnswer && !isSort ? (q.reveal ?? q.answers[0]!) : null,
      sortAnswer: showAnswer && isSort ? (q.sortItems ?? []).map((i) => item(i, true)) : null,
      yourOrder:
        isSort && (this.phase === "question" || this.phase === "reveal")
          ? (this.orders.get(playerId) ?? this.shuffled)
          : null,
      scores: this.host
        .players()
        .map((p) => ({
          playerId: p.id,
          score: this.scores.get(p.id) ?? 0,
          found: this.found.has(p.id),
          points: this.found.get(p.id) ?? null,
        }))
        .sort((a, b) => b.score - a.score),
      guesses: this.phase === "question" || this.phase === "reveal" ? [...this.guesses] : [],
      firstFoundBy: this.firstFoundBy,
    };
  }
}

/** Mélange l'ordre des éléments, en évitant (si possible) de tomber sur le bon ordre. */
function shuffleOrder(ids: string[]): string[] {
  if (ids.length < 2) return [...ids];
  for (let attempt = 0; attempt < 10; attempt++) {
    const out = [...ids];
    for (let i = out.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [out[i], out[j]] = [out[j]!, out[i]!];
    }
    if (out.some((id, i) => id !== ids[i])) return out;
  }
  return [...ids].reverse();
}
