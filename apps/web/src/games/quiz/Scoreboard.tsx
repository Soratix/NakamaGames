import type { QuizSnapshot, RoomPlayer } from "@nakamagames/shared";
import { Avatar } from "../../components/Avatar";

/**
 * Classement en direct ; met en avant ceux qui ont trouvé la question en cours (estimation :
 * ceux qui ont répondu, sans les points avant la révélation).
 */
export function Scoreboard({
  game,
  players,
  you,
}: {
  game: QuizSnapshot;
  players: Map<string, RoomPlayer>;
  you: string;
}) {
  const showPoints = game.phase === "question" || game.phase === "reveal";
  return (
    <ol className="flex flex-col gap-1.5">
      {game.scores.map((s, i) => {
        const p = players.get(s.playerId);
        if (!p) return null;
        return (
          <li
            key={s.playerId}
            className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition ${
              s.found && showPoints && s.points !== 0 ? "bg-emerald-900/40" : ""
            } ${p.connected ? "" : "opacity-50"}`}
          >
            <span className="w-5 text-right text-xs text-zinc-500">{i + 1}</span>
            <Avatar name={p.displayName} url={p.avatarUrl} size="size-7" />
            <span className="min-w-0 flex-1 truncate">
              {p.displayName}
              {s.playerId === you && <span className="text-zinc-500"> (toi)</span>}
            </span>
            {showPoints && s.found && s.points === null && (
              <span className="text-xs font-semibold text-emerald-300">✓ répondu</span>
            )}
            {showPoints && s.found && s.points !== null && (
              <span className="text-xs font-semibold text-emerald-300">
                {s.playerId === game.firstFoundBy && "⚡ "}+{s.points}
              </span>
            )}
            <span className="w-12 text-right font-mono font-semibold">{s.score}</span>
          </li>
        );
      })}
    </ol>
  );
}
