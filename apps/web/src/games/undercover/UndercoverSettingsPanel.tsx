import { useEffect, useState, type ReactNode } from "react";
import { maxImpostors, type UndercoverSettings } from "@nakamagames/shared";

const IMPOSTORS = [1, 2, 3, 4, 5];
const CLUE_ROUNDS = [1, 2, 3, 4, 5];
const CLUE_TIMES = [0, 15, 20, 30, 45, 60, 90, 120];
const VOTE_TIMES = [0, 30, 45, 60, 90, 120, 180];
const PLAYERS_LEFT = [0, 3, 4, 5, 6, 7, 8];
const MAX_VOTES = [0, 1, 2, 3, 4, 5, 6, 8, 10];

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

/** Réglages d'une partie d'Undercover (modifiables par l'hôte, visibles par tous). */
export function UndercoverSettingsPanel({
  settings: s,
  playerCount,
  editable,
  onChange,
}: {
  settings: UndercoverSettings;
  playerCount: number;
  editable: boolean;
  onChange: (patch: Partial<UndercoverSettings>) => void;
}) {
  const [pairs, setPairs] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/games/undercover/count")
      .then((r) => (r.ok ? r.json() : { count: null }))
      .then((d: { count: number | null }) => active && setPairs(d.count))
      .catch(() => active && setPairs(null));
    return () => {
      active = false;
    };
  }, []);

  const max = maxImpostors(playerCount);
  const seconds = (n: number, none: string) => (n === 0 ? none : `${n} s`);

  return (
    <section className="flex w-full flex-col gap-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-left">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">Réglages de la partie</h2>
        {pairs !== null && (
          <span className={`text-xs ${pairs === 0 ? "text-red-400" : "text-zinc-400"}`}>
            {pairs} paire(s) de mots
          </span>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Row
          label="Imposteurs"
          hint={
            max === 0
              ? "3 joueurs minimum"
              : `${max} au maximum avec ${playerCount} joueur${playerCount > 1 ? "s" : ""}`
          }
        >
          <select
            className={select}
            disabled={!editable}
            value={s.impostorCount}
            onChange={(e) => onChange({ impostorCount: Number(e.target.value) })}
          >
            {IMPOSTORS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </Row>

        <Row label="Tours d'indices avant le vote">
          <select
            className={select}
            disabled={!editable}
            value={s.cluesPerVote}
            onChange={(e) => onChange({ cluesPerVote: Number(e.target.value) })}
          >
            {CLUE_ROUNDS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </Row>

        <Row label="Temps par indice">
          <select
            className={select}
            disabled={!editable}
            value={s.clueTime}
            onChange={(e) => onChange({ clueTime: Number(e.target.value) })}
          >
            {CLUE_TIMES.map((n) => (
              <option key={n} value={n}>
                {seconds(n, "Sans chrono")}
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
                {seconds(n, "Sans chrono")}
              </option>
            ))}
          </select>
        </Row>

        <Row label="L'imposteur sait qu'il l'est" hint="Sinon, il ne voit que son mot">
          <input
            type="checkbox"
            className={checkbox}
            disabled={!editable}
            checked={s.impostorKnows}
            onChange={(e) => onChange({ impostorKnows: e.target.checked })}
          />
        </Row>

        <Row label="Révéler le rôle de l'éliminé">
          <input
            type="checkbox"
            className={checkbox}
            disabled={!editable}
            checked={s.revealRole}
            onChange={(e) => onChange({ revealRole: e.target.checked })}
          />
        </Row>

        <Row label="En cas d'égalité">
          <select
            className={select}
            disabled={!editable}
            value={s.tieRule}
            onChange={(e) => onChange({ tieRule: e.target.value as UndercoverSettings["tieRule"] })}
          >
            <option value="revote">Nouveau vote entre ex æquo</option>
            <option value="random">Tirage au sort</option>
            <option value="nobody">Personne n'est éliminé</option>
          </select>
        </Row>

        <Row
          label="Dernière chance"
          hint="L'imposteur démasqué gagne s'il devine le mot des civils"
        >
          <input
            type="checkbox"
            className={checkbox}
            disabled={!editable}
            checked={s.lastChance}
            onChange={(e) => onChange({ lastChance: e.target.checked })}
          />
        </Row>
      </div>

      <div className="flex flex-col gap-3 border-t border-zinc-800 pt-3">
        <Row label="Fin de partie">
          <select
            className={select}
            disabled={!editable}
            value={s.endMode}
            onChange={(e) => onChange({ endMode: e.target.value as UndercoverSettings["endMode"] })}
          >
            <option value="elimination">Élimination : on continue</option>
            <option value="single">Un seul vote décide</option>
          </select>
        </Row>

        {s.endMode === "single" ? (
          <p className="text-xs text-zinc-400">
            Après le vote : si le joueur désigné est un imposteur, les civils gagnent ; sinon, les
            imposteurs gagnent.
          </p>
        ) : (
          <>
            <p className="text-xs text-zinc-400">
              Le joueur désigné est éliminé et on refait des tours d'indices. Les civils gagnent
              quand tous les imposteurs sont éliminés. Les imposteurs gagnent si :
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Row label="Ils sont autant que les civils" hint="Ex. 1 imposteur contre 1 civil">
                <input
                  type="checkbox"
                  className={checkbox}
                  disabled={!editable}
                  checked={s.winAtParity}
                  onChange={(e) => onChange({ winAtParity: e.target.checked })}
                />
              </Row>
              <Row label="Il reste au plus … joueurs">
                <select
                  className={select}
                  disabled={!editable}
                  value={s.winAtPlayersLeft}
                  onChange={(e) => onChange({ winAtPlayersLeft: Number(e.target.value) })}
                >
                  {PLAYERS_LEFT.map((n) => (
                    <option key={n} value={n}>
                      {n === 0 ? "Désactivé" : n}
                    </option>
                  ))}
                </select>
              </Row>
              <Row label="Ils survivent à … votes">
                <select
                  className={select}
                  disabled={!editable}
                  value={s.maxVotes}
                  onChange={(e) => onChange({ maxVotes: Number(e.target.value) })}
                >
                  {MAX_VOTES.map((n) => (
                    <option key={n} value={n}>
                      {n === 0 ? "Illimité" : n}
                    </option>
                  ))}
                </select>
              </Row>
            </div>
            <p className="text-xs text-zinc-500">
              Dans tous les cas, s'il ne reste que 2 joueurs, les imposteurs restants gagnent.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
