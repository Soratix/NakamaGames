import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ESTIMATE_LIMITS,
  formatEstimate,
  formatEstimateGap,
  parseEstimate,
  type QuizEstimateReveal,
  type RoomPlayer,
} from "@nakamagames/shared";
import { Avatar } from "../../components/Avatar";
import { errorMessage, type RoomActions } from "../../realtime/roomActions";

/**
 * Question d'estimation pendant le chrono : le joueur tape un nombre (« 1 700 000 », « 1,5 k »…),
 * voit comment il est compris, puis valide une seule fois.
 */
export function EstimateBoard({
  locked,
  unit,
  actions,
}: {
  /** Proposition déjà envoyée (verrouillée), ou null. */
  locked: number | null;
  unit: string | null;
  actions: RoomActions;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const value = text.trim() ? parseEstimate(text) : null;

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (value === null || sending) return;
    setSending(true);
    const res = await actions.estimate(text.trim());
    setSending(false);
    if (!res.ok) setError(errorMessage(res.error));
  }

  if (locked !== null) {
    return (
      <p className="rounded-xl bg-violet-600/20 px-4 py-3 text-center text-lg text-violet-100">
        Ta proposition : <strong>{formatEstimate(locked, unit)}</strong>
        <span className="block text-sm text-zinc-400">
          Verrouillée — réponse à la fin du chrono ou quand tout le monde aura répondu.
        </span>
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-1">
      <div className="flex gap-2">
        <label htmlFor="quiz-estimate" className="sr-only">
          Ton estimation
        </label>
        <input
          id="quiz-estimate"
          ref={inputRef}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          maxLength={ESTIMATE_LIMITS.input}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="send"
          placeholder={unit ? `Ton estimation (en ${unit})…` : "Ton estimation…"}
          className="min-w-0 flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-3 text-lg tabular-nums focus:border-violet-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={value === null || sending}
          className="rounded-xl bg-violet-600 px-5 font-semibold text-white transition hover:bg-violet-500 disabled:opacity-50"
        >
          Valider
        </button>
      </div>
      <p className="min-h-5 text-sm" role="status">
        {error ? (
          <span className="text-red-400">{error}</span>
        ) : value !== null ? (
          <span className="text-zinc-400">
            = <strong className="text-zinc-200">{formatEstimate(value, unit)}</strong> · une seule
            proposition, pas de retour en arrière
          </span>
        ) : text.trim() ? (
          <span className="text-amber-300">Nombre non reconnu (ex. 1 700 000, 42,5 ou 1,5 k)</span>
        ) : (
          <span className="text-zinc-500">Le plus proche marque le plus de points.</span>
        )}
      </p>
    </form>
  );
}

/** Révélation : la bonne valeur, puis toutes les propositions de la plus proche à la plus éloignée. */
export function EstimateReveal({
  reveal,
  players,
  you,
}: {
  reveal: QuizEstimateReveal;
  players: Map<string, RoomPlayer>;
  you: string;
}) {
  const tolerance =
    reveal.mode === "percent"
      ? `±${formatEstimate(reveal.tolerance, "%")}`
      : `±${formatEstimate(reveal.tolerance, reveal.unit)}`;
  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-xl bg-emerald-900/40 px-4 py-3 text-center">
        <p className="text-lg">
          Réponse :{" "}
          <strong className="text-2xl text-emerald-200 tabular-nums">
            {formatEstimate(reveal.value, reveal.unit)}
          </strong>
        </p>
        {reveal.detail && <p className="text-sm text-emerald-100/80">{reveal.detail}</p>}
        <p className="mt-1 text-xs text-zinc-400">0 point au-delà de {tolerance} d'écart</p>
      </div>
      {reveal.guesses.length === 0 ? (
        <p className="text-center text-sm text-zinc-500">Personne n'a proposé de réponse.</p>
      ) : (
        <ol className="flex flex-col gap-1.5" aria-label="Propositions des joueurs">
          {reveal.guesses.map((g, n) => {
            const p = players.get(g.playerId);
            return (
              <li
                key={g.playerId}
                className={`relative flex items-center gap-2 overflow-hidden rounded-lg border px-2 py-1.5 text-sm ${
                  g.playerId === you ? "border-violet-600" : "border-zinc-800"
                }`}
              >
                {/* Barre de fond proportionnelle aux points */}
                <span
                  aria-hidden
                  className="absolute inset-y-0 left-0 bg-emerald-800/30"
                  style={{ width: `${g.points}%` }}
                />
                <span className="relative w-5 text-right text-xs text-zinc-500">{n + 1}</span>
                <span className="relative">
                  <Avatar name={g.displayName} url={p?.avatarUrl ?? null} size="size-6" />
                </span>
                <span className="relative min-w-0 flex-1 truncate">
                  {g.displayName}
                  {g.playerId === you && <span className="text-zinc-500"> (toi)</span>}
                </span>
                <span className="relative font-mono tabular-nums">
                  {formatEstimate(g.value, reveal.unit)}
                </span>
                <span className="relative w-16 text-right text-xs text-zinc-400">
                  {formatEstimateGap(g.value, { ...reveal, answer: reveal.value })}
                </span>
                <span className="relative w-12 text-right font-semibold text-emerald-300">
                  +{g.points}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
