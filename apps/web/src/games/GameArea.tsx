import type {
  BluffSettings,
  GameSnapshot,
  ListeSettings,
  QuizSettings,
  RoomState,
  UndercoverSettings,
} from "@nakamagames/shared";
import type { ActionResult, RoomActions } from "../realtime/roomActions";
import { BluffArea } from "./bluff/BluffArea";
import { ListeArea } from "./liste/ListeArea";
import { QuizArea } from "./quiz/QuizArea";
import { UndercoverArea } from "./undercover/UndercoverArea";

/** Zone de jeu du salon : celle du jeu choisi à la création du salon. */
export function GameArea({
  state,
  you,
  game,
  actions,
  onResult,
}: {
  state: RoomState;
  you: string;
  game: GameSnapshot | null;
  actions: RoomActions;
  onResult: (res: ActionResult) => void;
}) {
  if (state.gameId === "bluff") {
    return (
      <BluffArea
        state={state}
        you={you}
        game={game?.gameId === "bluff" ? game : null}
        settings={state.gameSettings as BluffSettings}
        actions={actions}
        onResult={onResult}
      />
    );
  }
  if (state.gameId === "liste") {
    return (
      <ListeArea
        state={state}
        you={you}
        game={game?.gameId === "liste" ? game : null}
        settings={state.gameSettings as ListeSettings}
        actions={actions}
        onResult={onResult}
      />
    );
  }
  if (state.gameId === "undercover") {
    return (
      <UndercoverArea
        state={state}
        you={you}
        game={game?.gameId === "undercover" ? game : null}
        settings={state.gameSettings as UndercoverSettings}
        actions={actions}
        onResult={onResult}
      />
    );
  }
  return (
    <QuizArea
      state={state}
      you={you}
      game={game?.gameId === "quiz" ? game : null}
      settings={state.gameSettings as QuizSettings}
      actions={actions}
      onResult={onResult}
    />
  );
}
