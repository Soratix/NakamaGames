import { useEffect, useState } from "react";
import type { QuizSettings, QuizTag } from "@nakamagames/shared";

const QUESTION_COUNTS = [5, 10, 15, 20, 25, 30, 40, 50];
const DURATIONS = [10, 15, 20, 30, 45, 60];

/** Réglages de la partie de quiz (modifiables par l'hôte, visibles par tous). */
export function QuizSettingsPanel({
  settings,
  editable,
  onChange,
}: {
  settings: QuizSettings;
  editable: boolean;
  onChange: (patch: Partial<QuizSettings>) => void;
}) {
  const [tags, setTags] = useState<QuizTag[] | null>(null);
  const [available, setAvailable] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/games/quiz/tags")
      .then((r) => (r.ok ? r.json() : { tags: [] }))
      .then((d: { tags: QuizTag[] }) => active && setTags(d.tags))
      .catch(() => active && setTags([]));
    return () => {
      active = false;
    };
  }, []);

  // Nombre de questions jouables avec le filtre actuel (calculé par le serveur).
  const include = settings.includeTags.join(",");
  const exclude = settings.excludeTags.join(",");
  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ include, exclude });
    fetch(`/api/games/quiz/count?${query}`)
      .then((r) => (r.ok ? r.json() : { count: null }))
      .then((d: { count: number | null }) => active && setAvailable(d.count))
      .catch(() => active && setAvailable(null));
    return () => {
      active = false;
    };
  }, [include, exclude]);

  type TagState = "neutral" | "include" | "exclude";
  const stateOf = (id: string): TagState =>
    settings.includeTags.includes(id)
      ? "include"
      : settings.excludeTags.includes(id)
        ? "exclude"
        : "neutral";

  /** Clic : indifférent → inclus → exclu → indifférent. */
  function cycleTag(id: string) {
    const next = { neutral: "include", include: "exclude", exclude: "neutral" }[stateOf(id)];
    const includeTags = settings.includeTags.filter((t) => t !== id);
    const excludeTags = settings.excludeTags.filter((t) => t !== id);
    if (next === "include") includeTags.push(id);
    if (next === "exclude") excludeTags.push(id);
    onChange({ includeTags, excludeTags });
  }

  const select =
    "rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-sm disabled:opacity-60";

  return (
    <section className="flex w-full flex-col gap-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-left">
      <h2 className="font-semibold">Réglages de la partie</h2>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>Questions</span>
          <select
            className={select}
            disabled={!editable}
            value={settings.questionCount}
            onChange={(e) => onChange({ questionCount: Number(e.target.value) })}
          >
            {QUESTION_COUNTS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>

        <label className="flex items-center justify-between gap-3 text-sm">
          <span>Temps par question</span>
          <select
            className={select}
            disabled={!editable}
            value={settings.timePerQuestion}
            onChange={(e) => onChange({ timePerQuestion: Number(e.target.value) })}
          >
            {DURATIONS.map((n) => (
              <option key={n} value={n}>
                {n} s
              </option>
            ))}
          </select>
        </label>

        <label className="flex items-center justify-between gap-3 text-sm">
          <span>Barème</span>
          <select
            className={select}
            disabled={!editable}
            value={settings.scoring}
            onChange={(e) => onChange({ scoring: e.target.value as QuizSettings["scoring"] })}
          >
            <option value="speed">Rapidité (100 → 50)</option>
            <option value="fixed">Fixe (100)</option>
          </select>
        </label>

        <label className="flex items-center justify-between gap-3 text-sm">
          <span>
            Afficher les propositions
            <span className="block text-xs text-zinc-400">
              Mauvaises réponses visibles par tous
            </span>
          </span>
          <input
            type="checkbox"
            className="size-5 accent-violet-500 disabled:opacity-60"
            disabled={!editable}
            checked={settings.showGuesses}
            onChange={(e) => onChange({ showGuesses: e.target.checked })}
          />
        </label>
      </div>

      <p className="text-xs text-zinc-400">
        {settings.scoring === "speed"
          ? "Le premier à trouver marque 100 points ; ensuite les points baissent jusqu'à 50 à la fin du chrono."
          : "Chaque bonne réponse rapporte 100 points."}
      </p>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-sm">Tags</span>
          <span className={`text-xs ${available === 0 ? "text-red-400" : "text-zinc-400"}`}>
            {available === null ? "" : `${available} question(s) disponible(s)`}
            {available !== null && available < settings.questionCount && available > 0
              ? " — la partie sera plus courte"
              : ""}
          </span>
        </div>
        {tags === null ? (
          <p className="text-xs text-zinc-500">Chargement…</p>
        ) : tags.length === 0 ? (
          <p className="text-xs text-zinc-500">
            Aucun tag utilisé pour l'instant : toutes les questions sortent.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {tags.map((t) => {
                const state = stateOf(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={!editable}
                    onClick={() => cycleTag(t.id)}
                    aria-label={`${t.name} : ${{ neutral: "indifférent", include: "inclus", exclude: "exclu" }[state]}`}
                    className={`rounded-full border px-3 py-1 text-xs transition disabled:cursor-default ${
                      state === "include"
                        ? "border-emerald-500 bg-emerald-600/25 text-emerald-100"
                        : state === "exclude"
                          ? "border-red-600 bg-red-900/30 text-red-200 line-through"
                          : "border-zinc-700 text-zinc-400 hover:border-zinc-500"
                    }`}
                  >
                    {state === "include" ? "✓ " : state === "exclude" ? "✕ " : ""}
                    {t.name} <span className="opacity-60">{t.count}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-zinc-500">
              {editable ? "Clic : indifférent → ✓ inclus → ✕ exclu. " : ""}
              {settings.includeTags.length === 0
                ? "Aucun tag inclus : toutes les questions sortent"
                : "Seules les questions portant au moins un tag ✓ sortent"}
              {settings.excludeTags.length > 0 ? ", sauf celles qui portent un tag ✕." : "."}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
