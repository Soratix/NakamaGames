import { useEffect, useRef, useState, type FormEvent } from "react";
import { QUIZ_ANSWER_MAX, type QuizSnapshot, type RoomPlayer } from "@nakamagames/shared";
import { errorMessage, type RoomActions } from "../../realtime/roomActions";
import { useCountdown } from "../../realtime/useCountdown";
import { Scoreboard } from "./Scoreboard";
import { SortBoard, SortReveal } from "./SortBoard";
import { EstimateBoard, EstimateReveal } from "./EstimateBoard";

type Feedback = { kind: "wrong"; text: string } | { kind: "error"; text: string } | null;

/** Écran de jeu : compte à rebours, question + saisie, révélation. */
export function QuizPlay({
  game,
  players,
  you,
  isHost,
  actions,
}: {
  game: QuizSnapshot;
  players: Map<string, RoomPlayer>;
  you: string;
  isHost: boolean;
  actions: RoomActions;
}) {
  const remaining = useCountdown(game.endsAt);
  const me = game.scores.find((s) => s.playerId === you);
  const found = me?.found ?? false;
  const progress = game.durationMs > 0 ? remaining / game.durationMs : 0;
  const seconds = Math.ceil(remaining / 1000);
  const rootRef = useRef<HTMLDivElement>(null);
  // Arrêt en deux clics pour éviter une fausse manipulation.
  const [confirmStop, setConfirmStop] = useState(false);

  // À chaque nouvelle question, la zone de jeu revient en haut de l'écran
  // (sinon, sur mobile, la question peut rester hors de vue).
  useEffect(() => {
    if (game.phase !== "question" && game.phase !== "countdown") return;
    const el = rootRef.current;
    if (el && el.getBoundingClientRect().top < 0) {
      el.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  }, [game.index, game.phase]);

  return (
    <div ref={rootRef} className="flex scroll-mt-20 flex-col gap-4">
      <div className="flex items-center justify-between text-sm text-zinc-400">
        <span>
          Question <strong className="text-zinc-100">{game.index + 1}</strong> / {game.total}
          {game.question && game.question.tags.length > 0 && (
            <> · {game.question.tags.join(", ")}</>
          )}
        </span>
        {isHost &&
          (confirmStop ? (
            <button
              type="button"
              onClick={() => void actions.stopGame()}
              onBlur={() => setConfirmStop(false)}
              className="rounded-lg bg-red-800 px-2 py-1 text-xs font-medium text-white"
            >
              Confirmer l'arrêt
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmStop(true)}
              className="rounded-lg px-2 py-1 text-xs text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-200"
            >
              Arrêter la partie
            </button>
          ))}
      </div>

      {/* Barre de temps */}
      <div className="h-2 overflow-hidden rounded-full bg-zinc-800" aria-hidden>
        <div
          className={`h-full rounded-full transition-[width] duration-100 ease-linear ${
            game.phase === "question" && seconds <= 5 ? "bg-red-500" : "bg-violet-500"
          }`}
          style={{ width: `${Math.max(0, Math.min(1, progress)) * 100}%` }}
        />
      </div>

      <div className="flex min-h-56 flex-col items-center justify-center gap-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-5 text-center">
        {game.phase === "countdown" ? (
          <>
            <p className="text-zinc-400">La partie commence dans</p>
            <p className="text-6xl font-bold text-violet-300 tabular-nums">{seconds}</p>
          </>
        ) : (
          game.question && (
            <>
              {game.question.imageUrl && (
                <img
                  src={game.question.imageUrl}
                  alt="Image de la question"
                  className="max-h-72 w-auto max-w-full rounded-xl object-contain"
                  draggable={false}
                />
              )}
              {game.question.quote && (
                <blockquote className="max-w-xl border-l-4 border-violet-500 bg-zinc-950/60 px-5 py-3 text-left text-lg whitespace-pre-line text-zinc-100 italic sm:text-xl">
                  « {game.question.quote} »
                </blockquote>
              )}
              <p className="text-xl font-semibold sm:text-2xl">{game.question.prompt}</p>
              {game.question.unit && game.phase === "question" && (
                <p className="-mt-2 text-sm text-zinc-400">Réponse en {game.question.unit}</p>
              )}
              {game.phase === "question" ? (
                <p className="font-mono text-sm text-zinc-400 tabular-nums">{seconds} s</p>
              ) : game.answer ? (
                <p className="rounded-xl bg-emerald-900/40 px-4 py-2 text-lg">
                  Réponse : <strong className="text-emerald-200">{game.answer}</strong>
                </p>
              ) : null}
            </>
          )
        )}
      </div>

      {game.phase === "question" && game.question?.kind === "sort" && game.question.items && (
        <SortBoard
          key={game.index}
          items={game.question.items}
          initialOrder={game.yourOrder ?? []}
          actions={actions}
        />
      )}
      {game.phase === "reveal" && game.sortAnswer && (
        <SortReveal
          answer={game.sortAnswer}
          yourOrder={game.yourOrder}
          points={me?.points ?? null}
        />
      )}
      {game.phase === "question" && game.question?.kind === "estimate" && (
        <EstimateBoard
          key={game.index}
          locked={game.yourEstimate}
          unit={game.question.unit}
          actions={actions}
        />
      )}
      {game.phase === "reveal" && game.estimateReveal && (
        <EstimateReveal reveal={game.estimateReveal} players={players} you={you} />
      )}
      {game.phase === "question" && game.question?.kind === "answer" && (
        <AnswerInput key={game.index} found={found} points={me?.points ?? null} actions={actions} />
      )}

      {game.guesses.length > 0 && (
        <div className="flex flex-wrap gap-1.5 text-xs" aria-label="Propositions des joueurs">
          {game.guesses.map((g) => (
            <span key={g.id} className="rounded-full bg-zinc-800 px-2 py-0.5 text-zinc-300">
              <span className="text-zinc-500">{g.displayName} :</span> {g.text}
            </span>
          ))}
        </div>
      )}

      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3">
        <h2 className="mb-2 px-2 text-sm font-semibold">Classement</h2>
        <Scoreboard game={game} players={players} you={you} />
      </section>
    </div>
  );
}

