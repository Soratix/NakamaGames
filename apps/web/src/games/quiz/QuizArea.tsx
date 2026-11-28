import { useMemo } from "react";
import {
  hostCanStartGame,
  type QuizSettings,
  type QuizSnapshot,
  type RoomState,
} from "@nakamagames/shared";
import type { ActionResult, RoomActions } from "../../realtime/roomActions";
import { QuizPlay } from "./QuizPlay";
import { QuizResults } from "./QuizResults";
import { QuizSettingsPanel } from "./QuizSettingsPanel";

/** Zone de jeu du salon : réglages + lancement, partie en cours, ou résultats. */
export function QuizArea({
  state,
  you,
  game,
  settings,
  actions,
  onResult,
}: {
  state: RoomState;
  you: string;
  game: QuizSnapshot | null;
  settings: QuizSettings;
  actions: RoomActions;
  /** Affiche l'erreur éventuelle renvoyée par une action. */
  onResult: (res: ActionResult) => void;
}) {
  const players = useMemo(() => new Map(state.players.map((p) => [p.id, p])), [state.players]);
  const isHost = state.hostId === you;
  const canStart = hostCanStartGame(state);

  if (game && game.phase !== "results" && state.status === "playing") {
    return <QuizPlay game={game} players={players} you={you} isHost={isHost} actions={actions} />;
  }

  return (
    <div className="flex flex-col items-center gap-4">
      {game?.phase === "results" && <QuizResults game={game} players={players} you={you} />}

      <QuizSettingsPanel
        settings={settings}
        editable={isHost}
        onChange={(patch: Partial<QuizSettings>) => void actions.gameSettings(patch).then(onResult)}
      />

      <div className="flex flex-col items-center gap-2 text-center">
        <p className="text-zinc-300">
          {!canStart
            ? isHost
              ? "En invité, tu ne peux pas lancer de partie. Nomme hôte un joueur connecté avec Discord, ou connecte-toi."
              : "L'hôte est un invité : il doit passer le rôle à un joueur connecté avec Discord pour lancer la partie."
            : isHost
              ? "Quand tout le monde est là, lance la partie !"
              : "En attente de l'hôte pour lancer la partie…"}
        </p>
        {isHost && canStart && (
          <button
            type="button"
            onClick={() => void actions.startGame().then(onResult)}
            className="rounded-xl bg-violet-600 px-6 py-3 text-lg font-semibold text-white shadow-lg shadow-violet-900/40 transition hover:bg-violet-500"
          >
            {game?.phase === "results" ? "Rejouer" : "Lancer la partie"}
          </button>
        )}
      </div>
    </div>
  );
}
