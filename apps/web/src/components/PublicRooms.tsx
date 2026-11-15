import { useEffect, useState } from "react";
import { Link } from "react-router";
import { getGame, type PublicRoomSummary } from "@nakamagames/shared";

/** Salons publics ouverts, rafraîchis toutes les 10 secondes. */
export function PublicRooms() {
  const [rooms, setRooms] = useState<PublicRoomSummary[] | null>(null);

  useEffect(() => {
    let active = true;
    const load = () =>
      fetch("/api/rooms/public")
        .then((r) => (r.ok ? r.json() : { rooms: [] }))
        .then((data: { rooms: PublicRoomSummary[] }) => active && setRooms(data.rooms))
        .catch(() => active && setRooms([]));
    void load();
    const timer = setInterval(load, 10_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  if (!rooms || rooms.length === 0) return null;

  return (
    <section className="w-full text-left">
      <h2 className="mb-3 text-lg font-semibold">Salons publics</h2>
      <ul className="flex flex-col gap-2">
        {rooms.map((room) => {
          const game = getGame(room.gameId);
          return (
            <li key={room.code}>
              <Link
                to={`/salon/${room.code}`}
                className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 transition hover:border-violet-700"
              >
                <span className="text-2xl" aria-hidden>
                  {game?.emoji}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    {game?.name} · salon de {room.hostName}
                  </span>
                  <span className="text-sm text-zinc-400">
                    {room.playerCount}/{room.maxPlayers} joueurs
                    {room.status === "playing" && " · partie en cours"}
                  </span>
                </span>
                <span className="text-sm font-medium text-violet-400">Rejoindre →</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
