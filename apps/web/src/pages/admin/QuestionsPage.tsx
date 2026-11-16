import { useEffect, useMemo, useRef, useState } from "react";
import {
  normalizeAnswer,
  type AdminQuestion,
  type AdminTag,
  type ImportResult,
} from "@nakamagames/shared";
import { adminApi } from "../../api";
import { AdminOnly } from "./AdminTabs";
import { QuestionEditor } from "./QuestionEditor";
import { TagBadges } from "./TagPicker";

type Editing = { kind: "new"; key: number } | { kind: "edit"; question: AdminQuestion } | null;

export function QuestionsPage() {
  return (
    <AdminOnly>
      <QuestionsAdmin />
    </AdminOnly>
  );
}

function QuestionsAdmin() {
  const [questions, setQuestions] = useState<AdminQuestion[] | null>(null);
  const [tags, setTags] = useState<AdminTag[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [editing, setEditing] = useState<Editing>(null);
  /** Tags de la dernière question enregistrée : repris pour la suivante (saisie en série). */
  const [lastTags, setLastTags] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [importing, setImporting] = useState(false);
  const editorRef = useRef<HTMLDivElement>(null);
  const importRef = useRef<HTMLInputElement>(null);

  async function reload() {
    try {
      const data = await adminApi.list();
      setQuestions(data.questions);
      setTags(data.tags);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    let active = true;
    adminApi
      .list()
      .then((data) => {
        if (!active) return;
        setQuestions(data.questions);
        setTags(data.tags);
      })
      .catch((err: Error) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, []);

  // Le formulaire s'affiche en haut : on le ramène à l'écran à l'ouverture.
  useEffect(() => {
    if (editing) editorRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [editing]);

  const filtered = useMemo(() => {
    const q = normalizeAnswer(search);
    return (questions ?? []).filter(
      (item) =>
        (!tagFilter || item.tagIds.includes(tagFilter)) &&
        (!q ||
          normalizeAnswer(item.prompt).includes(q) ||
          item.answers.some((a) => normalizeAnswer(a).includes(q))),
    );
  }, [questions, search, tagFilter]);

  const tagNames = useMemo(() => new Map(tags.map((t) => [t.id, t.name])), [tags]);

  async function remove(id: string) {
    setConfirmDelete(null);
    try {
      await adminApi.remove(id);
      if (editing?.kind === "edit" && editing.question.id === id) setEditing(null);
      await reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function importFile(file: File | undefined) {
    if (!file) return;
    setImporting(true);
    setImportResult(null);
    try {
      setImportResult(await adminApi.importFile(file));
      await reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setImporting(false);
    }
  }

  const btn = "rounded-lg px-3 py-2 text-sm font-medium transition";

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Questions du quiz</h1>
          <p className="text-sm text-zinc-400">
            {questions ? `${questions.length} question(s)` : "Chargement…"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setEditing({ kind: "new", key: Date.now() })}
            className={`${btn} bg-violet-600 text-white hover:bg-violet-500`}
          >
            + Nouvelle question
          </button>
          <button
            type="button"
            disabled={importing}
            onClick={() => importRef.current?.click()}
            className={`${btn} bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50`}
          >
            {importing ? "Import…" : "Importer CSV / JSON"}
          </button>
          <a href={adminApi.exportUrl} className={`${btn} bg-zinc-800 hover:bg-zinc-700`}>
            Exporter CSV
          </a>
          <input
            ref={importRef}
            type="file"
            accept=".csv,.json,text/csv,application/json"
            hidden
            onChange={(e) => {
              void importFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      </header>

      {error && (
        <p role="alert" className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-200">
          {error}
        </p>
      )}

      {importResult && (
        <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-sm">
          <p className="font-medium text-emerald-300">
            {importResult.imported} question(s) importée(s).
          </p>
          {importResult.errors.length > 0 && (
            <details className="mt-1 text-zinc-400">
              <summary className="cursor-pointer text-amber-300">
                {importResult.errors.length} ligne(s) ignorée(s)
              </summary>
              <ul className="mt-1 list-disc pl-5 text-xs">
                {importResult.errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      <div ref={editorRef} className="scroll-mt-20">
        {editing && (
          <QuestionEditor
            key={editing.kind === "new" ? `new-${editing.key}` : editing.question.id}
            question={editing.kind === "edit" ? editing.question : null}
            tags={tags}
            defaultTags={lastTags.length ? lastTags : tagFilter ? [tagFilter] : []}
            onTagCreated={(tag) => setTags((list) => [...list, tag])}
            onCancel={() => setEditing(null)}
            onSaved={(saved, createAnother) => {
              setLastTags(saved.tagIds);
              setEditing(createAnother ? { kind: "new", key: Date.now() } : null);
              void reload();
            }}
          />
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher une question ou une réponse…"
          aria-label="Rechercher"
          className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
        />
        <select
          value={tagFilter}
          onChange={(e) => setTagFilter(e.target.value)}
          aria-label="Filtrer par tag"
          className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
        >
          <option value="">Tous les tags</option>
          {tags.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} ({t.questionCount})
            </option>
          ))}
        </select>
      </div>

      {questions && filtered.length === 0 && (
        <p className="py-8 text-center text-zinc-500">Aucune question ne correspond.</p>
      )}

      <ul className="flex flex-col gap-2">
        {filtered.map((q) => (
          <li
            key={q.id}
            className="flex gap-3 rounded-xl border border-zinc-800 bg-zinc-900 p-3 sm:items-center"
          >
            {q.imageUrl ? (
              <img
                src={q.imageUrl}
                alt=""
                loading="lazy"
                className="size-16 shrink-0 rounded-lg object-cover"
              />
            ) : (
              <span className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-zinc-800 text-2xl text-zinc-600">
                ?
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="font-medium">{q.prompt}</p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                <TagBadges ids={q.tagIds} tags={tagNames} />
                {q.answers.map((a, i) => (
                  <span
                    key={a}
                    className={`rounded px-1.5 py-0.5 ${
                      i === 0 ? "bg-emerald-900/50 text-emerald-200" : "bg-zinc-800 text-zinc-300"
                    }`}
                  >
                    {a}
                  </span>
                ))}
              </div>
            </div>
            <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
              <button
                type="button"
                onClick={() => setEditing({ kind: "edit", question: q })}
                className="rounded-lg px-2 py-1 text-sm text-zinc-300 hover:bg-zinc-800"
              >
                Modifier
              </button>
              {confirmDelete === q.id ? (
                <button
                  type="button"
                  onClick={() => void remove(q.id)}
                  onBlur={() => setConfirmDelete(null)}
                  className="rounded-lg bg-red-800 px-2 py-1 text-sm font-medium text-white"
                >
                  Confirmer
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(q.id)}
                  className="rounded-lg px-2 py-1 text-sm text-red-300 hover:bg-red-950"
                >
                  Supprimer
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
