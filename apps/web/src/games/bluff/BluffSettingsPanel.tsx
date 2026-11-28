import { useEffect, useState, type ReactNode } from "react";
import { BLUFF_LIMITS, BLUFF_POINTS, type BluffSettings } from "@nakamagames/shared";

const ROUNDS = Array.from(
  { length: BLUFF_LIMITS.rounds.max - BLUFF_LIMITS.rounds.min + 1 },
  (_, i) => BLUFF_LIMITS.rounds.min + i,
);
const WRITE_TIMES = [0, 30, 45, 60, 90, 120, 180, 240, 300];
const VOTE_TIMES = [0, 15, 30, 45, 60, 90, 120, 180];

const select =
  "rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-sm disabled:opacity-60";
const checkbox = "size-5 shrink-0 accent-violet-500 disabled:opacity-60";

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span>
        {label}
        {hint && <span className="block text-xs text-zinc-400">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

/** Réglages d'une partie de Bluff (modifiables par l'hôte, visibles par tous). */
export function BluffSettingsPanel({
  settings: s,
  editable,
  onChange,
}: {
  settings: BluffSettings;
  editable: boolean;
  onChange: (patch: Partial<BluffSettings>) => void;
}) {
  const [words, setWords] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/games/bluff/count")
      .then((r) => (r.ok ? r.json() : { count: null }))
      .then((d: { count: number | null }) => active && setWords(d.count))
      .catch(() => active && setWords(null));
    return () => {
      active = false;
    };
  }, []);

  const seconds = (n: number) => (n === 0 ? "Sans chrono" : `${n} s`);

  return (
    <section className="flex w-full flex-col gap-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-left">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">Réglages de la partie</h2>
        {words !== null && (
          <span className={`text-xs ${words === 0 ? "text-red-400" : "text-zinc-400"}`}>
            {words} mot(s)
          </span>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Row label="Manches" hint="Un mot par manche">
          <select
            className={select}
            disabled={!editable}
            value={s.rounds}
            onChange={(e) => onChange({ rounds: Number(e.target.value) })}
          >
            {ROUNDS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </Row>

        <Row label="Temps pour écrire">
          <select
            className={select}
            disabled={!editable}
            value={s.writeTime}
            onChange={(e) => onChange({ writeTime: Number(e.target.value) })}
          >
            {WRITE_TIMES.map((n) => (
              <option key={n} value={n}>
                {seconds(n)}
              </option>
            ))}
          </select>
        </Row>

        <Row label="Temps pour voter">
          <select
            className={select}
            disabled={!editable}
            value={s.voteTime}
            onChange={(e) => onChange({ voteTime: Number(e.target.value) })}
          >
            {VOTE_TIMES.map((n) => (
              <option key={n} value={n}>
                {seconds(n)}
              </option>
            ))}
          </select>
        </Row>

        <Row
          label="Définitions de réserve"
          hint="À 2 ou 3 joueurs, ajoute des définitions d'autres mots"
        >
          <input
            type="checkbox"
            className={checkbox}
            disabled={!editable}
            checked={s.decoys}
            onChange={(e) => onChange({ decoys: e.target.checked })}
          />
        </Row>
      </div>

      <p className="border-t border-zinc-800 pt-3 text-xs text-zinc-400">
        +{BLUFF_POINTS.found} pts si tu trouves la vraie définition, +{BLUFF_POINTS.fooled} pt par
        joueur qui tombe dans ton piège. Tu connais le mot ? Profites-en pour trouver la bonne et
        piéger les autres !
      </p>
    </section>
  );
}
