import { useEffect, useState, type FormEvent } from "react";
import {
  CARD_LIMITS,
  QUESTION_LIMITS,
  type AdminCategory,
  type CategoryKind,
} from "@nakamagames/shared";
import { adminApi } from "../../api";
import { AdminOnly } from "./AdminTabs";

export function CategoriesPage() {
  return (
    <AdminOnly>
      <CategoriesAdmin />
    </AdminOnly>
  );
}

type Editing = { kind: "new"; key: number } | { kind: "edit"; category: AdminCategory } | null;

function CategoriesAdmin() {
  const [categories, setCategories] = useState<AdminCategory[] | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  async function reload() {
    try {
      setCategories((await adminApi.categories()).categories);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    let active = true;
    adminApi
      .categories()
      .then((d) => active && setCategories(d.categories))
      .catch((err: Error) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, []);

  async function remove(id: string) {
    setConfirmDelete(null);
    try {
      await adminApi.removeCategory(id);
      await reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Catégories de fiches</h1>
          <p className="text-sm text-zinc-400">
            Chaque catégorie définit les questions posées sur ses fiches.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing({ kind: "new", key: Date.now() })}
          className="rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white hover:bg-violet-500"
        >
          + Nouvelle catégorie
        </button>
      </header>

      {error && (
        <p role="alert" className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-200">
          {error}
        </p>
      )}

      {editing && (
        <CategoryEditor
          key={editing.kind === "new" ? `new-${editing.key}` : editing.category.id}
          category={editing.kind === "edit" ? editing.category : null}
          onCancel={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void reload();
          }}
        />
      )}

      <ul className="flex flex-col gap-2">
        {(categories ?? []).map((c) => (
          <li
            key={c.id}
            className="flex flex-wrap items-start gap-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4"
          >
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                {c.name}{" "}
                <span className="text-sm font-normal text-zinc-500">
                  · {c.kind === "text" ? "texte" : "image"} · {c.cardCount} fiche(s)
                </span>
              </p>
              <ul className="mt-1 list-disc pl-5 text-sm text-zinc-300">
                {c.prompts.map((p) => (
                  <li key={p.id}>{p.text}</li>
                ))}
              </ul>
            </div>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => setEditing({ kind: "edit", category: c })}
                className="rounded-lg px-2 py-1 text-sm text-zinc-300 hover:bg-zinc-800"
              >
                Modifier
              </button>
              {c.cardCount > 0 ? (
                <span
                  className="cursor-help rounded-lg px-2 py-1 text-sm text-zinc-600"
                  title="Supprime d'abord les fiches de cette catégorie"
                >
                  Supprimer
                </span>
              ) : confirmDelete === c.id ? (
                <button
                  type="button"
                  onClick={() => void remove(c.id)}
                  onBlur={() => setConfirmDelete(null)}
                  className="rounded-lg bg-red-800 px-2 py-1 text-sm font-medium text-white"
                >
                  Confirmer
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(c.id)}
                  className="rounded-lg px-2 py-1 text-sm text-red-300 hover:bg-red-950"
                >
                  Supprimer
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function CategoryEditor({
  category,
  onSaved,
  onCancel,
}: {
  category: AdminCategory | null;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(category?.name ?? "");
  const [kind, setKind] = useState<CategoryKind>(category?.kind ?? "image");
  // Le support ne change plus une fois que la catégorie contient des fiches.
  const kindLocked = !!category && category.cardCount > 0;
  const [prompts, setPrompts] = useState<Array<{ id?: string; text: string }>>(
    category?.prompts ?? [{ text: "" }],
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cleaned = prompts.filter((p) => p.text.trim().length > 0);
  const valid = name.trim().length > 0 && cleaned.length > 0;
  const removedWithCards =
    category && category.cardCount > 0
      ? category.prompts.filter((p) => !prompts.some((q) => q.id === p.id))
      : [];

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || saving) return;
    setSaving(true);
    setError(null);
    try {
      await adminApi.saveCategory(category?.id ?? null, {
        name: name.trim(),
        kind,
        prompts: cleaned.map((p) => ({ id: p.id, text: p.text.trim() })),
      });
      onSaved();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  const input =
    "rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 focus:border-violet-500 focus:outline-none";

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-4 rounded-2xl border border-violet-800/60 bg-zinc-900 p-5"
    >
      <h2 className="text-lg font-semibold">
        {category ? "Modifier la catégorie" : "Nouvelle catégorie"}
      </h2>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="cat-name" className="text-sm font-medium">
          Nom
        </label>
        <input
          id="cat-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={CARD_LIMITS.categoryName}
          placeholder="ex. Personnage, Monument, Pokémon…"
          className={input}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Les fiches montrent…</span>
        <div className="flex gap-2" role="radiogroup" aria-label="Support des fiches">
          {(
            [
              ["image", "une image"],
              ["text", "un texte (citation, paroles…)"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={kind === value}
              disabled={kindLocked}
              onClick={() => setKind(value)}
              className={`rounded-full border px-3 py-1 text-sm transition disabled:opacity-50 ${
                kind === value
                  ? "border-sky-500 bg-sky-600/30 text-sky-100"
                  : "border-zinc-700 text-zinc-400 hover:border-zinc-500"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {kindLocked && (
          <p className="text-xs text-zinc-500">
            Non modifiable : la catégorie contient des fiches.
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Questions posées sur chaque fiche</span>
        {prompts.map((p, i) => (
          <div key={p.id ?? `new-${i}`} className="flex gap-2">
            <input
              value={p.text}
              onChange={(e) =>
                setPrompts((list) =>
                  list.map((q, j) => (j === i ? { ...q, text: e.target.value } : q)),
                )
              }
              maxLength={QUESTION_LIMITS.prompt}
              placeholder="ex. Comment s'appelle ce personnage ?"
              aria-label={`Question type ${i + 1}`}
              className={`${input} min-w-0 flex-1`}
            />
            <button
              type="button"
              disabled={prompts.length <= 1}
              onClick={() => setPrompts((list) => list.filter((_, j) => j !== i))}
              aria-label={`Retirer la question type ${i + 1}`}
              className="rounded-lg px-3 text-zinc-400 hover:bg-zinc-800 hover:text-white disabled:opacity-30"
            >
              ✕
            </button>
          </div>
        ))}
        {prompts.length < CARD_LIMITS.prompts && (
          <button
            type="button"
            onClick={() => setPrompts((list) => [...list, { text: "" }])}
            className="self-start rounded-lg px-3 py-1.5 text-sm text-violet-300 hover:bg-zinc-800"
          >
            + Ajouter une question type
          </button>
        )}
        <p className="text-xs text-zinc-500">
          Reformuler une question garde les réponses déjà saisies dans les fiches.
        </p>
        {removedWithCards.length > 0 && (
          <p className="text-xs text-amber-300">
            Les réponses des fiches à « {removedWithCards.map((p) => p.text).join(" », « ")} » ne
            seront plus utilisées.
          </p>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!valid || saving}
          className="rounded-lg bg-violet-600 px-4 py-2 font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
        >
          {saving ? "Enregistrement…" : "Enregistrer"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg px-4 py-2 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
        >
          Annuler
        </button>
      </div>
    </form>
  );
}
