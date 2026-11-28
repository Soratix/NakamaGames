import { useState, type FormEvent } from "react";
import {
  LISTE_LIMITS,
  type GameAction,
  type ListeGuess,
  type ListeSnapshot,
  type RoomPlayer,
} from "@nakamagames/shared";
import { errorMessage, type RoomActions } from "../../realtime/roomActions";
import { ListeBoard } from "./ListeBoard";

const button =
  "rounded-xl bg-violet-600 px-4 py-2 font-semibold text-white transition hover:bg-violet-500 disabled:opacity-50";
const secondary =
  "rounded-xl border border-zinc-700 px-4 py-2 font-semibold text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-50";
const input =
  "min-w-0 flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2 text-lg focus:border-violet-500 focus:outline-none";
const hostButton =
  "rounded-lg px-2 py-1 text-xs text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-200";

/** Écran de jeu : thèmes, mots proposés et jugés, tentatives de deviner un thème. */
export function ListePlay({
  game,
  players,
  you,
  isHost,
  actions,
}: {
  game: ListeSnapshot;
  players: Map<string, RoomPlayer>;
  you: string;
  isHost: boolean;
  actions: RoomActions;
}) {
  const [confirm, setConfirm] = useState<"stop" | "end" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const name = (id: string | null) => (id ? (players.get(id)?.displayName ?? "?") : "?");

  async function send(payload: GameAction): Promise<boolean> {
    const res = await actions.play(payload);
    setError(res.ok ? null : errorMessage(res.error));
    return res.ok;
  }

  const myTurn = game.turnPlayerId === you;
  const current = game.phase === "judging" ? game.words[game.words.length - 1] : undefined;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2 text-sm text-zinc-400">
        <span>
          {game.phase === "themes" ? (
            "Choix des thèmes"
          ) : (
            <>
              Tour <strong className="text-zinc-100">{game.turn}</strong> ·{" "}
              {game.players.filter((p) => p.found).length} / {game.players.length} thème(s)
              trouvé(s)
            </>
          )}
        </span>
        {isHost && (
          <span className="flex gap-1">
            {confirm ? (
              <button
                type="button"
                onClick={() =>
                  void (confirm === "stop" ? actions.stopGame() : send({ type: "end" }))
                }
                onBlur={() => setConfirm(null)}
                className="rounded-lg bg-red-800 px-2 py-1 text-xs font-medium text-white"
              >
                {confirm === "stop" ? "Confirmer l'arrêt" : "Confirmer la fin"}
              </button>
            ) : (
              <>
                {game.phase !== "themes" && (
                  <button type="button" onClick={() => setConfirm("end")} className={hostButton}>
                    Terminer (résultats)
                  </button>
                )}
                <button type="button" onClick={() => setConfirm("stop")} className={hostButton}>
                  Arrêter la partie
                </button>
              </>
            )}
          </span>
        )}
      </div>

      {!game.playing ? (
        <p className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-center text-zinc-300">
          👀 Tu regardes la partie : tu pourras jouer à la prochaine.
        </p>
      ) : (
        game.yourTheme &&
        game.phase !== "themes" && (
          <div className="flex flex-col items-center gap-1 rounded-2xl border border-violet-800/60 bg-violet-950/30 p-4 text-center">
            <span className="text-sm text-zinc-400">Le thème de ta liste</span>
            <span className="text-2xl font-bold text-violet-100">{game.yourTheme}</span>
          </div>
        )
      )}

      <div className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-5 text-center">
        {game.phase === "themes" && (
          <ThemesPanel game={game} name={name} send={send} isHost={isHost} />
        )}

        {game.phase === "turn" &&
          (myTurn ? (
            <TurnPanel game={game} name={name} you={you} send={send} />
          ) : game.turnPlayerId ? (
            <p className="text-lg">
              Au tour de <strong>{name(game.turnPlayerId)}</strong>…
            </p>
          ) : (
            <p className="text-lg text-zinc-400">En attente du retour d'un joueur…</p>
          ))}

        {game.phase === "judging" && current && (
          <JudgePanel game={game} word={current} name={name} you={you} send={send} />
        )}

        {game.phase === "guessing" && game.pendingGuess && (
          <ValidatePanel guess={game.pendingGuess} game={game} name={name} you={you} send={send} />
        )}

        {isHost && game.phase !== "themes" && (
          <button type="button" onClick={() => void send({ type: "skip" })} className={hostButton}>
            {game.phase === "turn"
              ? "Passer ce tour (hôte)"
              : game.phase === "judging"
                ? "Clore les réponses maintenant (hôte)"
                : "Annuler cette proposition (hôte)"}
          </button>
        )}
        {error && (
          <p role="alert" className="text-sm text-red-400">
            {error}
          </p>
        )}
      </div>

      <ListeBoard game={game} players={players} you={you} />
      {game.guesses.length > 0 && (
        <GuessHistory guesses={game.guesses} pending={!!game.pendingGuess} name={name} />
      )}
    </div>
  );
}

