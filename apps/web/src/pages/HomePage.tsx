import { useSearchParams } from "react-router";
import { useAuth } from "../auth/useAuth";
import { DiscordLoginButton } from "../components/DiscordLoginButton";

const AUTH_ERRORS: Record<string, string> = {
  cancelled: "Connexion annulée.",
  state: "La connexion a expiré ou a été interrompue. Réessaie.",
  discord: "Discord n'a pas répondu correctement. Réessaie dans un instant.",
};

const GAMES = [
  {
    id: "quiz",
    name: "Quiz",
    description: "Culture générale ou thématique, en temps réel. Le plus rapide gagne !",
    emoji: "❓",
  },
];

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
        <section className="w-full">
          <h1 className="mb-6 text-2xl font-bold sm:text-3xl">
            Salut {user.displayName}, on joue à quoi ?
          </h1>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
                <span className="mt-2 self-start rounded-full bg-zinc-800 px-3 py-1 text-xs text-zinc-400">
                  Bientôt disponible
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section className="flex flex-col items-center gap-6">
          <img
            src="/logo.webp"
            alt="NakamaGames"
            width={500}
            height={500}
            className="h-auto w-64 drop-shadow-[0_0_40px_rgba(139,92,246,0.35)] sm:w-80"
          />
          <p className="max-w-md text-zinc-300">
            Des mini-jeux multijoueurs à jouer entre amis. Crée un salon, invite ta bande, et que le
            meilleur gagne.
          </p>
          <DiscordLoginButton size="lg" />
        </section>
      )}
    </div>
  );
}
