import { Link, Outlet, useLocation } from "react-router";
import { useAuth } from "../auth/useAuth";
import { DiscordLoginButton } from "./DiscordLoginButton";

export function Layout() {
  const { user } = useAuth();
  // L'accueil affiche déjà un grand bouton de connexion : inutile de le doubler dans l'en-tête.
  const isHome = useLocation().pathname === "/";

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-10 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4">
          <Link to="/" className="flex items-center gap-2 font-bold tracking-tight">
            <img src="/icon-192.png" alt="" width={32} height={32} className="size-8" />
            <span>
              Nakama<span className="text-violet-400">Games</span>
            </span>
          </Link>

          {user === undefined ? null : user ? (
            <Link
              to="/compte"
              className="flex items-center gap-2 rounded-full py-1 pr-3 pl-1 transition hover:bg-zinc-800"
              aria-label="Mon compte"
            >
              <img src={user.avatarUrl} alt="" className="size-8 rounded-full" />
              <span className="max-w-[10rem] truncate text-sm font-medium">{user.displayName}</span>
            </Link>
          ) : isHome ? null : (
            <DiscordLoginButton />
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        <Outlet />
      </main>

      <footer className="border-t border-zinc-800/80 py-6 text-center text-xs text-zinc-500">
        <Link to="/confidentialite" className="hover:text-zinc-300">
          Confidentialité
        </Link>
      </footer>
    </div>
  );
}