type Send = (payload: GameAction) => Promise<boolean>;
type Name = (id: string | null) => string;

function ThemesPanel({
  game,
  name,
  send,
  isHost,
}: {
  game: ListeSnapshot;
  name: Name;
  send: Send;
  isHost: boolean;
}) {
  const [text, setText] = useState(game.yourTheme ?? "");
  const [editing, setEditing] = useState(!game.yourTheme);
  const waiting = game.players.filter((p) => !p.ready && !p.left);
  const ready = game.players.filter((p) => p.ready && !p.left).length;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (text.trim() && (await send({ type: "theme", text }))) setEditing(false);
  }

  return (
    <div className="flex w-full flex-col items-center gap-3">
      {game.playing &&
        (editing ? (
          <form onSubmit={submit} className="flex w-full max-w-md flex-col gap-2">
            <p className="text-lg font-semibold text-violet-200">
              Écris en secret le thème de ta liste :
            </p>
            <div className="flex gap-2">
              <input
                autoFocus
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={LISTE_LIMITS.theme}
                placeholder="ex. Fruits rouges, métiers du cinéma…"
                aria-label="Thème de ta liste"
                className={input}
              />
              <button type="submit" disabled={!text.trim()} className={button}>
                Valider
              </button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col items-center gap-1">
            <span className="text-sm text-zinc-400">Ton thème</span>
            <span className="text-2xl font-bold text-violet-100">{game.yourTheme}</span>
            <button type="button" onClick={() => setEditing(true)} className={hostButton}>
              Modifier
            </button>
          </div>
        ))}
      {waiting.length > 0 && (
        <p className="text-sm text-zinc-400">
          En attente de : {waiting.map((p) => name(p.playerId)).join(", ")}
        </p>
      )}
      {isHost && waiting.length > 0 && ready >= 2 && (
        <button type="button" onClick={() => void send({ type: "skip" })} className={hostButton}>
          Commencer sans les retardataires (hôte)
        </button>
      )}
    </div>
  );
}

function TurnPanel({
  game,
  name,
  you,
  send,
}: {
  game: ListeSnapshot;
  name: Name;
  you: string;
  send: Send;
}) {
  const [word, setWord] = useState("");
  const [target, setTarget] = useState<string | null>(null);
  const [guess, setGuess] = useState("");
  const targets = game.players.filter((p) => p.playerId !== you && !p.found && !p.left);
  const canGuess = game.turnWordDone || game.directGuess;
  const chosen = targets.some((p) => p.playerId === target) ? target : null;

  async function submitWord(e: FormEvent) {
    e.preventDefault();
    if (word.trim() && (await send({ type: "word", text: word }))) setWord("");
  }

  async function submitGuess(e: FormEvent) {
    e.preventDefault();
    if (chosen && guess.trim()) await send({ type: "guess", target: chosen, text: guess });
  }

  return (
    <div className="flex w-full max-w-lg flex-col items-center gap-4">
      <p className="text-lg font-semibold text-violet-200">C'est ton tour !</p>

      {!game.turnWordDone && (
        <form onSubmit={submitWord} className="flex w-full flex-col gap-2">
          <p className="text-sm text-zinc-300">
            Propose un mot : les autres diront s'il fait partie de leur liste.
          </p>
          <div className="flex gap-2">
            <input
              autoFocus
              value={word}
              onChange={(e) => setWord(e.target.value)}
              maxLength={LISTE_LIMITS.word}
              placeholder="Un mot"
              aria-label="Mot proposé"
              className={input}
            />
            <button type="submit" disabled={!word.trim()} className={button}>
              Proposer
            </button>
          </div>
        </form>
      )}

      {canGuess && (
        <form
          onSubmit={submitGuess}
          className="flex w-full flex-col gap-2 border-t border-zinc-800 pt-4"
        >
          <p className="text-sm text-zinc-300">
            {game.turnWordDone ? "Tu peux maintenant" : "Ou bien"} deviner le thème d'un joueur :
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {targets.map((p) => (
              <button
                key={p.playerId}
                type="button"
                onClick={() => setTarget(p.playerId)}
                aria-pressed={chosen === p.playerId}
                className={`rounded-xl border px-3 py-1.5 text-sm transition ${
                  chosen === p.playerId
                    ? "border-violet-500 bg-violet-900/40"
                    : "border-zinc-700 bg-zinc-950 hover:border-zinc-500"
                }`}
              >
                {name(p.playerId)}
              </button>
            ))}
          </div>
          {chosen && (
            <div className="flex gap-2">
              <input
                value={guess}
                onChange={(e) => setGuess(e.target.value)}
                maxLength={LISTE_LIMITS.guess}
                placeholder={`Le thème de ${name(chosen)}`}
                aria-label={`Thème de ${name(chosen)}`}
                className={input}
              />
              <button type="submit" disabled={!guess.trim()} className={button}>
                Deviner
              </button>
            </div>
          )}
        </form>
      )}

      {game.turnWordDone && (
        <button type="button" onClick={() => void send({ type: "pass" })} className={secondary}>
          Finir mon tour
        </button>
      )}
    </div>
  );
}

