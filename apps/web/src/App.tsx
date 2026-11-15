import { useServerStatus } from "./useServerStatus";

export function App() {
  const status = useServerStatus();

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col items-center justify-center gap-6 p-6 text-center">
      <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
        Nakama<span className="text-violet-400">Games</span>
      </h1>
      <p className="text-zinc-400">Des mini-jeux multijoueurs à jouer entre amis. Bientôt ici.</p>

      <div className="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm text-zinc-300">
        {status.kind === "connecting" && "Connexion au serveur…"}
        {status.kind === "error" && <span className="text-red-400">Serveur injoignable</span>}
        {status.kind === "connected" && (
          <span>
            <span className="text-emerald-400">●</span> Serveur {status.version} — latence{" "}
            {status.latencyMs ?? "…"} ms
          </span>
        )}
      </div>
    </main>
  );
}
