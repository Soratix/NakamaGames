// Types et règles du Bluff partagés entre serveur et client.
//
// Principe : on affiche un mot rare. Chacun invente en secret une fausse définition plausible,
// puis toutes les définitions (la vraie au milieu) sont mélangées et chacun vote pour celle qu'il
// croit vraie. On marque en trouvant la vraie définition, et quand les autres tombent dans son
// piège.

export interface BluffSettings {
  /** Nombre de manches (un mot par manche). */
  rounds: number;
  /** Secondes pour écrire sa définition (0 = sans chrono). */
  writeTime: number;
  /** Secondes pour voter (0 = sans chrono). */
  voteTime: number;
  /** À 2 ou 3 joueurs, ajoute des définitions d'autres mots pour avoir plus de choix. */
  decoys: boolean;
}

export const BLUFF_LIMITS = {
  rounds: { min: 3, max: 15 },
  /** 0 = sans chrono, sinon entre min et max. */
  writeTime: { min: 30, max: 300 },
  voteTime: { min: 15, max: 180 },
  word: 40,
  definition: 200,
} as const;

export const DEFAULT_BLUFF_SETTINGS: BluffSettings = {
  rounds: 5,
  writeTime: 90,
  voteTime: 45,
  decoys: true,
};

export const BLUFF_MIN_PLAYERS = 2;

/** Barème d'une manche. */
export const BLUFF_POINTS = {
  /** Voter pour la vraie définition. */
  found: 2,
  /** Par joueur qui vote pour ta fausse définition. */
  fooled: 1,
  /** Dire qu'on connaît le mot (on ne vote pas). */
  knew: 1,
} as const;

/** Avec les fausses définitions de réserve, on vise au moins ce nombre de fausses définitions. */
export const BLUFF_DECOY_TARGET = 4;
export const BLUFF_DECOY_MAX = 2;

/** Affichage du mot avant l'écriture, et du résultat d'une manche. */
export const BLUFF_WORD_MS = 4000;
export const BLUFF_REVEAL_MS = 15_000;

/**
 * word : le mot s'affiche ; write : chacun écrit sa définition ; vote : chacun choisit la vraie ;
 * reveal : résultat de la manche ; results : fin de partie.
 */
export type BluffPhase = "word" | "write" | "vote" | "reveal" | "results";

export interface BluffPlayerView {
  playerId: string;
  score: number;
  /** Phase write : le joueur a écrit sa définition (ou dit qu'il connaît le mot). */
  ready: boolean;
  /** Phase vote : le joueur a voté. */
  voted: boolean;
  /** Le joueur a dit connaître le mot (visible de tous dès la phase de vote). */
  knew: boolean;
  /** A quitté la partie. */
  left: boolean;
}

/** Une définition proposée au vote. */
export interface BluffOption {
  id: string;
  text: string;
  /** C'est ta définition (tu ne peux pas voter pour elle). */
  mine: boolean;
  /** Révélé à la fin de la manche : la vraie définition, celle d'un joueur, ou une de réserve. */
  author: { kind: "true" } | { kind: "player"; playerId: string } | { kind: "decoy" } | null;
  /** Révélé à la fin de la manche : qui a voté pour elle. */
  voters: string[] | null;
}

export interface BluffRoundResult {
  /** Points gagnés pendant la manche, par joueur. */
  points: Array<{ playerId: string; points: number }>;
  /** Ce que les joueurs qui « connaissaient » le mot ont écrit. */
  knowers: Array<{ playerId: string; text: string }>;
}

export interface BluffSnapshot {
  gameId: "bluff";
  phase: BluffPhase;
  /** Fin de la phase en cours (heure du serveur, ms), ou null sans chrono. */
  endsAt: number | null;
  durationMs: number;
  round: number;
  rounds: number;
  word: string;
  /** Joueurs de la partie (présents au lancement), dans l'ordre d'arrivée. */
  players: BluffPlayerView[];
  /** Tu joues cette partie (sinon tu la regardes). */
  playing: boolean;
  /** Ta définition, une fois écrite. */
  yourDefinition: string | null;
  yourKnew: boolean;
  /** Définitions proposées (phases vote et reveal), mélangées. */
  options: BluffOption[];
  yourVote: string | null;
  /** Vraie définition : à la fin de la manche. */
  definition: string | null;
  /** Résultat de la manche (reveal et results). */
  lastRound: BluffRoundResult | null;
  /** Mots joués jusqu'ici avec leur définition (fin de partie). */
  history: Array<{ word: string; definition: string }>;
}

/** Action envoyée par un joueur pendant la partie. */
export type BluffAction =
  | { type: "define"; text: string }
  /** Je connais ce mot : j'écris sa définition, je marque un peu, mais je ne vote pas. */
  | { type: "know"; text: string }
  | { type: "vote"; option: string }
  /** Hôte : passe à la suite sans attendre les retardataires. */
  | { type: "skip" };

export interface BluffActionResult {
  /** Inutilisé : aligné sur les autres jeux (le client lit ce champ sur toute réponse). */
  correct?: boolean;
}