function JudgePanel({
  game,
  word,
  name,
  you,
  send,
}: {
  game: ListeSnapshot;
  word: ListeSnapshot["words"][number];
  name: Name;
  you: string;
  send: Send;
}) {
  const mine = word.answers.find((a) => a.playerId === you);
  const waiting = word.answers.filter((a) => !a.answered).map((a) => name(a.playerId));
  return (
    <div className="flex w-full flex-col items-center gap-3">
      <p className="text-zinc-400">{name(word.proposer)} propose :</p>
      <p className="text-3xl font-bold text-violet-100">« {word.word} »</p>
      {mine && !mine.answered ? (
        <>
          <p className="text-lg">
            Ce mot fait-il partie de ta liste{" "}
            <strong className="text-violet-200">({game.yourTheme})</strong> ?
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void send({ type: "judge", fits: true })}
              className="rounded-xl bg-emerald-700 px-6 py-2 font-semibold text-white transition hover:bg-emerald-600"
            >
              Oui
            </button>
            <button
              type="button"
              onClick={() => void send({ type: "judge", fits: false })}
              className="rounded-xl bg-red-700 px-6 py-2 font-semibold text-white transition hover:bg-red-600"
            >
              Non
            </button>
          </div>
        </>
      ) : (
        mine && (
          <p className="text-zinc-300">
            Tu as répondu{" "}
            <strong className={mine.fits ? "text-emerald-300" : "text-red-400"}>
              {mine.fits ? "oui" : "non"}
            </strong>
            .
          </p>
        )
      )}
      {waiting.length > 0 && (
        <p className="text-sm text-zinc-400">En attente de : {waiting.join(", ")}</p>
      )}
    </div>
  );
}

function ValidatePanel({
  guess,
  game,
  name,
  you,
  send,
}: {
  guess: ListeGuess;
  game: ListeSnapshot;
  name: Name;
  you: string;
  send: Send;
}) {
  if (guess.target !== you) {
    return (
      <div className="flex flex-col items-center gap-2">
        <p className="text-lg">
          <strong>{name(guess.guesser)}</strong> pense que le thème de{" "}
          <strong>{name(guess.target)}</strong> est :
        </p>
        <p className="text-2xl font-bold text-violet-100">« {guess.text} »</p>
        <p className="text-sm text-zinc-400">{name(guess.target)} vérifie…</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-3">
      <p className="text-lg">
        <strong>{name(guess.guesser)}</strong> pense que ton thème est :
      </p>
      <p className="text-2xl font-bold text-violet-100">« {guess.text} »</p>
      <p className="text-zinc-300">
        Ton thème : <strong className="text-violet-200">{game.yourTheme}</strong>. Est-ce bon ?
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => void send({ type: "validate", correct: true })}
          className="rounded-xl bg-emerald-700 px-6 py-2 font-semibold text-white transition hover:bg-emerald-600"
        >
          Oui, trouvé !
        </button>
        <button
          type="button"
          onClick={() => void send({ type: "validate", correct: false })}
          className="rounded-xl bg-zinc-700 px-6 py-2 font-semibold text-white transition hover:bg-zinc-600"
        >
          Non
        </button>
      </div>
    </div>
  );
}

export function GuessHistory({
  guesses,
  pending,
  name,
}: {
  guesses: ListeGuess[];
  /** La dernière proposition attend encore sa validation. */
  pending: boolean;
  name: Name;
}) {
  return (
    <section className="flex flex-col gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-3 text-sm">
      <h3 className="font-semibold text-zinc-300">Propositions de thèmes</h3>
      <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto">
        {[...guesses].reverse().map((g, i) => (
          <li key={i} className="text-zinc-300">
            {g.correct === true
              ? "✅"
              : g.correct === false
                ? "❌"
                : pending && i === 0
                  ? "⏳"
                  : "🚫"}{" "}
            <strong>{name(g.guesser)}</strong> → {name(g.target)} : « {g.text} »
            {g.auto && <span className="text-zinc-500"> (validé d'office)</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
