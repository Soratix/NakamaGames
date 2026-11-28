import { useMemo } from "react";
import {
  BLUFF_MIN_PLAYERS,
  hostCanStartGame,
  type BluffSettings,
  type BluffSnapshot,
  type RoomPlayer,
  type RoomState,
} from "@nakamagames/shared";
import type { ActionResult, RoomActions } from "../../realtime/roomActions";
import { BluffPlay, BluffScoreboard, RoundReveal } from "./BluffPlay";
import { BluffSettingsPanel } from "./BluffSettingsPanel";

/** Zone de jeu du salon Bluff : réglages + lancement, partie en cours, ou résultats. */
export function BluffArea({
  state,
  you,
  game,
  settings,
  actions,
  onResult,
}: {
  state: RoomState;
  you: string;
  game: BluffSnapshot | null;
  settings: BluffSettings;
  actions: RoomActions;
  onResult: (res: ActionResult) => void;
}) {
  const players = useMemo(() => new Map(state.players.map((p) => [p.id, p])), [state.players]);
  const isHost = state.hostId === you;
  const canStart = hostCanStartGame(state);
  const count = state.players.length;
  const enough = count >= BLUFF_MIN_PLAYERS;

  if (game && game.phase !== "results" && state.status === "playing") {
    return <BluffPlay game={game} players={players} you={you} isHost={isHost} actions={actions} />;
  }

  return (
    <div className="flex flex-col items-center gap-4">
      {game?.phase === "results" && <BluffResults game={game} players={players} you={you} />}

      <BluffSettingsPanel
        settings={settings}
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
              ? `Il faut au moins ${BLUFF_MIN_PLAYERS} joueurs (${count} pour l'instant).`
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

function BluffResults({
  game,
  players,
  you,
}: {
  game: BluffSnapshot;
  players: Map<string, RoomPlayer>;
  you: string;
}) {
  const name = (id: string) => players.get(id)?.displayName ?? "Joueur parti";
  const active = game.players.filter((p) => !p.left);
  const best = Math.max(0, ...active.map((p) => p.score));
  const winners = active.filter((p) => p.score === best);

  return (
    <section className="flex w-full flex-col gap-4 rounded-2xl border border-violet-800/60 bg-violet-950/30 p-5">
      <h2 className="text-center text-xl font-bold">
        {winners.length === 0
          ? "Partie terminée"
          : winners.length > 1
            ? `🎭 Égalité : ${winners.map((p) => name(p.playerId)).join(", ")} !`
            : winners[0]!.playerId === you
              ? "🎭 Tu remportes la partie !"
              : `🎭 ${name(winners[0]!.playerId)} remporte la partie !`}
      </h2>

      <BluffScoreboard game={game} players={players} you={you} />

      <details className="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium">
          Dernière manche : « {game.word} »
        </summary>
        <div className="mt-3">
          <RoundReveal game={game} name={name} />
        </div>
      </details>

      {game.history.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold text-zinc-300">Les mots de la partie</h3>
          <ul className="flex flex-col gap-1 text-sm">
            {game.history.map((h) => (
              <li key={h.word}>
                <strong className="text-violet-200">{h.word}</strong>
                <span className="text-zinc-400"> : {h.definition}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
