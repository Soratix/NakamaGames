import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  QUESTION_LIMITS,
  normalizeAnswer,
  type AdminCard,
  type AdminCategory,
  type CardInput,
} from "@nakamagames/shared";
import { adminApi } from "../../api";
import { AdminOnly } from "./AdminTabs";
import { AnswersInput } from "./AnswersInput";
import { ImageField } from "./ImageField";

export function CardsPage() {
  return (
    <AdminOnly>
      <CardsAdmin />
    </AdminOnly>
  );
}

type Editing = { kind: "new"; key: number } | { kind: "edit"; card: AdminCard } | null;

/** Texte de révélation d'une fiche : première réponse de chaque question type. */
function summary(card: AdminCard, category: AdminCategory | undefined): string {
  return (category?.prompts ?? [])
    .map((p) => card.answers[p.id]?.[0])
    .filter(Boolean)
    .join(" — ");
}

function CardsAdmin() {
  const [cards, setCards] = useState<AdminCard[] | null>(null);
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [themes, setThemes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [themeFilter, setThemeFilter] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  /** Dernière catégorie / thème utilisés : repris pour la fiche suivante (saisie en série). */
  const [last, setLast] = useState<{ categoryId: string; theme: string } | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  const apply = (data: Awaited<ReturnType<typeof adminApi.cards>>) => {
    setCards(data.cards);
    setCategories(data.categories);
    setThemes(data.themes);
  };

  async function reload() {
    try {
      apply(await adminApi.cards());
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    let active = true;
    adminApi
      .cards()
      .then((d) => active && apply(d))
      .catch((err: Error) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (editing) editorRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [editing]);

  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const filtered = useMemo(() => {
    const q = normalizeAnswer(search);
    return (cards ?? []).filter(
      (c) =>
        (!categoryFilter || c.categoryId === categoryFilter) &&
        (!themeFilter || c.theme === themeFilter) &&
        (!q ||
          Object.values(c.answers).some((list) =>
            list.some((a) => normalizeAnswer(a).includes(q)),
          )),
    );
  }, [cards, search, categoryFilter, themeFilter]);

  const questionCount = (cards ?? []).reduce((n, c) => n + Object.keys(c.answers).length, 0);

  async function remove(id: string) {
    setConfirmDelete(null);
    try {
      await adminApi.removeCard(id);
      if (editing?.kind === "edit" && editing.card.id === id) setEditing(null);
      await reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Fiches</h1>
          <p className="text-sm text-zinc-400">
            Une image + ses réponses : chaque fiche génère une question par question type de sa
            catégorie. {cards && `${cards.length} fiche(s) → ${questionCount} question(s).`}
          </p>
        </div>
        <button
          type="button"
          disabled={categories.length === 0}
          onClick={() => setEditing({ kind: "new", key: Date.now() })}
          className="rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white hover:bg-violet-500 disabled:opacity-50"
        >
          + Nouvelle fiche
        </button>
      </header>

      {error && (
        <p role="alert" className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-200">
          {error}
        </p>
      )}

      <div ref={editorRef} className="scroll-mt-20">
        {editing && (
          <CardEditor
            key={editing.kind === "new" ? `new-${editing.key}` : editing.card.id}
            card={editing.kind === "edit" ? editing.card : null}
            categories={categories}
            themes={themes}
            defaults={
              last ?? { categoryId: categoryFilter || categories[0]?.id || "", theme: themeFilter }
            }
            onCancel={() => setEditing(null)}
            onSaved={(saved, another) => {
              setLast({ categoryId: saved.categoryId, theme: saved.theme });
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
          placeholder="Rechercher (nom, œuvre, pays…)"
          aria-label="Rechercher une fiche"
          className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
        />
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filtrer par catégorie"
          className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
        >
          <option value="">Toutes les catégories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.cardCount})
            </option>
          ))}
        </select>
        <select
          value={themeFilter}
          onChange={(e) => setThemeFilter(e.target.value)}
          aria-label="Filtrer par thème"
          className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
        >
          <option value="">Tous les thèmes</option>
          {themes.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      {cards && filtered.length === 0 && (
        <p className="py-8 text-center text-zinc-500">
          {cards.length === 0 ? "Aucune fiche pour l'instant." : "Aucune fiche ne correspond."}
        </p>
      )}

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((card) => {
          const category = byId.get(card.categoryId);
          return (
            <li
              key={card.id}
              className="flex flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900"
            >
              <img
                src={card.imageUrl}
                alt=""
                loading="lazy"
                className="h-40 w-full bg-zinc-950 object-contain"
              />
              <div className="flex flex-1 flex-col gap-1.5 p-3">
                <p className="font-medium">{summary(card, category)}</p>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  <span className="rounded bg-sky-900/50 px-1.5 py-0.5 text-sky-200">
                    {category?.name ?? "?"}
                  </span>
                  <span className="rounded bg-violet-900/50 px-1.5 py-0.5 text-violet-200">
                    {card.theme}
                  </span>
                  <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-400">
                    {Object.keys(card.answers).length} question(s)
                  </span>
                </div>
                <div className="mt-auto flex justify-end gap-1 pt-1">
                  <button
                    type="button"
                    onClick={() => setEditing({ kind: "edit", card })}
                    className="rounded-lg px-2 py-1 text-sm text-zinc-300 hover:bg-zinc-800"
                  >
                    Modifier
                  </button>
                  {confirmDelete === card.id ? (
                    <button
                      type="button"
                      onClick={() => void remove(card.id)}
                      onBlur={() => setConfirmDelete(null)}
                      className="rounded-lg bg-red-800 px-2 py-1 text-sm font-medium text-white"
                    >
                      Confirmer
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(card.id)}
                      className="rounded-lg px-2 py-1 text-sm text-red-300 hover:bg-red-950"
                    >
                      Supprimer
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function CardEditor({
  card,
  categories,
  themes,
  defaults,
  onSaved,
  onCancel,
}: {
  card: AdminCard | null;
  categories: AdminCategory[];
  themes: string[];
  defaults: { categoryId: string; theme: string };
  onSaved: (saved: AdminCard, createAnother: boolean) => void;
  onCancel: () => void;
}) {
  const [categoryId, setCategoryId] = useState(card?.categoryId ?? defaults.categoryId);
  const [theme, setTheme] = useState(card?.theme ?? defaults.theme);
  const [image, setImage] = useState<{ image: string; url: string } | null>(
    card ? { image: card.image, url: card.imageUrl } : null,
  );
  const [credit, setCredit] = useState(card?.credit ?? "");
  const [answers, setAnswers] = useState<Record<string, string[]>>(card?.answers ?? {});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const category = categories.find((c) => c.id === categoryId);
  const filled = (category?.prompts ?? []).filter((p) => (answers[p.id]?.length ?? 0) > 0);
  const valid = !!category && theme.trim().length > 0 && !!image && filled.length > 0;

  async function save(createAnother: boolean) {
    if (!valid || saving || !image) return;
    const input: CardInput = {
      categoryId,
      theme: theme.trim(),
      image: image.image,
      credit: credit.trim() || null,
      answers,
    };
    setSaving(true);
    setError(null);
    try {
      onSaved(await adminApi.saveCard(card?.id ?? null, input), createAnother);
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
      <h2 className="text-lg font-semibold">{card ? "Modifier la fiche" : "Nouvelle fiche"}</h2>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Catégorie</span>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Catégorie">
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={c.id === categoryId}
              onClick={() => setCategoryId(c.id)}
              className={`rounded-full border px-3 py-1 text-sm transition ${
                c.id === categoryId
                  ? "border-sky-500 bg-sky-600/30 text-sky-100"
                  : "border-zinc-700 text-zinc-400 hover:border-zinc-500"
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="card-theme" className="text-sm font-medium">
          Thème
        </label>
        <input
          id="card-theme"
          list="card-themes"
          value={theme}
          onChange={(e) => setTheme(e.target.value)}
          maxLength={QUESTION_LIMITS.theme}
          placeholder="ex. Manga, Film, Série, Jeu vidéo…"
          className={input}
        />
        <datalist id="card-themes">
          {themes.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Image</span>
        <ImageField image={image?.image ?? null} url={image?.url ?? null} onChange={setImage} />
        {image && (
          <input
            value={credit}
            onChange={(e) => setCredit(e.target.value)}
            maxLength={QUESTION_LIMITS.credit}
            placeholder="Crédit / source / licence (facultatif)"
            aria-label="Crédit de l'image"
            className={`${input} text-sm`}
          />
        )}
      </div>

      {category && (
        <div className="flex flex-col gap-4">
          <p className="text-xs text-zinc-500">
            Une question est générée pour chaque question type renseignée. ★ = réponse affichée à la
            révélation ; accents, majuscules, articles et petites fautes sont déjà tolérés.
          </p>
          {category.prompts.map((p) => (
            <div key={p.id} className="flex flex-col gap-1.5">
              <label htmlFor={`card-${p.id}`} className="text-sm font-medium">
                {p.text}
              </label>
              <AnswersInput
                compact
                inputId={`card-${p.id}`}
                answers={answers[p.id] ?? []}
                onChange={(list) => setAnswers((a) => ({ ...a, [p.id]: list }))}
              />
            </div>
          ))}
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      {!image && <p className="text-xs text-zinc-500">L'image est obligatoire pour une fiche.</p>}

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={!valid || saving}
          className="rounded-lg bg-violet-600 px-4 py-2 font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
        >
          {saving ? "Enregistrement…" : "Enregistrer"}
        </button>
        {!card && (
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
