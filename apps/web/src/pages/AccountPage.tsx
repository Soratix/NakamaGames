import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { useAuth } from "../auth/useAuth";

export function AccountPage() {
  const { user, logout, deleteAccount } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Confirmation affichée dans la page : les boîtes natives (window.confirm) sont bloquées
  // par certains navigateurs intégrés et sont peu pratiques sur mobile.
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  if (user === undefined) return null;
  if (user === null) return <Navigate to="/" replace />;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      navigate("/", { replace: true });
    } catch {
      setError("Une erreur est survenue. Réessaie.");
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-md flex-col gap-6">
      <h1 className="text-2xl font-bold">Mon compte</h1>

      <div className="flex items-center gap-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
        <img src={user.avatarUrl} alt="" className="size-16 rounded-full" />
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold">{user.displayName}</p>
          <p className="truncate text-sm text-zinc-400">@{user.username}</p>
        </div>
      </div>
      <p className="text-sm text-zinc-400">
        Ton pseudo et ton avatar sont repris de Discord et mis à jour à chaque connexion.
      </p>

      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}

      <button
        type="button"
        disabled={busy}
        onClick={() => void run(logout)}
        className="rounded-lg bg-zinc-800 px-4 py-2 font-medium transition hover:bg-zinc-700 disabled:opacity-50"
      >
        Se déconnecter
      </button>

      <section className="mt-6 flex flex-col gap-3 rounded-2xl border border-red-900/60 p-5">
        <h2 className="font-semibold text-red-300">Supprimer mon compte</h2>
        <p className="text-sm text-zinc-400">
          Efface définitivement tes données de NakamaGames. Voir la{" "}
          <Link to="/confidentialite" className="underline hover:text-zinc-200">
            politique de confidentialité
          </Link>
          .
        </p>
        {confirmingDelete ? (
          <div role="alertdialog" aria-labelledby="delete-confirm" className="flex flex-col gap-3">
            <p id="delete-confirm" className="text-sm font-medium text-red-200">
              Toutes tes données seront effacées. Cette action est irréversible. On confirme ?
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(deleteAccount)}
                className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-600 disabled:opacity-50"
              >
                {busy ? "Suppression…" : "Oui, supprimer définitivement"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmingDelete(false)}
                className="rounded-lg bg-zinc-800 px-4 py-2 text-sm font-medium transition hover:bg-zinc-700 disabled:opacity-50"
              >
                Annuler
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmingDelete(true)}
            className="self-start rounded-lg bg-red-900/70 px-4 py-2 text-sm font-medium text-red-100 transition hover:bg-red-800 disabled:opacity-50"
          >
            Supprimer mon compte
          </button>
        )}
      </section>
    </div>
  );
}
