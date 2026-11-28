import { useState, type FormEvent } from "react";
import {
  UNDERCOVER_LIMITS,
  type GameAction,
  type RoomPlayer,
  type UndercoverSnapshot,
  type UndercoverVoteResult,
} from "@nakamagames/shared";
import { Avatar } from "../../components/Avatar";
import { errorMessage, type RoomActions } from "../../realtime/roomActions";
import { useCountdown } from "../../realtime/useCountdown";
import { RoleBadge, UndercoverBoard } from "./UndercoverBoard";

const button =
  "rounded-xl bg-violet-600 px-4 py-2 font-semibold text-white transition hover:bg-violet-500 disabled:opacity-50";
const input =
  "min-w-0 flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2 text-lg focus:border-violet-500 focus:outline-none";

/** Écran de jeu : mot du joueur, indices chacun son tour, vote, résultat du vote. */
export function UndercoverPlay({
  game,
  players,
  you,
  isHost,
  actions,
}: {
  game: UndercoverSnapshot;
  players: Map<string, RoomPlayer>;
  you: string;
  isHost: boolean;
  actions: RoomActions;
}) {
  const [confirmStop, setConfirmStop] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = (id: string | null) => (id ? (players.get(id)?.displayName ?? "?") : "?");
  const me = game.players.find((p) => p.playerId === you);
  const playing = !!me;
  const alive = me?.alive ?? false;

  async function send(payload: GameAction): Promise<boolean> {
    const res = await actions.play(payload);
    setError(res.ok ? null : errorMessage(res.error));
    return res.ok;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between text-sm text-zinc-400">
        <span>
          Vote <strong className="text-zinc-100">{game.cycle}</strong>
          {game.phase === "clues" && (
            <>
              {" "}
              · tour d'indices {game.round} / {game.cluesPerVote}
            </>
          )}
          {" · "}
          {game.impostorCount} imposteur{game.impostorCount > 1 ? "s" : ""}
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

      <WordCard game={game} playing={playing} alive={alive} />

      <div className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-5 text-center">
        <Timer endsAt={game.endsAt} durationMs={game.durationMs} />
        {game.phase === "word" && (
          <p className="text-lg">Mémorise ton mot, les indices vont commencer…</p>
        )}

        {game.phase === "clues" &&
          (game.turnPlayerId === you ? (
            <ClueForm
              key={`${game.cycle}-${game.round}`}
              onSend={(text) => send({ type: "clue", text })}
            />
          ) : (
            <p className="text-lg">
              Au tour de <strong>{name(game.turnPlayerId)}</strong> de donner son indice…
            </p>
          ))}

        {game.phase === "vote" && (
          <VotePanel game={game} players={players} you={you} alive={alive} send={send} />
        )}

        {(game.phase === "elimination" || game.phase === "guess") && game.lastVote && (
          <VoteOutcome vote={game.lastVote} name={name} />
        )}

        {game.phase === "guess" &&
          (game.guesser === you ? (
            <GuessForm onSend={(text) => send({ type: "guess", text })} />
          ) : (
            <p className="text-zinc-300">
              <strong>{name(game.guesser)}</strong> a une dernière chance : s'il ou elle devine le
              mot des civils, les imposteurs gagnent !
            </p>
          ))}
        {game.phase === "elimination" && game.guess && (
          <p className="text-zinc-300">
            Dernière chance ratée : « {game.guess.text} » n'est pas le mot des civils.
          </p>
        )}

        {isHost && (game.phase === "clues" || game.phase === "vote") && (
          <button
            type="button"
            onClick={() => void send({ type: "skip" })}
            className="rounded-lg px-2 py-1 text-xs text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-200"
          >
            {game.phase === "clues" ? "Passer ce tour (hôte)" : "Clore le vote maintenant (hôte)"}
          </button>
        )}
        {error && (
          <p role="alert" className="text-sm text-red-400">
            {error}
          </p>
        )}
      </div>

      <UndercoverBoard game={game} players={players} you={you} />
    </div>
  );
}

function Timer({ endsAt, durationMs }: { endsAt: number | null; durationMs: number }) {
  const remaining = useCountdown(endsAt ?? 0);
  if (endsAt === null || durationMs <= 0) return null;
  const seconds = Math.ceil(remaining / 1000);
  return (
    <div className="flex w-full flex-col items-center gap-1">
      <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800" aria-hidden>
        <div
          className={`h-full rounded-full transition-[width] duration-100 ease-linear ${
            seconds <= 5 ? "bg-red-500" : "bg-violet-500"
          }`}
          style={{ width: `${Math.max(0, Math.min(1, remaining / durationMs)) * 100}%` }}
        />
      </div>
      <span className="font-mono text-xs text-zinc-400 tabular-nums">{seconds} s</span>
    </div>
  );
}

