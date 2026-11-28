import type { ListeSnapshot, ListeWord, RoomPlayer } from "@nakamagames/shared";
import { Avatar } from "../../components/Avatar";

interface Verdict {
  w: ListeWord;
  fits: boolean | null;
  /** Mot proposé par ce joueur (il ne le juge pas). */
  mine: boolean;
  /** Mot en cours de jugement. */
  current: boolean;
  /** A déjà répondu (réponse cachée pendant le jugement). */
  answered: boolean;
}

/**
 * Joueurs dans l'ordre de jeu : thème (s'il est connu), score, et les mots proposés jusqu'ici
 * avec leur verdict pour ce joueur (✓ dans sa liste, ✗ hors de sa liste).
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
  const judging = game.phase === "judging";

  return (
    <ul className="flex flex-col gap-2">
      {game.players.map((p) => {
        const info = players.get(p.playerId);
        const isTurn = game.turnPlayerId === p.playerId;
        const verdicts = game.words.flatMap((w, i): Verdict[] => {
          const a = w.answers.find((x) => x.playerId === p.playerId);
          const current = judging && i === game.words.length - 1;
          if (!a)
            return w.proposer === p.playerId
              ? [{ w, fits: null, mine: true, current, answered: false }]
              : [];
          return [{ w, fits: a.fits, mine: false, current, answered: a.answered }];
        });
        return (
          <li
            key={p.playerId}
            className={`flex flex-col gap-2 rounded-xl border px-3 py-2 transition ${
              isTurn
                ? "border-violet-500 bg-violet-950/40"
                : p.left
                  ? "border-zinc-900 bg-zinc-950/60 opacity-60"
                  : "border-zinc-800 bg-zinc-900"
            }`}
          >
            <div className="flex flex-wrap items-center gap-3">
              <Avatar name={info?.displayName ?? "?"} url={info?.avatarUrl ?? null} size="size-8" />
              <span className="flex min-w-32 flex-1 flex-col">
                <span className="font-medium">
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

            {verdicts.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {verdicts.map(({ w, fits, mine, current, answered }, i) => (
                  <span
                    key={i}
                    title={
                      mine
                        ? "Mot proposé par ce joueur"
                        : fits === null
                          ? current
                            ? answered
                              ? "A répondu"
                              : "Réponse en attente"
                            : "Pas de réponse"
                          : fits
                            ? "Fait partie de sa liste"
                            : "Ne fait pas partie de sa liste"
                    }
                    className={`rounded-lg px-2 py-0.5 text-sm ${
                      mine
                        ? "border border-dashed border-zinc-700 text-zinc-400"
                        : fits === true
                          ? "bg-emerald-900/60 text-emerald-100"
                          : fits === false
                            ? "bg-zinc-800 text-zinc-500 line-through"
                            : "bg-zinc-800 text-zinc-400 italic"
                    }`}
                  >
                    {fits === true && "✓ "}
                    {w.word}
                    {current && fits === null && !mine && (answered ? " ✔" : " …")}
                  </span>
                ))}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
