import { Link, Outlet, useLocation } from "react-router";
import { useAuth } from "../auth/useAuth";
import { useSocketState } from "../realtime/socketStore";
import { DiscordLoginButton } from "./DiscordLoginButton";

export function Layout() {
  const { user, isAdmin } = useAuth();
  const { currentRoom } = useSocketState();
  const { pathname } = useLocation();
  // L'accueil affiche déjà un grand bouton de connexion : inutile de le doubler dans l'en-tête.
  const isHome = pathname === "/";
  const showRoomBanner = currentRoom !== null && pathname !== `/salon/${currentRoom}`;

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
            <div className="flex items-center gap-2">
              {isAdmin && (
                <Link
                  to="/admin/questions"
                  className="rounded-lg px-3 py-1.5 text-sm text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
                >
                  Questions
                </Link>
              )}
              <Link
                to="/compte"
                className="flex items-center gap-2 rounded-full py-1 pr-3 pl-1 transition hover:bg-zinc-800"
                aria-label="Mon compte"
              >
                <img src={user.avatarUrl} alt="" className="size-8 rounded-full" />
                <span className="hidden max-w-[10rem] truncate text-sm font-medium sm:inline">
                  {user.displayName}
                </span>
              </Link>
            </div>
          ) : isHome ? null : (
            <DiscordLoginButton />
          )}
        </div>
        {showRoomBanner && (
          <Link
            to={`/salon/${currentRoom}`}
            className="block bg-violet-900/60 px-4 py-2 text-center text-sm text-violet-100 hover:bg-violet-900"
          >
            Tu es dans le salon <span className="font-mono font-bold">{currentRoom}</span> — revenir
            au salon →
          </Link>
        )}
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