function WordCard({
  game,
  playing,
  alive,
}: {
  game: UndercoverSnapshot;
  playing: boolean;
  alive: boolean;
}) {
  if (!playing) {
    return (
      <p className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-center text-zinc-300">
        👀 Tu regardes la partie : tu pourras jouer à la prochaine.
      </p>
    );
  }
  return (
    <div className="flex flex-col items-center gap-1 rounded-2xl border border-violet-800/60 bg-violet-950/30 p-4 text-center">
      <span className="text-sm text-zinc-400">Ton mot</span>
      <span className="text-3xl font-bold text-violet-100">{game.yourWord}</span>
      {game.yourRole && <RoleBadge role={game.yourRole} />}
      {!game.yourRole && (
        <span className="text-xs text-zinc-400">
          Civil ou imposteur ? À toi de le deviner d'après les indices des autres.
        </span>
      )}
      {!alive && <span className="text-sm text-amber-300">Tu as été éliminé.</span>}
    </div>
  );
}

function ClueForm({ onSend }: { onSend: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    if (await onSend(text)) setText("");
    setSending(false);
  }

  return (
    <form onSubmit={submit} className="flex w-full max-w-md flex-col gap-2">
      <p className="text-lg font-semibold text-violet-200">À toi ! Donne un indice sur ton mot :</p>
      <div className="flex gap-2">
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={UNDERCOVER_LIMITS.clue}
          placeholder="Un mot ou une courte phrase"
          aria-label="Ton indice"
          className={input}
        />
        <button type="submit" disabled={!text.trim() || sending} className={button}>
          Envoyer
        </button>
      </div>
    </form>
  );
}

function GuessForm({ onSend }: { onSend: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (text.trim()) await onSend(text);
  }

  return (
    <form onSubmit={submit} className="flex w-full max-w-md flex-col gap-2">
      <p className="font-semibold text-violet-200">
        Démasqué ! Dernière chance : quel est le mot des civils ?
      </p>
      <div className="flex gap-2">
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={UNDERCOVER_LIMITS.word}
          aria-label="Mot des civils"
          className={input}
        />
        <button type="submit" disabled={!text.trim()} className={button}>
          Proposer
        </button>
      </div>
    </form>
  );
}

function VotePanel({
  game,
  players,
  you,
  alive,
  send,
}: {
  game: UndercoverSnapshot;
  players: Map<string, RoomPlayer>;
  you: string;
  alive: boolean;
  send: (payload: GameAction) => Promise<boolean>;
}) {
  const voters = game.players.filter((p) => p.alive).length;
  const revote = game.candidates.length < voters;
  return (
    <div className="flex w-full flex-col items-center gap-3">
      <p className="text-lg font-semibold">
        {revote ? "Nouveau vote entre les ex æquo !" : "Qui est l'imposteur ?"}
      </p>
      {alive ? (
        <div className="flex flex-wrap justify-center gap-2">
          {game.candidates
            .filter((id) => id !== you)
            .map((id) => {
              const p = players.get(id);
              const chosen = game.yourVote === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => void send({ type: "vote", target: id })}
                  aria-pressed={chosen}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 transition ${
                    chosen
                      ? "border-red-500 bg-red-900/40"
                      : "border-zinc-700 bg-zinc-950 hover:border-zinc-500"
                  }`}
                >
                  <Avatar name={p?.displayName ?? "?"} url={p?.avatarUrl ?? null} size="size-7" />
                  <span className="font-medium">{p?.displayName ?? "?"}</span>
                  {game.voted.includes(id) && <span title="A voté">✓</span>}
                </button>
              );
            })}
        </div>
      ) : (
        <p className="text-zinc-400">Les joueurs encore en jeu votent…</p>
      )}
      <p className="text-sm text-zinc-400">
        {game.voted.length} / {voters} vote(s)
        {game.yourVote && " · tu peux changer d'avis tant que tout le monde n'a pas voté"}
      </p>
    </div>
  );
}

export function VoteOutcome({
  vote,
  name,
}: {
  vote: UndercoverVoteResult;
  name: (id: string) => string;
}) {
  return (
    <div className="flex flex-col items-center gap-2">
      <p className="text-xl font-bold">
        {vote.revote
          ? "Égalité ! On revote entre les ex æquo."
          : vote.eliminated
            ? `${name(vote.eliminated)} est éliminé${vote.random ? " (tirage au sort)" : ""}.`
            : "Égalité : personne n'est éliminé."}
      </p>
      {vote.eliminated && vote.role && (
        <p className="flex items-center gap-2">
          C'était <RoleBadge role={vote.role} />
        </p>
      )}
      <ul className="flex flex-wrap justify-center gap-2 text-sm text-zinc-300">
        {vote.tally
          .filter((t) => t.votes > 0)
          .map((t) => (
            <li key={t.playerId} className="rounded-lg bg-zinc-800 px-2 py-0.5">
              {name(t.playerId)} : {t.votes} voix
            </li>
          ))}
      </ul>
    </div>
  );
}
