import { useMemo } from "react";
import {
  LISTE_MIN_PLAYERS,
  hostCanStartGame,
  type ListeSettings,
  type ListeSnapshot,
  type RoomPlayer,
  type RoomState,
} from "@nakamagames/shared";
import type { ActionResult, RoomActions } from "../../realtime/roomActions";
import { ListeBoard } from "./ListeBoard";
import { GuessHistory, ListePlay } from "./ListePlay";

/** Zone de jeu du salon de la Liste : réglages + lancement, partie en cours, ou résultats. */
export function ListeArea({
  state,
  you,
  game,
  settings,
  actions,
  onResult,
}: {
  state: RoomState;
  you: string;
  game: ListeSnapshot | null;
  settings: ListeSettings;
  actions: RoomActions;
  onResult: (res: ActionResult) => void;
}) {
  const players = useMemo(() => new Map(state.players.map((p) => [p.id, p])), [state.players]);
  const isHost = state.hostId === you;
  const canStart = hostCanStartGame(state);
  const count = state.players.length;
  const enough = count >= LISTE_MIN_PLAYERS;

  if (game && game.phase !== "results" && state.status === "playing") {
    return <ListePlay game={game} players={players} you={you} isHost={isHost} actions={actions} />;
  }

  return (
    <div className="flex flex-col items-center gap-4">
      {game?.phase === "results" && <ListeResults game={game} players={players} you={you} />}

      <section className="flex w-full flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-left">
        <h2 className="font-semibold">Comment jouer</h2>
        <ol className="list-inside list-decimal space-y-1 text-sm text-zinc-300">
          <li>Chacun écrit en secret le thème de sa liste (ex. « fruits rouges »).</li>
          <li>
            Chacun son tour, un joueur propose un mot : les autres disent s'il fait partie de leur
            liste.
          </li>
          <li>
            Il peut ensuite cibler un joueur et deviner le thème de sa liste : la cible valide si
            c'est bon. Chaque thème trouvé rapporte un point.
          </li>
        </ol>
        <label className="flex items-center justify-between gap-3 border-t border-zinc-800 pt-3 text-sm">
          <span>
            Deviner sans proposer de mot
            <span className="block text-xs text-zinc-400">
              Sinon, il faut proposer un mot avant de tenter un thème
            </span>
          </span>
          <input
            type="checkbox"
            className="size-5 shrink-0 accent-violet-500 disabled:opacity-60"
            disabled={!isHost}
            checked={settings.directGuess}
            onChange={(e) =>
              void actions.gameSettings({ directGuess: e.target.checked }).then(onResult)
            }
          />
        </label>
      </section>

      <div className="flex flex-col items-center gap-2 text-center">
        <p className="text-zinc-300">
          {!canStart
            ? isHost
              ? "En invité, tu ne peux pas lancer de partie. Nomme hôte un joueur connecté avec Discord, ou connecte-toi."
              : "L'hôte est un invité : il doit passer le rôle à un joueur connecté avec Discord pour lancer la partie."
            : !enough
              ? `Il faut au moins ${LISTE_MIN_PLAYERS} joueurs (${count} pour l'instant).`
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

function ListeResults({
  game,
  players,
  you,
}: {
  game: ListeSnapshot;
  players: Map<string, RoomPlayer>;
  you: string;
}) {
  const name = (id: string | null) => (id ? (players.get(id)?.displayName ?? "Joueur parti") : "?");
  const best = Math.max(0, ...game.players.map((p) => p.score));
  const winners = best > 0 ? game.players.filter((p) => p.score === best) : [];
  const won = winners.some((p) => p.playerId === you);

  return (
    <section className="flex w-full flex-col gap-4 rounded-2xl border border-violet-800/60 bg-violet-950/30 p-5">
      <div className="flex flex-col items-center gap-1 text-center">
        <h2 className="text-xl font-bold">
          {winners.length === 0
            ? "Partie terminée"
            : `🏆 ${winners.map((p) => name(p.playerId)).join(", ")} ${
                winners.length > 1 ? "gagnent" : "gagne"
              } !`}
        </h2>
        {won && <p className="text-zinc-300">Bravo, tu fais partie des gagnants 🎉</p>}
        <p className="text-sm text-zinc-400">
          {game.players.filter((p) => p.found).length} / {game.players.length} thème(s) trouvé(s) en{" "}
          {game.turn} tour(s)
        </p>
      </div>
      <ListeBoard game={game} players={players} you={you} />
      {game.guesses.length > 0 && (
        <GuessHistory guesses={game.guesses} pending={false} name={name} />
      )}
    </section>
  );
}