function AnswerInput({
  found,
  points,
  actions,
}: {
  found: boolean;
  points: number | null;
  actions: RoomActions;
}) {
  const [text, setText] = useState("");
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [sending, setSending] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Champ prêt à taper dès l'arrivée de la question (sans faire défiler la page).
  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (!value || sending) return;
    setSending(true);
    const res = await actions.answer(value);
    setSending(false);
    if (!res.ok) {
      setFeedback({ kind: "error", text: errorMessage(res.error) });
      return;
    }
    setText("");
    setFeedback(res.correct ? null : { kind: "wrong", text: value });
    inputRef.current?.focus({ preventScroll: true });
  }

  if (found) {
    return (
      <p className="rounded-xl bg-emerald-600/20 px-4 py-3 text-center text-lg font-semibold text-emerald-200">
        Bravo ! +{points} points
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-1">
      <div className="flex gap-2">
        <label htmlFor="quiz-answer" className="sr-only">
          Ta réponse
        </label>
        <input
          id="quiz-answer"
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={QUIZ_ANSWER_MAX}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="send"
          placeholder="Ta réponse…"
          className={`min-w-0 flex-1 rounded-xl border bg-zinc-950 px-4 py-3 text-lg focus:outline-none ${
            feedback?.kind === "wrong"
              ? "border-red-600 focus:border-red-500"
              : "border-zinc-700 focus:border-violet-500"
          }`}
        />
        <button
          type="submit"
          className="rounded-xl bg-violet-600 px-5 font-semibold text-white transition hover:bg-violet-500"
        >
          OK
        </button>
      </div>
      <p className="min-h-5 text-sm" role="status">
        {feedback?.kind === "wrong" && (
          <span className="text-red-400">✗ « {feedback.text} » — ce n'est pas ça, retente !</span>
        )}
        {feedback?.kind === "error" && <span className="text-red-400">{feedback.text}</span>}
      </p>
    </form>
  );
}
