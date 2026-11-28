import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  BLUFF_LIMITS,
  normalizeAnswer,
  type AdminBluffWord,
  type ImportResult,
} from "@nakamagames/shared";
import { adminApi } from "../../api";
import { AdminOnly } from "./AdminTabs";

export function BluffPage() {
  return (
    <AdminOnly>
      <BluffAdmin />
    </AdminOnly>
  );
}

const input =
  "rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none";
const primary =
  "rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-50";

function BluffAdmin() {
  const [words, setWords] = useState<AdminBluffWord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [word, setWord] = useState("");
  const [definition, setDefinition] = useState("");
  const [editing, setEditing] = useState<AdminBluffWord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [bulk, setBulk] = useState("");
  const [imported, setImported] = useState<ImportResult | null>(null);

  async function reload() {
    try {
      setWords((await adminApi.bluffWords()).words);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    let active = true;
    adminApi
      .bluffWords()
      .then((d) => active && setWords(d.words))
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
    if (await run(() => adminApi.saveBluffWord(null, { word, definition }))) {
      setWord("");
      setDefinition("");
    }
  }

  async function saveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const { id, word: w, definition: d } = editing;
    if (await run(() => adminApi.saveBluffWord(id, { word: w, definition: d }))) setEditing(null);
  }

  async function importBulk(e: FormEvent) {
    e.preventDefault();
    try {
      const result = await adminApi.importBluff(bulk);
      setImported(result);
      if (result.errors.length === 0) setBulk("");
      setError(null);
      await reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const filtered = useMemo(() => {
    const q = normalizeAnswer(search);
    if (!q) return words ?? [];
    return (words ?? []).filter((w) => normalizeAnswer(`${w.word} ${w.definition}`).includes(q));
  }, [words, search]);

  return (
    <>
      <header>
        <h1 className="text-2xl font-bold">Bluff</h1>
        <p className="text-sm text-zinc-400">
          Mots rares et leur vraie définition. À chaque manche, un mot est tiré au hasard ; les
          définitions des autres mots servent aussi de définitions de réserve quand on joue à peu.
          Écris des définitions courtes, dans le style d'un dictionnaire : les joueurs vont les
          imiter.
        </p>
      </header>

      {error && (
        <p role="alert" className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-200">
          {error}
        </p>
      )}

      <form onSubmit={add} className="flex flex-wrap gap-2">
        <input
          value={word}
          onChange={(e) => setWord(e.target.value)}
          maxLength={BLUFF_LIMITS.word}
          placeholder="Mot (ex. Callipyge)"
          aria-label="Mot"
          className={`${input} w-48`}
        />
        <input
          value={definition}
          onChange={(e) => setDefinition(e.target.value)}
          maxLength={BLUFF_LIMITS.definition}
          placeholder="Définition (ex. Qui a de belles fesses)"
          aria-label="Définition"
          className={`${input} min-w-0 flex-1`}
        />
        <button type="submit" disabled={!word.trim() || !definition.trim()} className={primary}>
          Ajouter
        </button>
      </form>

      <details className="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium">Ajouter plusieurs mots</summary>
        <form onSubmit={importBulk} className="mt-3 flex flex-col gap-2">
          <textarea
            value={bulk}
            onChange={(e) => setBulk(e.target.value)}
            rows={6}
            placeholder={
              "Un mot par ligne :\nCallipyge : Qui a de belles fesses\nPétrichor : Odeur de la terre après la pluie"
            }
            aria-label="Mots à ajouter, un par ligne"
            className={`${input} font-mono`}
          />
          <div className="flex items-center gap-3">
            <button type="submit" disabled={!bulk.trim()} className={primary}>
              Ajouter ces mots
            </button>
            {imported && (
              <span className="text-sm text-zinc-300">{imported.imported} mot(s) ajouté(s)</span>
            )}
          </div>
          {imported && imported.errors.length > 0 && (
            <ul className="text-xs text-amber-300">
              {imported.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </form>
      </details>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-zinc-400">
          {words === null ? "Chargement…" : `${words.length} mot(s)`}
        </span>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher…"
          aria-label="Rechercher un mot"
          className={`${input} w-56 py-1`}
        />
      </div>

      <ul className="flex flex-col gap-2">
        {filtered.map((w) => (
          <li
            key={w.id}
            className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2"
          >
            {editing?.id === w.id ? (
              <form onSubmit={saveEdit} className="flex min-w-0 flex-1 flex-wrap gap-2">
                <input
                  autoFocus
                  value={editing.word}
                  onChange={(e) => setEditing({ ...editing, word: e.target.value })}
                  onKeyDown={(e) => e.key === "Escape" && setEditing(null)}
                  maxLength={BLUFF_LIMITS.word}
                  aria-label="Mot"
                  className={`${input} w-40 py-1`}
                />
                <input
                  value={editing.definition}
                  onChange={(e) => setEditing({ ...editing, definition: e.target.value })}
                  onKeyDown={(e) => e.key === "Escape" && setEditing(null)}
                  maxLength={BLUFF_LIMITS.definition}
                  aria-label="Définition"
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
                  <span className="font-medium">{w.word}</span>
                  <span className="text-zinc-400"> : {w.definition}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setEditing(w)}
                  className="rounded-lg px-2 py-1 text-sm text-zinc-300 hover:bg-zinc-800"
                >
                  Modifier
                </button>
                {confirmDelete === w.id ? (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDelete(null);
                      void run(() => adminApi.removeBluffWord(w.id));
                    }}
                    onBlur={() => setConfirmDelete(null)}
                    className="rounded-lg bg-red-800 px-2 py-1 text-sm font-medium text-white"
                  >
                    Confirmer
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(w.id)}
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
    </>
  );
}
