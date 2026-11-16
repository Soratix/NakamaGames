import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  QUESTION_LIMITS,
  SORT_LIMITS,
  normalizeAnswer,
  type AdminSort,
  type AdminTag,
  type SortInput,
} from "@nakamagames/shared";
import { adminApi } from "../../api";
import { AdminOnly } from "./AdminTabs";
import { ImageField } from "./ImageField";
import { TagBadges, TagPicker } from "./TagPicker";

export function SortsPage() {
  return (
    <AdminOnly>
      <SortsAdmin />
    </AdminOnly>
  );
}

type Editing = { kind: "new"; key: number } | { kind: "edit"; sort: AdminSort } | null;

/** Contenu d'un élément (texte ou image) affiché en vignette. */
function ItemBox({ text, imageUrl }: { text: string | null; imageUrl: string | null }) {
  return (
    <span className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs">
      {imageUrl && <img src={imageUrl} alt="" className="size-8 rounded object-cover" />}
      {text}
    </span>
  );
}

function SortsAdmin() {
  const [sorts, setSorts] = useState<AdminSort[] | null>(null);
  const [tags, setTags] = useState<AdminTag[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [search, setSearch] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [lastTags, setLastTags] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  async function reload() {
    try {
      const d = await adminApi.sorts();
      setSorts(d.sorts);
      setTags(d.tags);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    let active = true;
    adminApi
      .sorts()
      .then((d) => {
        if (!active) return;
        setSorts(d.sorts);
        setTags(d.tags);
      })
      .catch((err: Error) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (editing) editorRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [editing]);

  const tagNames = useMemo(() => new Map(tags.map((t) => [t.id, t.name])), [tags]);
  const filtered = useMemo(() => {
    const q = normalizeAnswer(search);
    return (sorts ?? []).filter(
      (s) =>
        (!tagFilter || s.tagIds.includes(tagFilter)) &&
        (!q ||
          normalizeAnswer(s.prompt).includes(q) ||
          s.items.some((i) => normalizeAnswer(i.text ?? "").includes(q))),
    );
  }, [sorts, search, tagFilter]);

  async function remove(id: string) {
    setConfirmDelete(null);
    try {
      await adminApi.removeSort(id);
      if (editing?.kind === "edit" && editing.sort.id === id) setEditing(null);
      await reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Questions de tri</h1>
          <p className="text-sm text-zinc-400">
            Des éléments à remettre dans l'ordre. En partie, ils sont mélangés ; l'ordre de chaque
            joueur à la fin du chrono est noté (points selon les éléments bien placés).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing({ kind: "new", key: Date.now() })}
          className="rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white hover:bg-violet-500"
        >
          + Nouvelle question de tri
        </button>
      </header>

      {error && (
        <p role="alert" className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-200">
          {error}
        </p>
      )}

      <div ref={editorRef} className="scroll-mt-20">
        {editing && (
          <SortEditor
            key={editing.kind === "new" ? `new-${editing.key}` : editing.sort.id}
            sort={editing.kind === "edit" ? editing.sort : null}
            tags={tags}
            defaultTags={lastTags.length ? lastTags : tagFilter ? [tagFilter] : []}
            onTagCreated={(tag) => setTags((list) => [...list, tag])}
            onCancel={() => setEditing(null)}
            onSaved={(saved, another) => {
              setLastTags(saved.tagIds);
              setEditing(another ? { kind: "new", key: Date.now() } : null);
              void reload();
            }}
          />
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher une consigne ou un élément…"
          aria-label="Rechercher une question de tri"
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
              {t.name}
            </option>
          ))}
        </select>
      </div>

      {sorts && filtered.length === 0 && (
        <p className="py-8 text-center text-zinc-500">
          {sorts.length === 0 ? "Aucune question de tri pour l'instant." : "Aucune ne correspond."}
        </p>
      )}

      <ul className="flex flex-col gap-2">
        {filtered.map((s) => (
          <li
            key={s.id}
            className="flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-900 p-3"
          >
            <div className="flex flex-wrap items-start gap-2">
              <p className="min-w-0 flex-1 font-medium">{s.prompt}</p>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setEditing({ kind: "edit", sort: s })}
                  className="rounded-lg px-2 py-1 text-sm text-zinc-300 hover:bg-zinc-800"
                >
                  Modifier
                </button>
                {confirmDelete === s.id ? (
                  <button
                    type="button"
                    onClick={() => void remove(s.id)}
                    onBlur={() => setConfirmDelete(null)}
                    className="rounded-lg bg-red-800 px-2 py-1 text-sm font-medium text-white"
                  >
                    Confirmer
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(s.id)}
                    className="rounded-lg px-2 py-1 text-sm text-red-300 hover:bg-red-950"
                  >
                    Supprimer
                  </button>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <TagBadges ids={s.tagIds} tags={tagNames} />
              {s.items.map((i, n) => (
                <span key={i.id} className="flex items-center gap-1">
                  {n > 0 && <span className="text-zinc-600">→</span>}
                  <ItemBox text={i.text} imageUrl={i.imageUrl} />
                </span>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

interface DraftItem {
  key: string;
  id?: string;
  text: string;
  image: { image: string; url: string } | null;
  detail: string;
}

let draftSeq = 0;
const emptyItem = (): DraftItem => ({ key: `n${++draftSeq}`, text: "", image: null, detail: "" });

function SortEditor({
  sort,
  tags,
  defaultTags,
  onTagCreated,
  onSaved,
  onCancel,
}: {
  sort: AdminSort | null;
  tags: AdminTag[];
  defaultTags: string[];
  onTagCreated: (tag: AdminTag) => void;
  onSaved: (saved: AdminSort, createAnother: boolean) => void;
  onCancel: () => void;
}) {
  const [tagIds, setTagIds] = useState<string[]>(sort?.tagIds ?? defaultTags);
  const [prompt, setPrompt] = useState(sort?.prompt ?? "");
  const [items, setItems] = useState<DraftItem[]>(
    sort?.items.map((i) => ({
      key: i.id,
      id: i.id,
      text: i.text ?? "",
      image: i.image && i.imageUrl ? { image: i.image, url: i.imageUrl } : null,
      detail: i.detail ?? "",
    })) ?? [emptyItem(), emptyItem(), emptyItem()],
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filledItems = items.filter((i) => i.text.trim() || i.image);
  const valid =
    tagIds.length > 0 &&
    prompt.trim().length >= 3 &&
    filledItems.length >= SORT_LIMITS.minItems &&
    filledItems.length === items.length;

  const update = (key: string, patch: Partial<DraftItem>) =>
    setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  function move(index: number, delta: number) {
    setItems((list) => {
      const next = [...list];
      const [item] = next.splice(index, 1);
      next.splice(index + delta, 0, item!);
      return next;
    });
  }

  async function save(createAnother: boolean) {
    if (!valid || saving) return;
    const input: SortInput = {
      tagIds,
      prompt: prompt.trim(),
      items: items.map((i) => ({
        id: i.id,
        text: i.text.trim() || null,
        image: i.image?.image ?? null,
        detail: i.detail.trim() || null,
      })),
    };
    setSaving(true);
    setError(null);
    try {
      onSaved(await adminApi.saveSort(sort?.id ?? null, input), createAnother);
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void save(false);
  }

  const input =
    "rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 focus:border-violet-500 focus:outline-none";

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-5 rounded-2xl border border-violet-800/60 bg-zinc-900 p-5"
    >
      <h2 className="text-lg font-semibold">
        {sort ? "Modifier la question de tri" : "Nouvelle question de tri"}
      </h2>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Tag</span>
        <TagPicker tags={tags} value={tagIds} onChange={setTagIds} onTagCreated={onTagCreated} />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="sort-prompt" className="text-sm font-medium">
          Consigne
        </label>
        <input
          id="sort-prompt"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          maxLength={QUESTION_LIMITS.prompt}
          placeholder="ex. Classe ces inventions de la plus ancienne à la plus récente"
          className={input}
        />
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">
          Éléments, <strong>dans le bon ordre</strong>{" "}
          <span className="font-normal text-zinc-500">
            ({SORT_LIMITS.minItems} à {SORT_LIMITS.maxItems} ; chacun un texte et/ou une image)
          </span>
        </span>
        <ol className="flex flex-col gap-2">
          {items.map((item, n) => (
            <li
              key={item.key}
              className="flex flex-wrap items-start gap-2 rounded-xl border border-zinc-800 bg-zinc-950/50 p-2"
            >
              <span className="mt-2 w-6 text-center font-mono text-sm text-zinc-500">{n + 1}</span>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <input
                  value={item.text}
                  onChange={(e) => update(item.key, { text: e.target.value })}
                  maxLength={SORT_LIMITS.text}
                  placeholder={
                    item.image ? "Légende (facultative)" : "Texte de l'élément (ex. Radio)"
                  }
                  aria-label={`Texte de l'élément ${n + 1}`}
                  className={`${input} text-sm`}
                />
                {item.image ? (
                  <ImageField
                    image={item.image.image}
                    url={item.image.url}
                    onChange={(v) => update(item.key, { image: v })}
                  />
                ) : (
                  <details className="text-xs text-zinc-400">
                    <summary className="cursor-pointer">
                      Ajouter une image à la place / en plus
                    </summary>
                    <div className="mt-2">
                      <ImageField
                        image={null}
                        url={null}
                        onChange={(v) => update(item.key, { image: v })}
                      />
                    </div>
                  </details>
                )}
                <input
                  value={item.detail}
                  onChange={(e) => update(item.key, { detail: e.target.value })}
                  maxLength={SORT_LIMITS.detail}
                  placeholder="Détail montré à la révélation (facultatif, ex. 1895)"
                  aria-label={`Détail de l'élément ${n + 1}`}
                  className={`${input} text-xs`}
                />
              </div>
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  disabled={n === 0}
                  onClick={() => move(n, -1)}
                  aria-label={`Monter l'élément ${n + 1}`}
                  className="rounded-lg bg-zinc-800 px-2 py-1 text-sm hover:bg-zinc-700 disabled:opacity-30"
                >
                  ▲
                </button>
                <button
                  type="button"
                  disabled={n === items.length - 1}
                  onClick={() => move(n, 1)}
                  aria-label={`Descendre l'élément ${n + 1}`}
                  className="rounded-lg bg-zinc-800 px-2 py-1 text-sm hover:bg-zinc-700 disabled:opacity-30"
                >
                  ▼
                </button>
                <button
                  type="button"
                  disabled={items.length <= SORT_LIMITS.minItems}
                  onClick={() => setItems((list) => list.filter((i) => i.key !== item.key))}
                  aria-label={`Retirer l'élément ${n + 1}`}
                  className="rounded-lg px-2 py-1 text-sm text-red-300 hover:bg-red-950 disabled:opacity-30"
                >
                  ✕
                </button>
              </div>
            </li>
          ))}
        </ol>
        {items.length < SORT_LIMITS.maxItems && (
          <button
            type="button"
            onClick={() => setItems((list) => [...list, emptyItem()])}
            className="self-start rounded-lg px-3 py-1.5 text-sm text-violet-300 hover:bg-zinc-800"
          >
            + Ajouter un élément
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      {filledItems.length !== items.length && (
        <p className="text-xs text-zinc-500">Chaque élément doit avoir un texte ou une image.</p>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={!valid || saving}
          className="rounded-lg bg-violet-600 px-4 py-2 font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
        >
          {saving ? "Enregistrement…" : "Enregistrer"}
        </button>
        {!sort && (
          <button
            type="button"
            disabled={!valid || saving}
            onClick={() => void save(true)}
            className="rounded-lg bg-zinc-800 px-4 py-2 font-medium hover:bg-zinc-700 disabled:opacity-50"
          >
            Enregistrer et en ajouter une autre
          </button>
        )}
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
