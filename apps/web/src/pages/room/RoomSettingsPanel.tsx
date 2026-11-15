import {
  ROOM_PLAYERS_MAX,
  ROOM_PLAYERS_MIN,
  type RoomSettings,
  type RoomState,
} from "@nakamagames/shared";

export function RoomSettingsPanel({
  state,
  isHost,
  onChange,
}: {
  state: RoomState;
  isHost: boolean;
  onChange: (patch: Partial<RoomSettings>) => void;
}) {
  const options = [];
  for (let n = Math.max(ROOM_PLAYERS_MIN, state.players.length); n <= ROOM_PLAYERS_MAX; n++) {
    options.push(n);
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
      <h2 className="font-semibold">Réglages du salon</h2>
      <label className="flex items-center justify-between gap-3 text-sm">
        <span>Joueurs maximum</span>
        <select
          value={state.maxPlayers}
          disabled={!isHost}
          onChange={(e) => onChange({ maxPlayers: Number(e.target.value) })}
          className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 disabled:opacity-60"
        >
          {options.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center justify-between gap-3 text-sm">
        <span>
          Salon public
          <span className="block text-xs text-zinc-400">
            Visible sur l'accueil de tout le monde
          </span>
        </span>
        <input
          type="checkbox"
          checked={state.isPublic}
          disabled={!isHost}
          onChange={(e) => onChange({ isPublic: e.target.checked })}
          className="size-5 accent-violet-500 disabled:opacity-60"
        />
      </label>
      {!isHost && <p className="text-xs text-zinc-500">Seul l'hôte peut modifier les réglages.</p>}
    </section>
  );
}
