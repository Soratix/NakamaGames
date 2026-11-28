import type {
  GameSnapshot,
  QuizSettings,
  RoomState,
  UndercoverSettings,
} from "@nakamagames/shared";
import type { ActionResult, RoomActions } from "../realtime/roomActions";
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
