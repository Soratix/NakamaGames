import { useId, useState, type KeyboardEvent } from "react";
import { QUESTION_LIMITS, isCorrectAnswer, normalizeAnswer } from "@nakamagames/shared";

/**
 * Liste de réponses acceptées sous forme d'étiquettes. Entrée = ajouter.
 * La première est celle affichée à la révélation (★) ; on peut la changer.
 */
export function AnswersInput({
  answers,
  onChange,
  compact = false,
  inputId,
}: {
  answers: string[];
  onChange: (answers: string[]) => void;
  /** Masque le texte d'aide (formulaires à plusieurs listes de réponses). */
  compact?: boolean;
  inputId?: string;
}) {
  const [draft, setDraft] = useState("");
  const [warning, setWarning] = useState<string | null>(null);
  const [test, setTest] = useState("");
  const testId = useId();

  function add() {
    const value = draft.replace(/\s+/g, " ").trim();
    if (!value) return;
    if (!normalizeAnswer(value)) {
      setWarning("Cette réponse ne contient ni lettre ni chiffre.");
      return;
    }
    const twin = answers.find((a) => normalizeAnswer(a) === normalizeAnswer(value));
    if (twin) {
      setWarning(`Déjà couverte par « ${twin} » (accents, majuscules et articles sont ignorés).`);
      return;
    }
    if (answers.length >= QUESTION_LIMITS.answers) {
      setWarning(`${QUESTION_LIMITS.answers} réponses maximum.`);
      return;
    }
    onChange([...answers, value]);
    setDraft("");
    setWarning(null);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      add();
    }
  }

  const testResult = test.trim() ? isCorrectAnswer(test, answers) : null;

  return (
    <div className="flex flex-col gap-2">
      {answers.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {answers.map((a, i) => (
            <li
              key={a}
              className={`flex items-center gap-1 rounded-full border py-1 pr-1 pl-3 text-sm ${
                i === 0
                  ? "border-emerald-600 bg-emerald-900/40 text-emerald-100"
                  : "border-zinc-700 bg-zinc-800"
              }`}
            >
              {i === 0 ? (
                <span title="Réponse affichée à la révélation">★</span>
              ) : (
                <button
                  type="button"
                  title="En faire la réponse affichée"
                  onClick={() => onChange([a, ...answers.filter((_, j) => j !== i)])}
                  className="text-zinc-500 hover:text-amber-300"
                >
                  ☆
                </button>
              )}
              <span>{a}</span>
              <button
                type="button"
                aria-label={`Retirer ${a}`}
                onClick={() => onChange(answers.filter((_, j) => j !== i))}
                className="rounded-full px-1.5 text-zinc-400 hover:bg-zinc-700 hover:text-white"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <input
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setWarning(null);
          }}
          onKeyDown={onKeyDown}
          // Une réponse tapée mais non validée par Entrée n'est pas perdue en quittant le champ.
          onBlur={() => draft.trim() && add()}
          id={inputId}
          maxLength={QUESTION_LIMITS.answer}
          placeholder={answers.length ? "Autre réponse acceptée…" : "Bonne réponse…"}
          aria-label="Ajouter une réponse acceptée"
          className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
        />
        <button
          type="button"
          onClick={add}
          className="rounded-lg bg-zinc-800 px-3 py-2 text-sm font-medium hover:bg-zinc-700"
        >
          Ajouter
        </button>
      </div>
      {warning && <p className="text-xs text-amber-300">{warning}</p>}
      {!compact && (
        <p className="text-xs text-zinc-500">
          ★ = réponse affichée à la révélation. Pas besoin d'ajouter les variantes d'accents, de
          majuscules, d'article (« la », « les »…) ou de pluriel : ils sont ignorés. Les fautes de
          frappe ne sont tolérées qu'à partir de 8 lettres (1 faute, 2 dès 16). Ajoute plutôt les
          surnoms, sigles et titres alternatifs.
        </p>
      )}

      <div className="mt-1 flex flex-wrap items-center gap-2 rounded-lg bg-zinc-950/60 p-2">
        <label htmlFor={`${testId}`} className="text-xs text-zinc-400">
          Tester une réponse :
        </label>
        <input
          id={testId}
          value={test}
          onChange={(e) => setTest(e.target.value)}
          placeholder="ce qu'un joueur taperait…"
          className="min-w-0 flex-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-sm focus:border-violet-500 focus:outline-none"
        />
        {testResult !== null && (
          <span
            className={`text-sm font-medium ${testResult ? "text-emerald-400" : "text-red-400"}`}
          >
            {testResult ? "✓ acceptée" : "✗ refusée"}
          </span>
        )}
      </div>
    </div>
  );
}
