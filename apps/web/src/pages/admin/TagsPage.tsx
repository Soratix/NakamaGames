import { useEffect, useState, type FormEvent } from "react";
import { QUESTION_LIMITS, type AdminTag } from "@nakamagames/shared";
import { adminApi } from "../../api";
import { AdminOnly } from "./AdminTabs";

export function TagsPage() {
  return (
    <AdminOnly>
      <TagsAdmin />
    </AdminOnly>
  );
}

function TagsAdmin() {
  const [tags, setTags] = useState<AdminTag[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  async function reload() {
    try {
      setTags((await adminApi.tags()).tags);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    let active = true;
    adminApi
      .tags()
      .then((d) => active && setTags(d.tags))
      .catch((err: Error) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, []);

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      setError(null);
      await reload();
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    }
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    if (newName.trim() && (await run(() => adminApi.saveTag(null, newName.trim())))) setNewName("");
  }

  async function rename(e: FormEvent) {
    e.preventDefault();
    if (!renaming) return;
    if (await run(() => adminApi.saveTag(renaming.id, renaming.name.trim()))) setRenaming(null);
  }

  const input =
    "rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none";

  return (
    <>
      <header>
        <h1 className="text-2xl font-bold">Tags</h1>
        <p className="text-sm text-zinc-400">
          Chaque question, fiche ou question de tri porte un tag ; l'hôte d'une partie choisit les
          tags inclus et exclus.
        </p>
      </header>

      {error && (
        <p role="alert" className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-200">
          {error}
        </p>
      )}

      <form onSubmit={add} className="flex gap-2">
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          maxLength={QUESTION_LIMITS.tag}
          placeholder="Nouveau tag (ex. Pokémon, Années 90…)"
          aria-label="Nom du nouveau tag"
          className={`${input} min-w-0 flex-1`}
        />
        <button
          type="submit"
          disabled={!newName.trim()}
          className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
        >
          Ajouter
        </button>
      </form>

      <ul className="grid gap-2 sm:grid-cols-2">
        {(tags ?? []).map((t) => (
          <li
            key={t.id}
            className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2"
          >
            {renaming?.id === t.id ? (
              <form onSubmit={rename} className="flex min-w-0 flex-1 gap-2">
                <input
                  autoFocus
                  value={renaming.name}
                  onChange={(e) => setRenaming({ id: t.id, name: e.target.value })}
                  onKeyDown={(e) => e.key === "Escape" && setRenaming(null)}
                  maxLength={QUESTION_LIMITS.tag}
                  aria-label={`Nouveau nom pour ${t.name}`}
                  className={`${input} min-w-0 flex-1 py-1`}
                />
                <button
                  type="submit"
                  className="rounded-lg bg-zinc-800 px-2 text-sm hover:bg-zinc-700"
                >
                  OK
                </button>
              </form>
            ) : (
              <>
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{t.name}</span>
                  <span className="block text-xs text-zinc-500">
                    {t.questionCount} question(s) · {t.cardCount} fiche(s)
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setRenaming({ id: t.id, name: t.name })}
                  className="rounded-lg px-2 py-1 text-sm text-zinc-300 hover:bg-zinc-800"
                >
                  Renommer
                </button>
                {confirmDelete === t.id ? (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDelete(null);
                      void run(() => adminApi.removeTag(t.id));
                    }}
                    onBlur={() => setConfirmDelete(null)}
                    title="Le tag sera retiré des questions et fiches qui le portent"
                    className="rounded-lg bg-red-800 px-2 py-1 text-sm font-medium text-white"
                  >
                    Confirmer
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(t.id)}
                    className="rounded-lg px-2 py-1 text-sm text-red-300 hover:bg-red-950"
                  >
                    Supprimer
                  </button>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-zinc-500">
        Supprimer un tag le retire des questions et fiches qui le portent (elles restent jouables).
      </p>
    </>
  );
}
