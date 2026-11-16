import { useState, type FormEvent } from "react";
import { QUESTION_LIMITS, type AdminQuestion, type QuestionInput } from "@nakamagames/shared";
import { adminApi } from "../../api";
import { AnswersInput } from "./AnswersInput";
import { ImageField } from "./ImageField";

/** Formulaire de création / modification d'une question. */
export function QuestionEditor({
  question,
  themes,
  defaultTheme,
  onSaved,
  onCancel,
}: {
  /** null = nouvelle question. */
  question: AdminQuestion | null;
  themes: string[];
  defaultTheme: string;
  onSaved: (saved: AdminQuestion, createAnother: boolean) => void;
  onCancel: () => void;
}) {
  const [theme, setTheme] = useState(question?.theme ?? defaultTheme);
  const [prompt, setPrompt] = useState(question?.prompt ?? "");
  const [answers, setAnswers] = useState<string[]>(question?.answers ?? []);
  const [image, setImage] = useState<{ image: string; url: string } | null>(
    question?.image && question.imageUrl ? { image: question.image, url: question.imageUrl } : null,
  );
  const [credit, setCredit] = useState(question?.credit ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valid = theme.trim().length > 0 && prompt.trim().length >= 3 && answers.length > 0;

  async function save(createAnother: boolean) {
    if (!valid || saving) return;
    const input: QuestionInput = {
      theme: theme.trim(),
      prompt: prompt.trim(),
      answers,
      image: image?.image ?? null,
      credit: image && credit.trim() ? credit.trim() : null,
    };
    setSaving(true);
    setError(null);
    try {
      const saved = question
        ? await adminApi.update(question.id, input)
        : await adminApi.create(input);
      onSaved(saved, createAnother);
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void save(false);
  }

  const field = "flex flex-col gap-1.5";
  const label = "text-sm font-medium text-zinc-200";
  const input =
    "rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 focus:border-violet-500 focus:outline-none";

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-5 rounded-2xl border border-violet-800/60 bg-zinc-900 p-5"
    >
      <h2 className="text-lg font-semibold">
        {question ? "Modifier la question" : "Nouvelle question"}
      </h2>

      <div className={field}>
        <label htmlFor="q-theme" className={label}>
          Thème
        </label>
        <input
          id="q-theme"
          list="q-themes"
          value={theme}
          onChange={(e) => setTheme(e.target.value)}
          maxLength={QUESTION_LIMITS.theme}
          placeholder="ex. Manga, Géographie…"
          className={input}
        />
        <datalist id="q-themes">
          {themes.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
      </div>

      <div className={field}>
        <label htmlFor="q-prompt" className={label}>
          Question
        </label>
        <textarea
          id="q-prompt"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          maxLength={QUESTION_LIMITS.prompt}
          rows={2}
          placeholder="ex. De quel anime est tiré ce personnage ?"
          className={`${input} resize-y`}
        />
      </div>

      <div className={field}>
        <span className={label}>
          Image <span className="font-normal text-zinc-500">(facultative)</span>
        </span>
        <ImageField image={image?.image ?? null} url={image?.url ?? null} onChange={setImage} />
        {image && (
          <input
            value={credit}
            onChange={(e) => setCredit(e.target.value)}
            maxLength={QUESTION_LIMITS.credit}
            placeholder="Crédit / source / licence (obligatoire pour une image CC BY ou CC BY-SA)"
            aria-label="Crédit de l'image"
            className={`${input} text-sm`}
          />
        )}
      </div>

      <div className={field}>
        <span className={label}>Réponses acceptées</span>
        <AnswersInput answers={answers} onChange={setAnswers} />
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={!valid || saving}
          className="rounded-lg bg-violet-600 px-4 py-2 font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
        >
          {saving ? "Enregistrement…" : "Enregistrer"}
        </button>
        {!question && (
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
