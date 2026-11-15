import { useState } from "react";
import type { RoomState } from "@nakamagames/shared";
import { Avatar } from "../../components/Avatar";

export function PlayerList({
  state,
  you,
  onKick,
  onMakeHost,
}: {
  state: RoomState;
  you: string;
  onKick: (playerId: string) => void;
  onMakeHost: (playerId: string) => void;
}) {
  const isHost = state.hostId === you;
  // Exclusion en deux clics pour éviter les fausses manipulations.
  const [confirmKick, setConfirmKick] = useState<string | null>(null);

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
      <h2 className="font-semibold">
        Joueurs{" "}
        <span className="text-zinc-400">
          {state.players.length}/{state.maxPlayers}
        </span>
      </h2>
      <ul className="flex flex-col gap-2">
        {state.players.map((p) => (
          <li
            key={p.id}
            className={`flex items-center gap-3 rounded-xl px-2 py-1.5 ${p.connected ? "" : "opacity-50"}`}
          >
            <Avatar name={p.displayName} url={p.avatarUrl} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">
                {p.displayName}
                {p.id === you && <span className="text-zinc-400"> (toi)</span>}
              </p>
              <p className="flex flex-wrap gap-x-2 text-xs text-zinc-400">
                {p.id === state.hostId && <span className="text-amber-300">👑 Hôte</span>}
                {p.isGuest && <span>Invité</span>}
                {!p.connected && <span>Déconnecté…</span>}
              </p>
            </div>
            {isHost && p.id !== you && (
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  onClick={() => onMakeHost(p.id)}
                  title="Nommer hôte"
                  className="rounded-lg px-2 py-1 text-xs text-zinc-300 transition hover:bg-zinc-800"
                >
                  👑
                  <span className="sr-only"> Nommer {p.displayName} hôte</span>
                </button>
                {confirmKick === p.id ? (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmKick(null);
                      onKick(p.id);
                    }}
                    onBlur={() => setConfirmKick(null)}
                    className="rounded-lg bg-red-800 px-2 py-1 text-xs font-medium text-white"
                  >
                    Confirmer
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmKick(p.id)}
                    className="rounded-lg px-2 py-1 text-xs text-red-300 transition hover:bg-red-950"
                  >
                    Exclure
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
