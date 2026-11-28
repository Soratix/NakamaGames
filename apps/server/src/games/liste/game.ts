import { randomInt } from "node:crypto";
import { z } from "zod";
import {
  LISTE_LIMITS,
  LISTE_MIN_PLAYERS,
  isCorrectAnswer,
  type ListeActionResult,
  type ListeGuess,
  type ListePhase,
  type ListeSettings,
  type ListeSnapshot,
} from "@nakamagames/shared";
import { RoomError } from "../../rooms/room";
import type { GameHost, GameInstance } from "../types";

const Action = z.discriminatedUnion("type", [
  z.object({ type: z.literal("theme"), text: z.string().max(LISTE_LIMITS.theme * 2) }),
  z.object({ type: z.literal("word"), text: z.string().max(LISTE_LIMITS.word * 2) }),
  z.object({ type: z.literal("judge"), fits: z.boolean() }),
  z.object({
    type: z.literal("guess"),
    target: z.string().max(64),
    text: z.string().max(LISTE_LIMITS.guess * 2),
  }),
  z.object({ type: z.literal("validate"), correct: z.boolean() }),
  z.object({ type: z.literal("pass") }),
  z.object({ type: z.literal("skip") }),
  z.object({ type: z.literal("end") }),
]);

function shuffle<T>(list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const clean = (text: string, max: number) => text.replace(/\s+/g, " ").trim().slice(0, max);

interface Word {
  turn: number;
  proposer: string;
  word: string;
  /** Joueurs appelés à juger le mot, et leur réponse. */
  judges: string[];
  answers: Map<string, boolean>;
  done: boolean;
}

/**
 * Une partie de la Liste : chacun écrit son thème → tours de jeu (mot proposé, jugé par les
 * autres, puis tentative de deviner un thème) jusqu'à ce que tous les thèmes soient trouvés.
 * Le serveur garde les thèmes : chaque joueur ne reçoit que le sien et ceux déjà trouvés.
 */
export class ListeGame implements GameInstance {
  private phase: ListePhase = "themes";
  private _running = false;

  /** Joueurs présents au lancement, dans l'ordre de jeu ; réduit aux joueurs avec thème ensuite. */
  private order: string[];
  private readonly names = new Map<string, string>();
  private readonly themes = new Map<string, string>();
  /** Thème trouvé → par qui. */
  private readonly foundBy = new Map<string, string>();
  private readonly scores = new Map<string, number>();
  private readonly left = new Set<string>();

  private turn = 0;
  private turnPos = -1;
  private turnPlayer: string | null = null;
  private turnWordDone = false;
  private readonly words: Word[] = [];
  private readonly guesses: ListeGuess[] = [];
  private pendingGuess: ListeGuess | null = null;

  constructor(
    private readonly host: GameHost,
    private readonly settings: ListeSettings,
  ) {
    const players = host.players();
    for (const p of players) this.names.set(p.id, p.displayName);
    this.order = shuffle(players.map((p) => p.id));
  }

  get running() {
    return this._running;
  }

  start() {
    this._running = true;
    this.host.changed();
  }

  dispose() {
    this._running = false;
  }

  private name(id: string) {
    return this.host.players().find((p) => p.id === id)?.displayName ?? this.names.get(id) ?? "?";
  }

  private isPresent(id: string) {
    return !this.left.has(id) && this.host.players().some((p) => p.id === id);
  }

  private isConnected(id: string) {
    return !this.left.has(id) && this.host.players().some((p) => p.id === id && p.connected);
  }

  private isHidden(id: string) {
    return this.themes.has(id) && !this.foundBy.has(id);
  }

  /** Joueurs dont `id` peut tenter de deviner le thème. */
  private targetsOf(id: string) {
    return this.order.filter((t) => t !== id && this.isPresent(t) && this.isHidden(t));
  }

  // --- Thèmes ---

  /** Tout le monde (connecté) a écrit son thème : la partie commence. */
  private maybeStartTurns() {
    const waiting = this.order.filter((id) => this.isConnected(id) && !this.themes.has(id));
    if (waiting.length > 0) return this.host.changed();
    this.beginTurns();
  }

  private beginTurns() {
    const withTheme = this.order.filter((id) => this.isPresent(id) && this.themes.has(id));
    if (withTheme.length < LISTE_MIN_PLAYERS) {
      // Pas encore assez de thèmes : on attend (les absents reviendront peut-être).
      return this.host.changed();
    }
    // Ceux qui n'ont pas écrit de thème regardent la partie.
    this.order = withTheme;
    for (const id of withTheme) this.scores.set(id, 0);
    this.host.message("Tous les thèmes sont prêts : la partie commence !");
    this.nextTurn();
  }

  // --- Tours ---

  /** Passe au prochain joueur présent qui a encore un thème à deviner. */
  private nextTurn() {
    this.pendingGuess = null;
    this.turnWordDone = false;
    if (!this.order.some((id) => this.isPresent(id) && this.targetsOf(id).length > 0)) {
      return this.finish();
    }
    for (let step = 1; step <= this.order.length; step++) {
      const pos = (this.turnPos + step) % this.order.length;
      const id = this.order[pos]!;
      if (this.isConnected(id) && this.targetsOf(id).length > 0) {
        this.turnPos = pos;
        this.turnPlayer = id;
        this.turn++;
        this.phase = "turn";
        return this.host.changed();
      }
    }
    // Personne de disponible (déconnexions) : on attend un retour.
    this.turnPlayer = null;
    this.phase = "turn";
    this.host.changed();
  }

  private get currentWord(): Word | null {
    const last = this.words[this.words.length - 1];
    return this.phase === "judging" && last && !last.done ? last : null;
  }

  /** Juges encore attendus : présents, connectés, et qui n'ont pas répondu. */
  private judgingComplete(w: Word) {
    return w.judges.every((id) => w.answers.has(id) || !this.isConnected(id));
  }

  private closeJudging() {
    const w = this.currentWord;
    if (!w) return;
    w.done = true;
    this.turnWordDone = true;
    const yes = w.judges.filter((id) => w.answers.get(id) === true).map((id) => this.name(id));
    this.host.message(
      yes.length > 0
        ? `« ${w.word} » : oui pour ${yes.join(", ")}.`
        : `« ${w.word} » : ne fait partie d'aucune liste.`,
    );
    this.phase = "turn";
    // Le joueur n'a plus rien à faire (cible disparue…) : tour suivant.
    if (!this.turnPlayer || this.targetsOf(this.turnPlayer).length === 0) return this.nextTurn();
    this.host.changed();
  }

  private resolveGuess(correct: boolean | null) {
    const g = this.pendingGuess;
    if (!g) return;
    g.correct = correct;
    this.pendingGuess = null;
    if (correct) {
      this.foundBy.set(g.target, g.guesser);
      this.scores.set(g.guesser, (this.scores.get(g.guesser) ?? 0) + 1);
      this.host.message(
        `${this.name(g.guesser)} a trouvé le thème de ${this.name(g.target)} : « ${this.themes.get(g.target)} » !`,
      );
    } else if (correct === false) {
      this.host.message(
        `${this.name(g.guesser)} propose « ${g.text} » pour ${this.name(g.target)}… raté !`,
      );
    } else {
      this.host.message("Proposition de thème annulée.");
    }
    this.nextTurn();
  }

  private finish() {
    this._running = false;
    this.phase = "results";
    this.turnPlayer = null;
    this.pendingGuess = null;
    const ranking = [...this.scores].sort((a, b) => b[1] - a[1]);
    const best = ranking[0]?.[1] ?? 0;
    const winners = ranking.filter(([, s]) => s === best && s > 0).map(([id]) => this.name(id));
    if (winners.length > 0) {
      this.host.message(
        `${winners.length > 1 ? "Gagnants" : "Gagnant"} : ${winners.join(", ")} 🎉`,
      );
    }
    this.host.changed();
    this.host.finished();
  }

  // --- Actions des joueurs ---

  action(playerId: string, payload: unknown): ListeActionResult {
    const parsed = Action.safeParse(payload);
    if (!parsed.success) throw new RoomError("invalid");
    const a = parsed.data;
    if (this.phase === "results") throw new RoomError("no_game");
    if (!this.order.includes(playerId) && a.type !== "skip" && a.type !== "end") {
      throw new RoomError("invalid");
    }

    switch (a.type) {
      case "skip":
        this.requireHost(playerId);
        if (this.phase === "themes") {
          if (this.order.filter((id) => this.themes.has(id)).length < LISTE_MIN_PLAYERS) {
            throw new RoomError("too_few_players");
          }
          this.beginTurns();
        } else if (this.phase === "turn") this.nextTurn();
        else if (this.phase === "judging") this.closeJudging();
        else this.resolveGuess(null);
        return {};

      case "end":
        this.requireHost(playerId);
        this.finish();
        return {};

      case "theme": {
        if (this.phase !== "themes") throw new RoomError("invalid");
        const text = clean(a.text, LISTE_LIMITS.theme);
        if (!text) throw new RoomError("invalid");
        this.themes.set(playerId, text);
        this.maybeStartTurns();
        return {};
      }

      case "word": {
        if (this.phase !== "turn") throw new RoomError("invalid");
        if (this.turnPlayer !== playerId) throw new RoomError("not_your_turn");
        if (this.turnWordDone) throw new RoomError("invalid");
        const text = clean(a.text, LISTE_LIMITS.word);
        if (!text) throw new RoomError("invalid");
        const judges = this.targetsOf(playerId);
        this.words.push({
          turn: this.turn,
          proposer: playerId,
          word: text,
          judges,
          answers: new Map(),
          done: false,
        });
        this.phase = "judging";
        if (this.judgingComplete(this.words[this.words.length - 1]!)) this.closeJudging();
        else this.host.changed();
        return {};
      }

      case "judge": {
        const w = this.currentWord;
        if (!w || !w.judges.includes(playerId)) throw new RoomError("invalid");
        if (w.answers.has(playerId)) throw new RoomError("invalid");
        w.answers.set(playerId, a.fits);
        if (this.judgingComplete(w)) this.closeJudging();
        else this.host.changed();
        return {};
      }

      case "pass":
        if (this.phase !== "turn") throw new RoomError("invalid");
        if (this.turnPlayer !== playerId) throw new RoomError("not_your_turn");
        if (!this.turnWordDone) throw new RoomError("invalid");
        this.nextTurn();
        return {};

      case "guess": {
        if (this.phase !== "turn") throw new RoomError("invalid");
        if (this.turnPlayer !== playerId) throw new RoomError("not_your_turn");
        if (!this.turnWordDone && !this.settings.directGuess) throw new RoomError("invalid");
        if (a.target === playerId || !this.order.includes(a.target)) {
          throw new RoomError("invalid");
        }
        if (this.foundBy.has(a.target)) throw new RoomError("found_theme");
        if (!this.isPresent(a.target)) throw new RoomError("invalid");
        const text = clean(a.text, LISTE_LIMITS.guess);
        if (!text) throw new RoomError("invalid");
        // Proposition identique (aux fautes près) : validée d'office.
        const auto = isCorrectAnswer(text, [this.themes.get(a.target)!]);
        this.pendingGuess = {
          turn: this.turn,
          guesser: playerId,
          target: a.target,
          text,
          correct: null,
          auto,
        };
        this.guesses.push(this.pendingGuess);
        if (auto) {
          this.resolveGuess(true);
          return { correct: true };
        }
        this.phase = "guessing";
        this.host.changed();
        return {};
      }

      case "validate": {
        if (this.phase !== "guessing" || !this.pendingGuess) throw new RoomError("invalid");
        if (this.pendingGuess.target !== playerId) throw new RoomError("not_your_turn");
        this.resolveGuess(a.correct);
        return {};
      }
    }
  }

  private requireHost(playerId: string) {
    if (playerId !== this.host.hostId()) throw new RoomError("not_host");
  }

  /**
   * Chat libre : bloquer les messages contenant un thème caché servirait d'oracle (un message
   * refusé confirmerait le thème d'un joueur, sans risque). Les thèmes ne sont jamais vérifiés.
   */
  allowChat(): boolean {
    return true;
  }

  /** Départs (la partie continue sans eux), déconnexions et reconnexions. */
  playersChanged() {
    if (!this._running) return this.host.changed();
    const present = new Set(this.host.players().map((p) => p.id));
    for (const id of this.order) {
      if (present.has(id) || this.left.has(id)) continue;
      this.left.add(id);
      const theme = this.themes.get(id);
      if (this.phase !== "themes" && theme && !this.foundBy.has(id)) {
        this.host.message(`${this.name(id)} a quitté la partie : son thème était « ${theme} ».`);
      }
    }

    switch (this.phase) {
      case "themes":
        return this.maybeStartTurns();
      case "turn":
        if (!this.turnPlayer || !this.isConnected(this.turnPlayer)) return this.nextTurn();
        if (this.targetsOf(this.turnPlayer).length === 0) return this.nextTurn();
        break;
      case "judging": {
        const w = this.currentWord;
        if (w && this.judgingComplete(w)) return this.closeJudging();
        break;
      }
      case "guessing": {
        const g = this.pendingGuess;
        if (g && (!this.isPresent(g.target) || !this.isPresent(g.guesser))) {
          return this.resolveGuess(null);
        }
        break;
      }
    }
    this.host.changed();
  }

  snapshotFor(playerId: string): ListeSnapshot {
    const ended = this.phase === "results";
    const current = this.currentWord;
    return {
      gameId: "liste",
      phase: this.phase,
      yourTheme: this.themes.get(playerId) ?? null,
      playing: this.order.includes(playerId) && !this.left.has(playerId),
      players: this.order.map((id) => {
        const found = this.foundBy.has(id);
        return {
          playerId: id,
          ready: this.themes.has(id),
          theme: ended || found || id === playerId ? (this.themes.get(id) ?? null) : null,
          found,
          foundBy: this.foundBy.get(id) ?? null,
          score: this.scores.get(id) ?? 0,
          left: this.left.has(id),
        };
      }),
      turn: this.turn,
      turnPlayerId: this.turnPlayer,
      turnWordDone: this.turnWordDone,
      directGuess: this.settings.directGuess,
      words: this.words.map((w) => ({
        turn: w.turn,
        proposer: w.proposer,
        word: w.word,
        answers: w.judges.map((id) => {
          const answered = w.answers.has(id);
          // Réponses cachées pendant le jugement (sauf la sienne), pour ne pas influencer.
          const visible = w !== current || id === playerId;
          return {
            playerId: id,
            answered,
            fits: answered && visible ? w.answers.get(id)! : null,
          };
        }),
      })),
      guesses: this.guesses.map((g) => ({ ...g })),
      pendingGuess: this.pendingGuess ? { ...this.pendingGuess } : null,
    };
  }
}
