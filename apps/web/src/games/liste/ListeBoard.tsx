import type { ListeSnapshot, ListeWord, RoomPlayer } from "@nakamagames/shared";
import { Avatar } from "../../components/Avatar";

/**
 * Joueurs dans l'ordre de jeu (thème s'il est connu, score), puis le tableau des mots proposés
 * avec la réponse de chaque joueur sur la même ligne.
 */
export function ListeBoard({
  game,
  players,
  you,
}: {
  game: ListeSnapshot;
  players: Map<string, RoomPlayer>;
  you: string;
}) {
  const name = (id: string | null) => (id ? (players.get(id)?.displayName ?? "Joueur parti") : "?");

  return (
    <div className="flex flex-col gap-3">
      <ul className="grid gap-2 sm:grid-cols-2">
        {game.players.map((p) => {
          const info = players.get(p.playerId);
          const isTurn = game.turnPlayerId === p.playerId;
          return (
            <li
              key={p.playerId}
              className={`flex flex-col gap-1 rounded-xl border px-3 py-2 transition ${
                isTurn
                  ? "border-violet-500 bg-violet-950/40"
                  : p.left
                    ? "border-zinc-900 bg-zinc-950/60 opacity-60"
                    : "border-zinc-800 bg-zinc-900"
              }`}
            >
              <div className="flex items-center gap-3">
                <Avatar
                  name={info?.displayName ?? "?"}
                  url={info?.avatarUrl ?? null}
                  size="size-8"
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">
                    {name(p.playerId)}
                    {p.playerId === you && <span className="text-zinc-400"> (toi)</span>}
                  </span>
                  <span className="flex flex-wrap items-center gap-1 text-xs text-zinc-400">
                    {game.phase === "themes" && (
                      <span className={p.ready ? "text-emerald-300" : ""}>
                        {p.ready ? "✓ thème prêt" : "✍️ écrit son thème…"}
                      </span>
                    )}
                    {isTurn && <span className="text-violet-300">🎯 à son tour</span>}
                    {p.left && <span>A quitté la partie</span>}
                    {info && !info.connected && !p.left && <span>· déconnecté</span>}
                  </span>
                </span>
                {game.phase !== "themes" && (
                  <span className="text-sm text-zinc-300" title="Thèmes trouvés">
                    🏆 {p.score}
                  </span>
                )}
              </div>

              {p.theme && (
                <p className="text-sm">
                  <span className="text-zinc-400">Thème : </span>
                  <strong className={p.found ? "text-emerald-200" : "text-violet-200"}>
                    {p.theme}
                  </strong>
                  {p.foundBy && (
                    <span className="text-zinc-400"> · trouvé par {name(p.foundBy)}</span>
                  )}
                  {!p.found && p.playerId === you && game.phase !== "results" && (
                    <span className="text-zinc-500"> (secret)</span>
                  )}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      {game.words.length > 0 && <WordsTable game={game} name={name} you={you} />}
    </div>
  );
}

/** Une ligne par mot proposé (le plus récent en haut), une colonne par joueur. */
function WordsTable({
  game,
  name,
  you,
}: {
  game: ListeSnapshot;
  name: (id: string | null) => string;
  you: string;
}) {
  const judging = game.phase === "judging";
  const last = game.words.length - 1;
  const rows = game.words.map((w, i) => ({ w, current: judging && i === last })).reverse();

  return (
    <section className="flex flex-col gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-2">
      <h3 className="px-1 text-sm font-semibold text-zinc-300">
        Mots proposés <span className="font-normal text-zinc-500">({game.words.length})</span>
      </h3>
      <div className="max-h-96 overflow-auto rounded-lg">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr className="text-xs text-zinc-400">
              <th className="sticky top-0 left-0 z-20 bg-zinc-900 px-2 py-1 text-left font-medium">
                Mot
              </th>
              {game.players.map((p) => (
                <th
                  key={p.playerId}
                  className={`sticky top-0 z-10 max-w-28 truncate bg-zinc-900 px-2 py-1 text-center font-medium ${
                    p.playerId === you ? "text-violet-300" : ""
                  }`}
                  title={name(p.playerId)}
                >
                  {name(p.playerId)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ w, current }, i) => (
              <tr key={rows.length - i} className={current ? "bg-violet-950/40" : ""}>
                <td
                  className={`sticky left-0 z-10 border-t border-zinc-800 px-2 py-1 ${
                    current ? "bg-violet-950" : "bg-zinc-900"
                  }`}
                >
                  <span className="font-medium text-zinc-100">{w.word}</span>
                  <span className="block text-xs text-zinc-500">
                    T{w.turn} · {name(w.proposer)}
                  </span>
                </td>
                {game.players.map((p) => (
                  <td key={p.playerId} className="border-t border-zinc-800 px-1 py-1 text-center">
                    <Cell w={w} playerId={p.playerId} current={current} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Cell({ w, playerId, current }: { w: ListeWord; playerId: string; current: boolean }) {
  const base = "inline-flex min-w-9 justify-center rounded-md px-2 py-0.5 font-semibold";
  if (w.proposer === playerId)
    return (
      <span className={`${base} font-normal text-zinc-600`} title="A proposé ce mot">
        ✎
      </span>
    );
  const a = w.answers.find((x) => x.playerId === playerId);
  if (!a) return null;
  if (a.fits === true)
    return (
      <span
        className={`${base} bg-emerald-800/70 text-emerald-100`}
        title="Fait partie de sa liste"
      >
        Oui
      </span>
    );
  if (a.fits === false)
    return (
      <span className={`${base} bg-red-900/60 text-red-200`} title="Ne fait pas partie de sa liste">
        Non
      </span>
    );
  if (current)
    return (
      <span
        className={`${base} font-normal text-zinc-400 italic`}
        title={a.answered ? "A répondu" : "Réponse en attente"}
      >
        {a.answered ? "✔" : "…"}
      </span>
    );
  return (
    <span className={`${base} font-normal text-zinc-600`} title="Pas de réponse">
      —
    </span>
  );
}
