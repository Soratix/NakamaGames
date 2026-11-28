// Catalogue des mini-jeux. Ajouter un jeu = ajouter une entrée ici (+ son module serveur et son écran).

import type { BluffAction, BluffActionResult, BluffSettings, BluffSnapshot } from "./bluff";
import type { ListeAction, ListeActionResult, ListeSettings, ListeSnapshot } from "./liste";
import type { QuizAction, QuizAnswerResult, QuizSettings, QuizSnapshot } from "./quiz";
import type {
  UndercoverAction,
  UndercoverActionResult,
  UndercoverSettings,
  UndercoverSnapshot,
} from "./undercover";

export type GameId = "quiz" | "undercover" | "liste" | "bluff";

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
  {
    id: "liste",
    name: "La Liste",
    description:
      "Chacun choisit en secret le thème de sa liste. Proposez des mots, observez qui les accepte, et devinez les thèmes des autres !",
    emoji: "📝",
    minPlayers: 2,
  },
  {
    id: "bluff",
    name: "Le Bluff",
    description:
      "Un mot rare, une vraie définition… et toutes celles que vous inventez. Trouvez la bonne et piégez les autres !",
    emoji: "🎭",
    minPlayers: 2,
  },
];

export function getGame(id: string): GameInfo | undefined {
  return GAMES.find((g) => g.id === id);
}

// --- Types propres à chaque jeu, réunis (le champ gameId des snapshots les distingue) ---

/** État de la partie tel que le voit un joueur. */
export type GameSnapshot = QuizSnapshot | UndercoverSnapshot | ListeSnapshot | BluffSnapshot;
export type GameAction = QuizAction | UndercoverAction | ListeAction | BluffAction;
export type GameActionResult =
  QuizAnswerResult | UndercoverActionResult | ListeActionResult | BluffActionResult;
/** Réglages de la partie (ceux du jeu du salon). */
export type GameSettings = QuizSettings | UndercoverSettings | ListeSettings | BluffSettings;
export type GameSettingsPatch =
  | Partial<QuizSettings>
  | Partial<UndercoverSettings>
  | Partial<ListeSettings>
  | Partial<BluffSettings>;
