// Types et règles d'Undercover partagés entre serveur et client.
//
// Principe : tous les joueurs reçoivent le même mot, sauf le ou les imposteurs qui reçoivent un
// mot proche. Chacun son tour donne un indice ; après quelques tours d'indices, on vote.

/** single : un seul vote décide de la partie ; elimination : le joueur désigné sort, on continue. */
export type UndercoverEndMode = "single" | "elimination";
/** Égalité au vote : nouveau vote entre les ex æquo, tirage au sort, ou personne n'est éliminé. */
export type UndercoverTieRule = "revote" | "random" | "nobody";

export interface UndercoverSettings {
  impostorCount: number;
  /** L'imposteur voit « Tu es l'imposteur » (sinon il ne voit que son mot). */
  impostorKnows: boolean;
  /** Tours d'indices avant chaque vote. */
  cluesPerVote: number;
  /** Secondes pour donner son indice (0 = sans chrono). */
  clueTime: number;
  /** Secondes pour voter (0 = sans chrono). */
  voteTime: number;
  endMode: UndercoverEndMode;
  tieRule: UndercoverTieRule;
  /** Le rôle du joueur éliminé est révélé à tous. */
  revealRole: boolean;
  /** Un imposteur démasqué peut tenter de deviner le mot des civils pour gagner quand même. */
  lastChance: boolean;
  // --- Mode élimination : conditions de victoire des imposteurs (cumulables) ---
  /** Les imposteurs gagnent dès qu'ils sont au moins aussi nombreux que les civils. */
  winAtParity: boolean;
  /** Les imposteurs gagnent s'il ne reste que ce nombre de joueurs ou moins (0 = désactivé). */
  winAtPlayersLeft: number;
  /** Les imposteurs gagnent s'ils sont encore là après ce nombre de votes (0 = illimité). */
  maxVotes: number;
}

export const UNDERCOVER_LIMITS = {
  impostorCount: { min: 1, max: 5 },
  cluesPerVote: { min: 1, max: 5 },
  /** 0 = sans chrono, sinon entre min et max. */
  clueTime: { min: 10, max: 180 },
  voteTime: { min: 15, max: 300 },
  winAtPlayersLeft: { min: 3, max: 15 },
  maxVotes: { min: 1, max: 15 },
  clue: 50,
  word: 40,
} as const;

export const UNDERCOVER_MIN_PLAYERS = 3;
/** Affichage des mots avant le premier indice. */
export const UNDERCOVER_WORD_MS = 6000;
/** Affichage du résultat d'un vote. */
export const UNDERCOVER_ELIMINATION_MS = 6000;
/** Temps laissé à l'imposteur démasqué pour deviner le mot des civils. */
export const UNDERCOVER_GUESS_MS = 30_000;

export const DEFAULT_UNDERCOVER_SETTINGS: UndercoverSettings = {
  impostorCount: 1,
  impostorKnows: false,
  cluesPerVote: 2,
  clueTime: 0,
  voteTime: 0,
  endMode: "elimination",
  tieRule: "revote",
  revealRole: true,
  lastChance: false,
  winAtParity: true,
  winAtPlayersLeft: 0,
  maxVotes: 0,
};

/** Nombre maximal d'imposteurs pour un nombre de joueurs : il faut plus de civils que d'imposteurs. */
export function maxImpostors(playerCount: number): number {
  return Math.max(0, Math.floor((playerCount - 1) / 2));
}

export type UndercoverRole = "civil" | "impostor";
export type UndercoverWinner = "civils" | "impostors";

/**
 * word : chacun découvre son mot ; clues : indices chacun son tour ; vote ; elimination : résultat
 * du vote ; guess : l'imposteur démasqué tente de deviner le mot des civils ; results : fin.
 */
export type UndercoverPhase = "word" | "clues" | "vote" | "elimination" | "guess" | "results";

export interface UndercoverPlayerView {
  playerId: string;
  alive: boolean;
  /** Rôle, quand il est connu de tous (éliminé avec révélation, ou fin de partie). */
  role: UndercoverRole | null;
  /** Mot du joueur : uniquement en fin de partie. */
  word: string | null;
}

export interface UndercoverClue {
  playerId: string;
  /** null : le joueur a passé son tour (chrono écoulé, déconnexion…). */
  text: string | null;
  /** Numéro du vote que ces indices précèdent (1 = avant le premier vote). */
  cycle: number;
  /** Tour d'indices dans ce cycle (1 à cluesPerVote). */
  round: number;
}

export interface UndercoverVoteResult {
  /** Voix reçues par joueur, décroissant. */
  tally: Array<{ playerId: string; votes: number }>;
  /** Qui a voté pour qui. */
  ballots: Array<{ voter: string; target: string }>;
  eliminated: string | null;
  /** Rôle de l'éliminé (null si non révélé ou personne d'éliminé). */
  role: UndercoverRole | null;
  /** Égalité : nouveau vote entre les ex æquo. */
  revote: boolean;
  /** Égalité tranchée au hasard. */
  random: boolean;
}

export interface UndercoverSnapshot {
  gameId: "undercover";
  phase: UndercoverPhase;
  /** Fin de la phase en cours (heure du serveur, ms), ou null sans chrono. */
  endsAt: number | null;
  durationMs: number;
  /** Ton mot (null si tu regardes la partie sans jouer). */
  yourWord: string | null;
  /** Ton rôle, si tu le connais (réglage « l'imposteur le sait », ou fin de partie). */
  yourRole: UndercoverRole | null;
  impostorCount: number;
  /** Joueurs de la partie, dans l'ordre de parole. */
  players: UndercoverPlayerView[];
  /** Joueur qui doit donner son indice (phase clues). */
  turnPlayerId: string | null;
  /** Cycle en cours (= numéro du prochain vote) et tour d'indices dans ce cycle. */
  cycle: number;
  round: number;
  cluesPerVote: number;
  clues: UndercoverClue[];
  /** Joueurs pour qui on peut voter (phase vote). */
  candidates: string[];
  /** Joueurs ayant déjà voté (pas pour qui). */
  voted: string[];
  yourVote: string | null;
  /** Résultat du dernier vote (phases elimination, guess, results). */
  lastVote: UndercoverVoteResult | null;
  /** Imposteur qui tente de deviner le mot des civils (phase guess). */
  guesser: string | null;
  /** Sa proposition, une fois faite. */
  guess: { text: string; correct: boolean } | null;
  winner: UndercoverWinner | null;
  /** Les deux mots : en fin de partie uniquement. */
  words: { civil: string; impostor: string } | null;
}

/** Action envoyée par un joueur pendant la partie. */
export type UndercoverAction =
  | { type: "clue"; text: string }
  | { type: "vote"; target: string }
  | { type: "guess"; text: string }
  /** Hôte : passe le tour du joueur absent, ou clôt le vote. */
  | { type: "skip" };

export interface UndercoverActionResult {
  /** Proposition de l'imposteur démasqué : juste ou non. */
  correct?: boolean;
}
