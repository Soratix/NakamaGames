import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ESTIMATE_LIMITS,
  QUESTION_LIMITS,
  formatEstimate,
  formatEstimateGap,
  normalizeAnswer,
  parseEstimate,
  quizEstimatePoints,
  type AdminEstimate,
  type AdminTag,
  type EstimateInput,
  type EstimateMode,
} from "@nakamagames/shared";
import { adminApi } from "../../api";
import { AdminOnly } from "./AdminTabs";
import { ImageField } from "./ImageField";
import { TagBadges, TagPicker } from "./TagPicker";

export function EstimatesPage() {
  return (
    <AdminOnly>
      <EstimatesAdmin />
    </AdminOnly>
  );
}

type Editing = { kind: "new"; key: number } | { kind: "edit"; estimate: AdminEstimate } | null;

const toleranceLabel = (e: Pick<AdminEstimate, "mode" | "tolerance" | "unit">) =>
  e.mode === "percent"
    ? `±${formatEstimate(e.tolerance, "%")}`
    : `±${formatEstimate(e.tolerance, e.unit)}`;

function EstimatesAdmin() {
  const [estimates, setEstimates] = useState<AdminEstimate[] | null>(null);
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
      const d = await adminApi.estimates();
      setEstimates(d.estimates);
      setTags(d.tags);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    let active = true;
    adminApi
      .estimates()
      .then((d) => {
        if (!active) return;
        setEstimates(d.estimates);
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
    return (estimates ?? []).filter(
      (e) =>
        (!tagFilter || e.tagIds.includes(tagFilter)) &&
        (!q || normalizeAnswer(e.prompt).includes(q)),
    );
  }, [estimates, search, tagFilter]);

  async function remove(id: string) {
    setConfirmDelete(null);
    try {
      await adminApi.removeEstimate(id);
      if (editing?.kind === "edit" && editing.estimate.id === id) setEditing(null);
      await reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Questions d'estimation</h1>
          <p className="text-sm text-zinc-400">
            La réponse est un nombre. Chaque joueur fait une seule proposition ; les points
            dépendent de son écart avec la bonne valeur (100 si exact, 0 au-delà de la tolérance).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing({ kind: "new", key: Date.now() })}
          className="rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white hover:bg-violet-500"
        >
          + Nouvelle estimation
        </button>
      </header>

      {error && (
        <p role="alert" className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-200">
          {error}
        </p>
      )}

      <div ref={editorRef} className="scroll-mt-20">
        {editing && (
          <EstimateEditor
            key={editing.kind === "new" ? `new-${editing.key}` : editing.estimate.id}
            estimate={editing.kind === "edit" ? editing.estimate : null}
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
          placeholder="Rechercher une question…"
          aria-label="Rechercher une question d'estimation"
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

      {estimates && filtered.length === 0 && (
        <p className="py-8 text-center text-zinc-500">
          {estimates.length === 0
            ? "Aucune question d'estimation pour l'instant."
            : "Aucune ne correspond."}
        </p>
      )}

      <ul className="flex flex-col gap-2">
        {filtered.map((e) => (
          <li
            key={e.id}
            className="flex items-start gap-3 rounded-xl border border-zinc-800 bg-zinc-900 p-3"
          >
            {e.imageUrl && (
              <img src={e.imageUrl} alt="" className="size-14 shrink-0 rounded-lg object-cover" />
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <p className="font-medium">{e.prompt}</p>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <TagBadges ids={e.tagIds} tags={tagNames} />
                <span className="rounded-lg bg-emerald-900/50 px-2 py-0.5 font-semibold text-emerald-200">
                  {formatEstimate(e.answer, e.unit)}
                </span>
                <span className="text-zinc-400">tolérance {toleranceLabel(e)}</span>
              </div>
            </div>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => setEditing({ kind: "edit", estimate: e })}
                className="rounded-lg px-2 py-1 text-sm text-zinc-300 hover:bg-zinc-800"
              >
                Modifier
              </button>
              {confirmDelete === e.id ? (
                <button
                  type="button"
                  onClick={() => void remove(e.id)}
                  onBlur={() => setConfirmDelete(null)}
                  className="rounded-lg bg-red-800 px-2 py-1 text-sm font-medium text-white"
                >
                  Confirmer
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(e.id)}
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

function EstimateEditor({
  estimate,
  tags,
  defaultTags,
  onTagCreated,
  onSaved,
  onCancel,
}: {
  estimate: AdminEstimate | null;
  tags: AdminTag[];
  defaultTags: string[];
  onTagCreated: (tag: AdminTag) => void;
  onSaved: (saved: AdminEstimate, createAnother: boolean) => void;
  onCancel: () => void;
}) {
  const [tagIds, setTagIds] = useState<string[]>(estimate?.tagIds ?? defaultTags);
  const [prompt, setPrompt] = useState(estimate?.prompt ?? "");
  const [answerText, setAnswerText] = useState(
    estimate ? formatEstimate(estimate.answer).replace(/\u00a0/g, " ") : "",
  );
  const [unit, setUnit] = useState(estimate?.unit ?? "");
  const [mode, setMode] = useState<EstimateMode>(estimate?.mode ?? "percent");
  const [toleranceText, setToleranceText] = useState(
    String(estimate?.tolerance ?? ESTIMATE_LIMITS.percent.default),
  );
  const [detail, setDetail] = useState(estimate?.detail ?? "");
  const [image, setImage] = useState<{ image: string; url: string } | null>(
    estimate?.image && estimate.imageUrl ? { image: estimate.image, url: estimate.imageUrl } : null,
  );
  const [credit, setCredit] = useState(estimate?.credit ?? "");
  const [trial, setTrial] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const answer = answerText.trim() ? parseEstimate(answerText) : null;
  const tolerance = parseEstimate(toleranceText);
  const toleranceOk =
    tolerance !== null &&
    tolerance > 0 &&
    (mode === "absolute" ||
      (tolerance >= ESTIMATE_LIMITS.percent.min && tolerance <= ESTIMATE_LIMITS.percent.max));
  const percentOnZero = mode === "percent" && answer === 0;
  const valid =
    tagIds.length > 0 &&
    prompt.trim().length >= 3 &&
    answer !== null &&
    toleranceOk &&
    !percentOnZero;

  const scoring =
    answer !== null && toleranceOk ? { answer, mode, tolerance: tolerance! } : undefined;
  const trialValue = trial.trim() ? parseEstimate(trial) : null;

  async function save(createAnother: boolean) {
    if (!valid || saving || answer === null || tolerance === null) return;
    const input: EstimateInput = {
      tagIds,
      prompt: prompt.trim(),
      answer,
      unit: unit.trim() || null,
      mode,
      tolerance,
      detail: detail.trim() || null,
      image: image?.image ?? null,
      credit: image && credit.trim() ? credit.trim() : null,
    };
    setSaving(true);
    setError(null);
    try {
      onSaved(await adminApi.saveEstimate(estimate?.id ?? null, input), createAnother);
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
        {estimate ? "Modifier la question d'estimation" : "Nouvelle question d'estimation"}
      </h2>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Tag</span>
        <TagPicker tags={tags} value={tagIds} onChange={setTagIds} onTagCreated={onTagCreated} />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="estimate-prompt" className="text-sm font-medium">
          Question
        </label>
        <input
          id="estimate-prompt"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          maxLength={QUESTION_LIMITS.prompt}
          placeholder="ex. Combien de marches compte la tour Eiffel ?"
          className={input}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="estimate-answer" className="text-sm font-medium">
            Bonne réponse (nombre)
          </label>
          <input
            id="estimate-answer"
            value={answerText}
            onChange={(e) => setAnswerText(e.target.value)}
            maxLength={ESTIMATE_LIMITS.input}
            placeholder="ex. 1665, 42,195 ou 1,7 M"
            className={`${input} tabular-nums`}
          />
          <span className="min-h-4 text-xs text-zinc-500">
            {answer !== null
              ? `= ${formatEstimate(answer, unit.trim() || null)}`
              : answerText.trim()
                ? "Nombre non reconnu"
                : ""}
          </span>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="estimate-unit" className="text-sm font-medium">
            Unité <span className="font-normal text-zinc-500">(facultative)</span>
          </label>
          <input
            id="estimate-unit"
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            maxLength={ESTIMATE_LIMITS.unit}
            placeholder="ex. marches, km, habitants — vide pour une année"
            className={input}
          />
        </div>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium">Tolérance : 0 point au-delà de…</legend>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-1.5">
            <input
              type="radio"
              name="estimate-mode"
              checked={mode === "percent"}
              onChange={() => setMode("percent")}
            />
            un écart en %
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="radio"
              name="estimate-mode"
              checked={mode === "absolute"}
              onChange={() => setMode("absolute")}
            />
            un écart en unités
          </label>
          <span className="flex items-center gap-1.5">
            ±
            <input
              value={toleranceText}
              onChange={(e) => setToleranceText(e.target.value)}
              aria-label="Tolérance"
              inputMode="decimal"
              className={`${input} w-24 py-1 tabular-nums`}
            />
            {mode === "percent" ? "%" : unit.trim() || "unités"}
          </span>
        </div>
        <p className="text-xs text-zinc-500">
          En % pour les quantités (« 1 700 000 habitants », ±50 % par défaut) ; en unités pour les
          années (ex. ±20 ans). Les points baissent doucement près du but : à mi-tolérance, 75
          points.
        </p>
        {!toleranceOk && (
          <p className="text-xs text-amber-300">
            Tolérance positive attendue
            {mode === "percent" &&
              ` (de ${ESTIMATE_LIMITS.percent.min} à ${ESTIMATE_LIMITS.percent.max} %)`}
            .
          </p>
        )}
        {percentOnZero && (
          <p className="text-xs text-amber-300">
            Écart en % impossible quand la réponse vaut 0 : choisis un écart en unités.
          </p>
        )}
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="estimate-detail" className="text-sm font-medium">
          Précision montrée à la révélation{" "}
          <span className="font-normal text-zinc-500">(facultative)</span>
        </label>
        <input
          id="estimate-detail"
          value={detail}
          onChange={(e) => setDetail(e.target.value)}
          maxLength={ESTIMATE_LIMITS.detail}
          placeholder="ex. Le public peut en gravir 674, jusqu'au 2e étage."
          className={input}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">
          Image <span className="font-normal text-zinc-500">(facultative)</span>
        </span>
        <ImageField image={image?.image ?? null} url={image?.url ?? null} onChange={setImage} />
        {image && (
          <input
            value={credit}
            onChange={(e) => setCredit(e.target.value)}
            maxLength={QUESTION_LIMITS.credit}
            placeholder="Crédit de l'image (auteur, licence) — facultatif"
            aria-label="Crédit de l'image"
            className={`${input} text-sm`}
          />
        )}
      </div>

      <div className="flex flex-col gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950/50 p-3">
        <label htmlFor="estimate-trial" className="text-sm font-medium">
          Tester une proposition
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <input
            id="estimate-trial"
            value={trial}
            onChange={(e) => setTrial(e.target.value)}
            maxLength={ESTIMATE_LIMITS.input}
            placeholder="ce qu'un joueur taperait"
            className={`${input} w-56 text-sm tabular-nums`}
          />
          <span className="text-sm" role="status">
            {!trial.trim() ? null : trialValue === null ? (
              <span className="text-amber-300">Nombre non reconnu</span>
            ) : !scoring ? (
              <span className="text-zinc-500">Renseigne la réponse et la tolérance.</span>
            ) : (
              <>
                {formatEstimate(trialValue, unit.trim() || null)} ·{" "}
                {formatEstimateGap(trialValue, scoring)} →{" "}
                <strong className="text-emerald-300">
                  {quizEstimatePoints(trialValue, scoring)} points
                </strong>
              </>
            )}
          </span>
        </div>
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
        {!estimate && (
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
