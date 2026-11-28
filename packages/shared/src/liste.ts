// Types et règles du jeu de la Liste partagés entre serveur et client.
//
// Principe : chaque joueur écrit en secret le thème de sa liste (ex. « fruits rouges »).
// Chacun son tour, un joueur propose un mot : les autres disent si ce mot appartient à leur liste.
// Le joueur peut ensuite cibler quelqu'un et tenter de deviner son thème ; la cible valide.
// Pas de chrono : la partie avance au rythme des joueurs.

export interface ListeSettings {
  /** Le joueur peut tenter de deviner un thème dès le début de son tour, sans proposer de mot. */
  directGuess: boolean;
}

export const DEFAULT_LISTE_SETTINGS: ListeSettings = {
  directGuess: true,
};

export const LISTE_LIMITS = {
  theme: 60,
  word: 40,
  guess: 60,
} as const;

export const LISTE_MIN_PLAYERS = 2;

/**
 * themes : chacun écrit son thème ; turn : le joueur dont c'est le tour choisit quoi faire ;
 * judging : les autres disent si le mot proposé appartient à leur liste ; guessing : la cible
 * valide (ou non) la proposition de thème ; results : fin de partie.
 */
export type ListePhase = "themes" | "turn" | "judging" | "guessing" | "results";

export interface ListePlayerView {
  playerId: string;
  /** Phase themes : le joueur a écrit son thème. */
  ready: boolean;
  /** Thème : le tien, ceux déjà trouvés, et tous en fin de partie. */
  theme: string | null;
  found: boolean;
  /** Qui a trouvé ce thème. */
  foundBy: string | null;
  /** Thèmes trouvés par ce joueur. */
  score: number;
  /** A quitté la partie. */
  left: boolean;
}

export interface ListeAnswer {
  playerId: string;
  answered: boolean;
  /** Le mot fait partie de sa liste ; null tant que le jugement n'est pas terminé (ou sans réponse). */
  fits: boolean | null;
}

export interface ListeWord {
  /** Numéro du tour de jeu. */
  turn: number;
  proposer: string;
  word: string;
  answers: ListeAnswer[];
}

export interface ListeGuess {
  turn: number;
  guesser: string;
  target: string;
  text: string;
  /** null : en attente de validation, ou annulée (cible partie, hôte). */
  correct: boolean | null;
  /** Validée automatiquement (proposition identique au thème). */
  auto: boolean;
}

export interface ListeSnapshot {
  gameId: "liste";
  phase: ListePhase;
  /** Ton thème (null si tu ne l'as pas encore écrit, ou si tu regardes la partie). */
  yourTheme: string | null;
  /** Tu participes à la partie (sinon : spectateur). */
  playing: boolean;
  /** Joueurs de la partie, dans l'ordre de jeu. */
  players: ListePlayerView[];
  turn: number;
  turnPlayerId: string | null;
  /** Le joueur dont c'est le tour a déjà proposé un mot (jugé) pendant ce tour. */
  turnWordDone: boolean;
  directGuess: boolean;
  /** Mots proposés, du plus ancien au plus récent (le dernier est en cours en phase judging). */
  words: ListeWord[];
  guesses: ListeGuess[];
  /** Proposition de thème en attente de validation (phase guessing). */
  pendingGuess: ListeGuess | null;
}

/** Action envoyée par un joueur pendant la partie. */
export type ListeAction =
  | { type: "theme"; text: string }
  | { type: "word"; text: string }
  | { type: "judge"; fits: boolean }
  | { type: "guess"; target: string; text: string }
  | { type: "validate"; correct: boolean }
  /** Fin du tour (après avoir proposé un mot). */
  | { type: "pass" }
  /** Hôte : débloque la phase en cours (joueur absent…). */
  | { type: "skip" }
  /** Hôte : termine la partie et affiche les résultats. */
  | { type: "end" };

export interface ListeActionResult {
  /** Proposition de thème validée automatiquement. */
  correct?: boolean;
}
