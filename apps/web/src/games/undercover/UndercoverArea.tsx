import { useMemo } from "react";
import {
  UNDERCOVER_MIN_PLAYERS,
  hostCanStartGame,
  maxImpostors,
  type RoomPlayer,
  type RoomState,
  type UndercoverSettings,
  type UndercoverSnapshot,
} from "@nakamagames/shared";
import type { ActionResult, RoomActions } from "../../realtime/roomActions";
import { RoleBadge, UndercoverBoard } from "./UndercoverBoard";
import { UndercoverPlay, VoteOutcome } from "./UndercoverPlay";
import { UndercoverSettingsPanel } from "./UndercoverSettingsPanel";

/** Zone de jeu du salon Undercover : réglages + lancement, partie en cours, ou résultats. */
export function UndercoverArea({
  state,
  you,
  game,
  settings,
  actions,
  onResult,
}: {
  state: RoomState;
  you: string;
  game: UndercoverSnapshot | null;
  settings: UndercoverSettings;
  actions: RoomActions;
  onResult: (res: ActionResult) => void;
}) {
  const players = useMemo(() => new Map(state.players.map((p) => [p.id, p])), [state.players]);
  const isHost = state.hostId === you;
  const canStart = hostCanStartGame(state);
  const count = state.players.length;
  const enough = count >= UNDERCOVER_MIN_PLAYERS && settings.impostorCount <= maxImpostors(count);

  if (game && game.phase !== "results" && state.status === "playing") {
    return (
      <UndercoverPlay game={game} players={players} you={you} isHost={isHost} actions={actions} />
    );
  }

  return (
    <div className="flex flex-col items-center gap-4">
      {game?.phase === "results" && <UndercoverResults game={game} players={players} you={you} />}

      <UndercoverSettingsPanel
        settings={settings}
        playerCount={count}
        editable={isHost}
        onChange={(patch) => void actions.gameSettings(patch).then(onResult)}
      />

      <div className="flex flex-col items-center gap-2 text-center">
        <p className="text-zinc-300">
          {!canStart
            ? isHost
              ? "En invité, tu ne peux pas lancer de partie. Nomme hôte un joueur connecté avec Discord, ou connecte-toi."
              : "L'hôte est un invité : il doit passer le rôle à un joueur connecté avec Discord pour lancer la partie."
            : !enough
              ? count < UNDERCOVER_MIN_PLAYERS
                ? `Il faut au moins ${UNDERCOVER_MIN_PLAYERS} joueurs (${count} pour l'instant).`
                : `Trop d'imposteurs pour ${count} joueurs : il faut plus de civils que d'imposteurs.`
              : isHost
                ? "Quand tout le monde est là, lance la partie !"
                : "En attente de l'hôte pour lancer la partie…"}
        </p>
        {isHost && canStart && (
          <button
            type="button"
            disabled={!enough}
            onClick={() => void actions.startGame().then(onResult)}
            className="rounded-xl bg-violet-600 px-6 py-3 text-lg font-semibold text-white shadow-lg shadow-violet-900/40 transition hover:bg-violet-500 disabled:opacity-50"
          >
            {game?.phase === "results" ? "Rejouer" : "Lancer la partie"}
          </button>
        )}
      </div>
    </div>
  );
}

function UndercoverResults({
  game,
  players,
  you,
}: {
  game: UndercoverSnapshot;
  players: Map<string, RoomPlayer>;
  you: string;
}) {
  const name = (id: string) => players.get(id)?.displayName ?? "Joueur parti";
  const yourRole = game.yourRole;
  const won =
    yourRole &&
    ((game.winner === "civils" && yourRole === "civil") ||
      (game.winner === "impostors" && yourRole === "impostor"));

  return (
    <section className="flex w-full flex-col gap-4 rounded-2xl border border-violet-800/60 bg-violet-950/30 p-5">
      <div className="flex flex-col items-center gap-1 text-center">
        <h2 className="text-xl font-bold">
          {game.winner === "civils" ? "🎉 Les civils ont gagné !" : "🕵️ Les imposteurs ont gagné !"}
        </h2>
        {yourRole && (
          <p className="flex items-center gap-2 text-zinc-300">
            {won ? "Bravo, tu fais partie des gagnants" : "Perdu"} — tu étais{" "}
            <RoleBadge role={yourRole} />
          </p>
        )}
        {game.words && (
          <p className="text-zinc-300">
            Mot des civils : <strong className="text-sky-200">{game.words.civil}</strong> · mot des
            imposteurs : <strong className="text-red-200">{game.words.impostor}</strong>
          </p>
        )}
      </div>
      {game.lastVote && <VoteOutcome vote={game.lastVote} name={name} />}
      {game.guess && game.guesser && (
        <p className="text-center text-zinc-300">
          Dernière chance de {name(game.guesser)} : « {game.guess.text} »{" "}
          {game.guess.correct ? "✅" : "❌"}
        </p>
      )}
      <UndercoverBoard game={game} players={players} you={you} />
    </section>
  );
}
