import type { RoomPlayer, UndercoverSnapshot } from "@nakamagames/shared";
import { Avatar } from "../../components/Avatar";

export function RoleBadge({ role }: { role: "civil" | "impostor" }) {
  return role === "impostor" ? (
    <span className="rounded-full bg-red-900/60 px-2 py-0.5 text-xs font-medium text-red-200">
      Imposteur
    </span>
  ) : (
    <span className="rounded-full bg-sky-900/60 px-2 py-0.5 text-xs font-medium text-sky-200">
      Civil
    </span>
  );
}

/** Joueurs dans l'ordre de parole, avec tous leurs indices (le cycle en cours mis en avant). */
export function UndercoverBoard({
  game,
  players,
  you,
}: {
  game: UndercoverSnapshot;
  players: Map<string, RoomPlayer>;
  you: string;
}) {
  return (
    <ul className="flex flex-col gap-2">
      {game.players.map((p) => {
        const info = players.get(p.playerId);
        const name = info?.displayName ?? "Joueur parti";
        const clues = game.clues.filter((c) => c.playerId === p.playerId);
        const isTurn = game.turnPlayerId === p.playerId;
        return (
          <li
            key={p.playerId}
            className={`flex flex-wrap items-center gap-3 rounded-xl border px-3 py-2 transition ${
              isTurn
                ? "border-violet-500 bg-violet-950/40"
                : p.alive
                  ? "border-zinc-800 bg-zinc-900"
                  : "border-zinc-900 bg-zinc-950/60 opacity-60"
            }`}
          >
            <Avatar name={name} url={info?.avatarUrl ?? null} size="size-8" />
            <span className="flex min-w-32 flex-col">
              <span className={`font-medium ${p.alive ? "" : "line-through"}`}>
                {name}
                {p.playerId === you && <span className="text-zinc-400"> (toi)</span>}
              </span>
              <span className="flex flex-wrap items-center gap-1 text-xs text-zinc-400">
                {isTurn && <span className="text-violet-300">💬 donne son indice…</span>}
                {!p.alive && <span>Éliminé</span>}
                {info && !info.connected && <span>· déconnecté</span>}
                {p.role && <RoleBadge role={p.role} />}
                {p.word && <span className="text-zinc-300">· {p.word}</span>}
              </span>
            </span>
            <span className="flex min-w-0 flex-1 flex-wrap justify-end gap-1">
              {clues.map((c, i) => (
                <span
                  key={i}
                  title={`Avant le vote ${c.cycle}, tour ${c.round}`}
                  className={`rounded-lg px-2 py-0.5 text-sm ${
                    c.text === null
                      ? "text-zinc-500 italic"
                      : c.cycle === game.cycle
                        ? "bg-zinc-800 text-zinc-100"
                        : "bg-zinc-900 text-zinc-400"
                  }`}
                >
                  {c.text ?? "passe"}
                </span>
              ))}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
