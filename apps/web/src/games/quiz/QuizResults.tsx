import type { QuizSnapshot, RoomPlayer } from "@nakamagames/shared";
import { Avatar } from "../../components/Avatar";

const MEDALS = ["🥇", "🥈", "🥉"];

/** Classement final de la dernière partie. */
export function QuizResults({
  game,
  players,
  you,
}: {
  game: QuizSnapshot;
  players: Map<string, RoomPlayer>;
  you: string;
}) {
  const ranking = game.scores.filter((s) => players.has(s.playerId));
  const winner = ranking[0];

  return (
    <section className="flex w-full flex-col gap-4 rounded-2xl border border-violet-800/60 bg-violet-950/30 p-5">
      <h2 className="text-center text-xl font-bold">
        {winner && winner.score > 0
          ? winner.playerId === you
            ? "🏆 Tu as gagné !"
            : `🏆 ${players.get(winner.playerId)?.displayName} remporte la partie !`
          : "Partie terminée"}
      </h2>
      <ol className="flex flex-col gap-2">
        {ranking.map((s, i) => {
          const p = players.get(s.playerId)!;
          return (
            <li
              key={s.playerId}
              className={`flex items-center gap-3 rounded-xl px-3 py-2 ${
                i === 0 ? "bg-amber-500/15" : "bg-zinc-900/60"
              }`}
            >
              <span className="w-7 text-center text-lg">{MEDALS[i] ?? i + 1}</span>
              <Avatar name={p.displayName} url={p.avatarUrl} size="size-8" />
              <span className="min-w-0 flex-1 truncate font-medium">
                {p.displayName}
                {s.playerId === you && <span className="text-zinc-400"> (toi)</span>}
              </span>
              <span className="font-mono text-lg font-bold">{s.score}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
