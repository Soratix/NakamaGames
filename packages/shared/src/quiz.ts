// Types et règles du quiz partagés entre serveur et client.

import type { EstimateMode } from "./estimate";

export type QuizScoring = "speed" | "fixed";

export interface QuizSettings {
  questionCount: number;
  /** Secondes par question. */
  timePerQuestion: number;
  /**
   * speed : le 1er à trouver gagne QUIZ_POINTS_MAX, puis les points baissent jusqu'à
   * QUIZ_POINTS_MIN à la fin du chrono. fixed : toute bonne réponse vaut QUIZ_POINTS_MAX.
   */
  scoring: QuizScoring;
  /** Affiche à tous les mauvaises propositions des joueurs, en direct. */
  showGuesses: boolean;
  /** Tags inclus : une question sort si elle porte au moins un de ces tags (vide = tous). */
  includeTags: string[];
  /** Tags exclus : une question qui porte l'un de ces tags ne sort jamais. */
  excludeTags: string[];
}

export const QUIZ_LIMITS = {
  questionCount: { min: 3, max: 50 },
  timePerQuestion: { min: 10, max: 60 },
} as const;

export const QUIZ_POINTS_MAX = 100;
export const QUIZ_POINTS_MIN = 50;
export const QUIZ_COUNTDOWN_MS = 3000;
export const QUIZ_REVEAL_MS = 5000;
export const QUIZ_ANSWER_MAX = 100;

export const DEFAULT_QUIZ_SETTINGS: QuizSettings = {
  questionCount: 15,
  timePerQuestion: 20,
  scoring: "speed",
  showGuesses: false,
  includeTags: [],
  excludeTags: [],
};

/**
 * Points d'une bonne réponse en mode « speed ».
 * Le 1er à trouver gagne le maximum ; ensuite décroissance linéaire jusqu'au minimum à la fin
 * du chrono, étalée sur le temps qui restait au moment de la 1re bonne réponse.
 */
export function quizSpeedPoints(firstFoundAt: number | null, endsAt: number, now: number): number {
  if (firstFoundAt === null || now <= firstFoundAt) return QUIZ_POINTS_MAX;
  const window = endsAt - firstFoundAt;
  if (window <= 0) return QUIZ_POINTS_MIN;
  const ratio = Math.min(1, (now - firstFoundAt) / window);
  return Math.round(QUIZ_POINTS_MAX - (QUIZ_POINTS_MAX - QUIZ_POINTS_MIN) * ratio);
}

export interface QuizTag {
  id: string;
  name: string;
  /** Nombre de questions jouables portant ce tag. */
  count: number;
}

/** Une question passe-t-elle le filtre de tags de la partie ? */
export function matchesTags(
  tags: readonly string[],
  settings: Pick<QuizSettings, "includeTags" | "excludeTags">,
): boolean {
  if (tags.some((t) => settings.excludeTags.includes(t))) return false;
  return settings.includeTags.length === 0 || tags.some((t) => settings.includeTags.includes(t));
}

export type QuizPhase = "countdown" | "question" | "reveal" | "results";

export interface QuizScore {
  playerId: string;
  score: number;
  /** A trouvé la question en cours (estimation : a répondu). */
  found: boolean;
  /** Points gagnés sur la question en cours (null si pas trouvé, ou estimation pas encore révélée). */
  points: number | null;
}

export interface QuizGuess {
  id: number;
  playerId: string;
  displayName: string;
  text: string;
}

export interface QuizSnapshot {
  gameId: "quiz";
  phase: QuizPhase;
  /** Index de la question courante (0 = première). */
  index: number;
  total: number;
  /** Fin de la phase en cours, en heure du serveur (ms). */
  endsAt: number;
  durationMs: number;
  /** Présente pendant « question » et « reveal » uniquement. */
  question: QuizQuestionView | null;
  /** Bonne réponse (questions à réponse libre) : uniquement pendant « reveal ». */
  answer: string | null;
  /** Bon ordre (questions de tri) : uniquement pendant « reveal ». */
  sortAnswer: QuizSortItem[] | null;
  /** Ordre actuel du joueur (questions de tri), pour retrouver son classement après une reconnexion. */
  yourOrder: string[] | null;
  /** Proposition du joueur (questions d'estimation), verrouillée une fois envoyée. */
  yourEstimate: number | null;
  /** Bonne valeur et propositions de tous (questions d'estimation) : uniquement pendant « reveal ». */
  estimateReveal: QuizEstimateReveal | null;
  /** Classement (score décroissant). */
  scores: QuizScore[];
  /** Mauvaises propositions (si l'option est activée), question en cours. */
  guesses: QuizGuess[];
  /** Premier à avoir trouvé la question en cours. */
  firstFoundBy: string | null;
}

export interface QuizSortItem {
  id: string;
  text: string | null;
  imageUrl: string | null;
  /** Détail montré à la révélation (ex. une date). */
  detail?: string | null;
}

export interface QuizEstimateGuess {
  playerId: string;
  displayName: string;
  value: number;
  points: number;
}

export interface QuizEstimateReveal {
  value: number;
  unit: string | null;
  mode: EstimateMode;
  tolerance: number;
  /** Précision montrée à la révélation (ex. « jusqu'au sommet »). */
  detail: string | null;
  /** Propositions, de la plus proche à la plus éloignée. */
  guesses: QuizEstimateGuess[];
}

export type QuizQuestionKind = "answer" | "sort" | "estimate";

/** Ce que voient les joueurs d'une question. */
export interface QuizQuestionView {
  /** « answer » : réponse tapée ; « sort » : éléments à remettre dans l'ordre ; « estimate » : nombre. */
  kind: QuizQuestionKind;
  prompt: string;
  imageUrl: string | null;
  /** Texte affiché en citation (citations, paroles). */
  quote: string | null;
  tags: string[];
  /** Éléments à ranger (mélangés), questions de tri uniquement. */
  items: QuizSortItem[] | null;
  /** Unité affichée (questions d'estimation, ex. « marches »), ou null. */
  unit: string | null;
}

/** Points d'une question de tri : proportionnels aux éléments bien placés (pas de rapidité). */
export function quizSortPoints(order: readonly string[], correct: readonly string[]): number {
  if (correct.length === 0) return 0;
  const good = correct.filter((id, i) => order[i] === id).length;
  return Math.round((QUIZ_POINTS_MAX * good) / correct.length);
}

/** Action envoyée par un joueur pendant la partie. */
export type QuizAction =
  | { type: "answer"; text: string }
  /** Nouvel ordre des éléments (questions de tri) : retenu tel quel à la fin du chrono. */
  | { type: "sort"; order: string[] }
  /** Proposition chiffrée (questions d'estimation) : une seule, verrouillée. */
  | { type: "estimate"; text: string };

/** Réponse du serveur à une proposition. */
export interface QuizAnswerResult {
  correct: boolean;
  points?: number;
  /** Valeur retenue (questions d'estimation). */
  value?: number;
}
