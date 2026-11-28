import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  UNDERCOVER_LIMITS,
  normalizeAnswer,
  type AdminUndercoverPair,
  type ImportResult,
} from "@nakamagames/shared";
import { adminApi } from "../../api";
import { AdminOnly } from "./AdminTabs";

export function UndercoverPage() {
  return (
    <AdminOnly>
      <UndercoverAdmin />
    </AdminOnly>
  );
}

const input =
  "rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none";

function UndercoverAdmin() {
  const [pairs, setPairs] = useState<AdminUndercoverPair[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wordA, setWordA] = useState("");
  const [wordB, setWordB] = useState("");
  const [editing, setEditing] = useState<AdminUndercoverPair | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [bulk, setBulk] = useState("");
  const [imported, setImported] = useState<ImportResult | null>(null);

  async function reload() {
    try {
      setPairs((await adminApi.undercoverPairs()).pairs);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    let active = true;
    adminApi
      .undercoverPairs()
      .then((d) => active && setPairs(d.pairs))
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
    if (await run(() => adminApi.saveUndercoverPair(null, { wordA, wordB }))) {
      setWordA("");
      setWordB("");
    }
  }

  async function saveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const { id, wordA: a, wordB: b } = editing;
    if (await run(() => adminApi.saveUndercoverPair(id, { wordA: a, wordB: b }))) setEditing(null);
  }

  async function importBulk(e: FormEvent) {
    e.preventDefault();
    try {
      const result = await adminApi.importUndercover(bulk);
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
    if (!q) return pairs ?? [];
    return (pairs ?? []).filter((p) => normalizeAnswer(`${p.wordA} ${p.wordB}`).includes(q));
  }, [pairs, search]);

  return (
    <>
      <header>
        <h1 className="text-2xl font-bold">Undercover</h1>
        <p className="text-sm text-zinc-400">
          Paires de mots proches : à chaque partie, une paire est tirée au hasard, et l'un des deux
          mots (au hasard aussi) va aux imposteurs.
        </p>
      </header>

      {error && (
        <p role="alert" className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-200">
          {error}
        </p>
      )}

      <form onSubmit={add} className="flex flex-wrap gap-2">
        <input
          value={wordA}
          onChange={(e) => setWordA(e.target.value)}
          maxLength={UNDERCOVER_LIMITS.word}
          placeholder="Mot 1 (ex. Chat)"
          aria-label="Premier mot"
          className={`${input} min-w-0 flex-1`}
        />
        <input
          value={wordB}
          onChange={(e) => setWordB(e.target.value)}
          maxLength={UNDERCOVER_LIMITS.word}
          placeholder="Mot 2 (ex. Chien)"
          aria-label="Second mot"
          className={`${input} min-w-0 flex-1`}
        />
        <button
          type="submit"
          disabled={!wordA.trim() || !wordB.trim()}
          className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
        >
          Ajouter
        </button>
      </form>

      <details className="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium">Ajouter plusieurs paires</summary>
        <form onSubmit={importBulk} className="mt-3 flex flex-col gap-2">
          <textarea
            value={bulk}
            onChange={(e) => setBulk(e.target.value)}
            rows={6}
            placeholder={"Une paire par ligne :\nChat / Chien\nCafé ; Thé"}
            aria-label="Paires à ajouter, une par ligne"
            className={`${input} font-mono`}
          />
          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={!bulk.trim()}
              className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
            >
              Ajouter ces paires
            </button>
            {imported && (
              <span className="text-sm text-zinc-300">{imported.imported} paire(s) ajoutée(s)</span>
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
          {pairs === null ? "Chargement…" : `${pairs.length} paire(s)`}
        </span>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher…"
          aria-label="Rechercher une paire"
          className={`${input} w-56 py-1`}
        />
      </div>

      <ul className="grid gap-2 sm:grid-cols-2">
        {filtered.map((p) => (
          <li
            key={p.id}
            className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2"
          >
            {editing?.id === p.id ? (
              <form onSubmit={saveEdit} className="flex min-w-0 flex-1 gap-2">
                <input
                  autoFocus
                  value={editing.wordA}
                  onChange={(e) => setEditing({ ...editing, wordA: e.target.value })}
                  onKeyDown={(e) => e.key === "Escape" && setEditing(null)}
                  maxLength={UNDERCOVER_LIMITS.word}
                  aria-label="Premier mot"
                  className={`${input} min-w-0 flex-1 py-1`}
                />
                <input
                  value={editing.wordB}
                  onChange={(e) => setEditing({ ...editing, wordB: e.target.value })}
                  onKeyDown={(e) => e.key === "Escape" && setEditing(null)}
                  maxLength={UNDERCOVER_LIMITS.word}
                  aria-label="Second mot"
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
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">{p.wordA}</span>
                  <span className="text-zinc-500"> / </span>
                  <span className="font-medium">{p.wordB}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setEditing(p)}
                  className="rounded-lg px-2 py-1 text-sm text-zinc-300 hover:bg-zinc-800"
                >
                  Modifier
                </button>
                {confirmDelete === p.id ? (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDelete(null);
                      void run(() => adminApi.removeUndercoverPair(p.id));
                    }}
                    onBlur={() => setConfirmDelete(null)}
                    className="rounded-lg bg-red-800 px-2 py-1 text-sm font-medium text-white"
                  >
                    Confirmer
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(p.id)}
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
