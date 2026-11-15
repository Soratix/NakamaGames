import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { GAMES } from "@nakamagames/shared";
import { useAuth } from "../auth/useAuth";
import { DiscordLoginButton } from "../components/DiscordLoginButton";
import { JoinByCode } from "../components/JoinByCode";
import { PublicRooms } from "../components/PublicRooms";
import { errorMessage, roomActions } from "../realtime/roomActions";
import { useSocketState } from "../realtime/socketStore";

const AUTH_ERRORS: Record<string, string> = {
  cancelled: "Connexion annulée.",
  state: "La connexion a expiré ou a été interrompue. Réessaie.",
  discord: "Discord n'a pas répondu correctement. Réessaie dans un instant.",
};

function GameList() {
  const navigate = useNavigate();
  const { socket, connected } = useSocketState();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function createRoom(gameId: string) {
    if (!socket) return;
    setPending(gameId);
    setError(null);
    const res = await roomActions(socket).create(gameId);
    setPending(null);
    if (res.ok) navigate(`/salon/${res.code}`);
    else setError(errorMessage(res.error));
  }

  return (
    <>
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      <ul className="grid w-full gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {GAMES.map((game) => (
          <li
            key={game.id}
            className="flex flex-col gap-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-5 text-left"
          >
            <span className="text-3xl" aria-hidden>
              {game.emoji}
            </span>
            <h2 className="text-lg font-semibold">{game.name}</h2>
            <p className="flex-1 text-sm text-zinc-400">{game.description}</p>
            <button
              type="button"
              disabled={!connected || pending !== null}
              onClick={() => void createRoom(game.id)}
              className="mt-2 self-start rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-violet-500 disabled:opacity-50"
            >
              {pending === game.id ? "Création…" : "Créer un salon"}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

export function HomePage() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const authError = AUTH_ERRORS[params.get("auth_error") ?? ""];

  return (
    <div className="flex flex-col items-center gap-8 text-center">
      {authError && (
        <p
          role="alert"
          className="w-full max-w-md rounded-lg border border-red-900 bg-red-950/60 px-4 py-2 text-sm text-red-200"
        >
          {authError}
        </p>
      )}

      {user === undefined ? null : user ? (
        <>
          <section className="flex w-full flex-col gap-4">
            <h1 className="text-left text-2xl font-bold sm:text-3xl">
              Salut {user.displayName}, on joue à quoi ?
            </h1>
            <GameList />
          </section>
          <section className="flex w-full flex-col items-start gap-2">
            <h2 className="text-lg font-semibold">Un ami t'a donné un code ?</h2>
            <JoinByCode />
          </section>
          <PublicRooms />
        </>
      ) : (
        <>
          <section className="flex flex-col items-center gap-6">
            <img
              src="/logo.webp"
              alt="NakamaGames"
              width={500}
              height={500}
              className="h-auto w-64 drop-shadow-[0_0_40px_rgba(139,92,246,0.35)] sm:w-80"
            />
            <p className="max-w-md text-zinc-300">
              Des mini-jeux multijoueurs à jouer entre amis. Crée un salon, invite ta bande, et que
              le meilleur gagne.
            </p>
            <DiscordLoginButton size="lg" />
          </section>
          <section className="flex w-full flex-col items-center gap-2">
            <p className="text-sm text-zinc-400">Ou rejoins un salon en invité :</p>
            <JoinByCode />
          </section>
          <PublicRooms />
        </>
      )}
    </div>
  );
}
