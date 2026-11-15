// Catalogue des mini-jeux. Ajouter un jeu = ajouter une entrée ici (+ son module serveur et son écran).

export type GameId = "quiz";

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
];

export function getGame(id: string): GameInfo | undefined {
  return GAMES.find((g) => g.id === id);
}
