import { useEffect, useState } from "react";
import type { QuizSettings, QuizTheme } from "@nakamagames/shared";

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
  const [themes, setThemes] = useState<QuizTheme[] | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/games/quiz/themes")
      .then((r) => (r.ok ? r.json() : { themes: [] }))
      .then((d: { themes: QuizTheme[] }) => active && setThemes(d.themes))
      .catch(() => active && setThemes([]));
    return () => {
      active = false;
    };
  }, []);

  const allThemes = settings.themes.length === 0;
  const available = themes
    ?.filter((t) => allThemes || settings.themes.includes(t.id))
    .reduce((sum, t) => sum + t.count, 0);

  function toggleTheme(id: string) {
    if (!themes) return;
    const current = allThemes ? themes.map((t) => t.id) : settings.themes;
    const next = current.includes(id) ? current.filter((t) => t !== id) : [...current, id];
    // Tout coché (ou rien) = tous les thèmes.
    onChange({ themes: next.length === themes.length || next.length === 0 ? [] : next });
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
        <span className="text-sm">
          Thèmes{" "}
          <span className="text-xs text-zinc-400">
            {allThemes ? "(tous)" : ""}
            {available !== undefined && ` · ${available} question(s) disponible(s)`}
          </span>
        </span>
        {themes === null ? (
          <p className="text-xs text-zinc-500">Chargement…</p>
        ) : themes.length === 0 ? (
          <p className="text-xs text-red-400">Aucune question n'est encore disponible.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {themes.map((t) => {
              const active = allThemes || settings.themes.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={!editable}
                  aria-pressed={active}
                  onClick={() => toggleTheme(t.id)}
                  className={`rounded-full border px-3 py-1 text-xs transition disabled:cursor-default ${
                    active
                      ? "border-violet-500 bg-violet-600/30 text-violet-100"
                      : "border-zinc-700 text-zinc-400 hover:border-zinc-500"
                  }`}
                >
                  {t.name} <span className="opacity-60">{t.count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
