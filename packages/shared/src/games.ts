// Catalogue des mini-jeux. Ajouter un jeu = ajouter une entrée ici (+ son module serveur et son écran).

import type { QuizAction, QuizAnswerResult, QuizSettings, QuizSnapshot } from "./quiz";
import type {
  UndercoverAction,
  UndercoverActionResult,
  UndercoverSettings,
  UndercoverSnapshot,
} from "./undercover";

export type GameId = "quiz" | "undercover";

export interface GameInfo {
  id: GameId;
  name: string;
  description: string;
  emoji: string;
  minPlayers: number;
}

export const GAMES: readonly GameInfo[] = [
  {
    id: "quiz",
    name: "Quiz",
    description: "Culture générale ou thématique, en temps réel. Le plus rapide gagne !",
    emoji: "❓",
    minPlayers: 1,
  },
  {
    id: "undercover",
    name: "Undercover",
    description:
      "Tout le monde a le même mot… sauf l'imposteur. Donnez des indices, puis démasquez-le !",
    emoji: "🕵️",
    minPlayers: 3,
  },
];

export function getGame(id: string): GameInfo | undefined {
  return GAMES.find((g) => g.id === id);
}

// --- Types propres à chaque jeu, réunis (le champ gameId des snapshots les distingue) ---

/** État de la partie tel que le voit un joueur. */
export type GameSnapshot = QuizSnapshot | UndercoverSnapshot;
export type GameAction = QuizAction | UndercoverAction;
export type GameActionResult = QuizAnswerResult | UndercoverActionResult;
/** Réglages de la partie (ceux du jeu du salon). */
export type GameSettings = QuizSettings | UndercoverSettings;
export type GameSettingsPatch = Partial<QuizSettings> | Partial<UndercoverSettings>;
