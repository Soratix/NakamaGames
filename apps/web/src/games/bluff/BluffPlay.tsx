import { useState, type FormEvent } from "react";
import {
  BLUFF_LIMITS,
  type BluffOption,
  type BluffSnapshot,
  type GameAction,
  type RoomPlayer,
} from "@nakamagames/shared";
import { Avatar } from "../../components/Avatar";
import { errorMessage, type RoomActions } from "../../realtime/roomActions";
import { useCountdown } from "../../realtime/useCountdown";

const button =
  "rounded-xl bg-violet-600 px-4 py-2 font-semibold text-white transition hover:bg-violet-500 disabled:opacity-50";
const subtle =
  "rounded-lg px-2 py-1 text-xs text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-200";

type Names = (id: string) => string;

/** Écran de jeu : le mot, l'écriture des définitions, le vote, puis le résultat de la manche. */
export function BluffPlay({
  game,
  players,
  you,
  isHost,
  actions,
}: {
  game: BluffSnapshot;
  players: Map<string, RoomPlayer>;
  you: string;
  isHost: boolean;
  actions: RoomActions;
}) {
  const [confirmStop, setConfirmStop] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name: Names = (id) => players.get(id)?.displayName ?? "Joueur parti";

  async function send(payload: GameAction): Promise<boolean> {
    const res = await actions.play(payload);
    setError(res.ok ? null : errorMessage(res.error));
    return res.ok;
  }

  const skipLabel =
    game.phase === "write"
      ? "Passer au vote (hôte)"
      : game.phase === "vote"
        ? "Clore le vote (hôte)"
        : game.phase === "reveal"
          ? "Manche suivante (hôte)"
          : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between text-sm text-zinc-400">
        <span>
          Manche <strong className="text-zinc-100">{game.round}</strong> / {game.rounds}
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
            <button type="button" onClick={() => setConfirmStop(true)} className={subtle}>
              Arrêter la partie
            </button>
          ))}
      </div>

      <div className="flex flex-col items-center gap-1 rounded-2xl border border-violet-800/60 bg-violet-950/30 p-4 text-center">
        <span className="text-sm text-zinc-400">Que veut dire…</span>
        <span className="text-3xl font-bold break-words text-violet-100">{game.word}</span>
        {!game.playing && (
          <span className="text-sm text-zinc-400">
            👀 Tu regardes la partie : tu pourras jouer à la prochaine.
          </span>
        )}
      </div>

      <div className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-5 text-center">
        <Timer endsAt={game.endsAt} durationMs={game.durationMs} />
        {game.phase === "word" && <p className="text-lg">Prépare ton plus beau mensonge…</p>}

        {game.phase === "write" &&
          (game.playing ? (
            <WriteForm key={game.round} game={game} send={send} />
          ) : (
            <p className="text-lg">Les joueurs inventent leurs définitions…</p>
          ))}

        {game.phase === "vote" && <VotePanel game={game} you={you} send={send} />}

        {game.phase === "reveal" && <RoundReveal game={game} name={name} />}

        {isHost && skipLabel && (
          <button type="button" onClick={() => void send({ type: "skip" })} className={subtle}>
            {skipLabel}
          </button>
        )}
        {error && (
          <p role="alert" className="text-sm text-red-400">
            {error}
          </p>
        )}
      </div>

      <BluffScoreboard game={game} players={players} you={you} />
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

function WriteForm({
  game,
  send,
}: {
  game: BluffSnapshot;
  send: (payload: GameAction) => Promise<boolean>;
}) {
  const [text, setText] = useState(game.yourDefinition ?? "");
  const [know, setKnow] = useState(game.yourKnew);
  const [editing, setEditing] = useState(game.yourDefinition === null);
  const [sending, setSending] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    if (await send({ type: know ? "know" : "define", text })) setEditing(false);
    setSending(false);
  }

  if (!editing && game.yourDefinition !== null) {
    return (
      <div className="flex w-full max-w-lg flex-col items-center gap-2">
        <p className="text-sm text-zinc-400">
          {game.yourKnew
            ? "Tu connais ce mot, d'après toi il veut dire :"
            : "Ta fausse définition :"}
        </p>
        <p className="text-lg text-zinc-100">« {game.yourDefinition} »</p>
        <p className="text-sm text-zinc-400">En attente des autres joueurs…</p>
        <button type="button" onClick={() => setEditing(true)} className={subtle}>
          Modifier
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex w-full max-w-lg flex-col gap-3">
      <p className="text-lg font-semibold text-violet-200">
        {know ? "Écris sa vraie définition :" : "Invente une définition qui a l'air vraie :"}
      </p>
      <textarea
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }
        }}
        maxLength={BLUFF_LIMITS.definition}
        rows={3}
        placeholder="Ex. Petit outil de cordonnier servant à…"
        aria-label="Ta définition"
        className="w-full resize-none rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2 text-lg focus:border-violet-500 focus:outline-none"
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm text-zinc-300">
          <input
            type="checkbox"
            checked={know}
            onChange={(e) => setKnow(e.target.checked)}
            className="size-4 accent-violet-500"
          />
          Je connais ce mot (tu ne voteras pas)
        </label>
        <button type="submit" disabled={!text.trim() || sending} className={button}>
          Valider
        </button>
      </div>
    </form>
  );
}

function VotePanel({
  game,
  you,
  send,
}: {
  game: BluffSnapshot;
  you: string;
  send: (payload: GameAction) => Promise<boolean>;
}) {
  const me = game.players.find((p) => p.playerId === you);
  const canVote = game.playing && !game.yourKnew;
  const voters = game.players.filter((p) => !p.left && !p.knew);
  const voted = voters.filter((p) => p.voted).length;

  return (
    <div className="flex w-full flex-col items-center gap-3">
      <p className="text-lg font-semibold">
        {canVote
          ? "Quelle est la vraie définition ?"
          : me?.knew
            ? "Tu connais le mot : les autres votent…"
            : "Les joueurs votent…"}
      </p>
      <ul className="flex w-full flex-col gap-2">
        {game.options.map((o) => {
          const chosen = game.yourVote === o.id;
          return (
            <li key={o.id}>
              <button
                type="button"
                disabled={!canVote || o.mine}
                onClick={() => void send({ type: "vote", option: o.id })}
                aria-pressed={chosen}
                className={`w-full rounded-xl border px-4 py-3 text-left transition disabled:cursor-default ${
                  chosen
                    ? "border-violet-500 bg-violet-900/40"
                    : o.mine
                      ? "border-zinc-800 bg-zinc-950/60 text-zinc-400"
                      : "border-zinc-700 bg-zinc-950 enabled:hover:border-zinc-500"
                }`}
              >
                {o.text}
                {o.mine && <span className="ml-2 text-xs text-zinc-500">(ta définition)</span>}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-zinc-400">
        {voted} / {voters.length} vote(s)
        {game.yourVote && " · tu peux changer d'avis tant que tout le monde n'a pas voté"}
      </p>
    </div>
  );
}

function authorLabel(o: BluffOption, name: Names) {
  if (!o.author) return null;
  if (o.author.kind === "true") return "✅ La vraie définition";
  if (o.author.kind === "decoy") return "🎲 Définition de réserve";
  return `🎭 Inventée par ${name(o.author.playerId)}`;
}

/** Résultat de la manche : qui a écrit quoi, qui a voté pour quoi, points gagnés. */
export function RoundReveal({ game, name }: { game: BluffSnapshot; name: Names }) {
  const options = [...game.options].sort(
    (a, b) => Number(b.author?.kind === "true") - Number(a.author?.kind === "true"),
  );
  return (
    <div className="flex w-full flex-col gap-3 text-left">
      <ul className="flex flex-col gap-2">
        {options.map((o) => {
          const isTrue = o.author?.kind === "true";
          return (
            <li
              key={o.id}
              className={`rounded-xl border px-4 py-3 ${
                isTrue ? "border-emerald-600 bg-emerald-950/40" : "border-zinc-800 bg-zinc-950"
              }`}
            >
              <p className={isTrue ? "font-semibold text-emerald-100" : ""}>{o.text}</p>
              <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-zinc-400">
                <span>{authorLabel(o, name)}</span>
                {o.voters && o.voters.length > 0 && (
                  <span>Votes : {o.voters.map(name).join(", ")}</span>
                )}
              </p>
            </li>
          );
        })}
      </ul>
      {game.lastRound && game.lastRound.knowers.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm text-zinc-300">
          {game.lastRound.knowers.map((k) => (
            <li key={k.playerId}>
              🎓 {name(k.playerId)} connaissait le mot : « {k.text} »
            </li>
          ))}
        </ul>
      )}
      {game.lastRound && (
        <p className="flex flex-wrap justify-center gap-2 text-sm">
          {game.lastRound.points
            .filter((p) => p.points > 0)
            .map((p) => (
              <span key={p.playerId} className="rounded-lg bg-zinc-800 px-2 py-0.5">
                {name(p.playerId)} +{p.points}
              </span>
            ))}
        </p>
      )}
    </div>
  );
}

/** Classement des joueurs, avec leur avancement dans la phase en cours. */
export function BluffScoreboard({
  game,
  players,
  you,
}: {
  game: BluffSnapshot;
  players: Map<string, RoomPlayer>;
  you: string;
}) {
  const ranking = [...game.players].sort((a, b) => b.score - a.score);
  return (
    <ul className="flex flex-col gap-2">
      {ranking.map((p) => {
        const info = players.get(p.playerId);
        const name = info?.displayName ?? "Joueur parti";
        const status = p.left
          ? "a quitté la partie"
          : game.phase === "write"
            ? p.ready
              ? "✓ a écrit"
              : "écrit…"
            : game.phase === "vote"
              ? p.knew
                ? "🎓 connaît le mot"
                : p.voted
                  ? "✓ a voté"
                  : "vote…"
              : null;
        return (
          <li
            key={p.playerId}
            className={`flex items-center gap-3 rounded-xl border px-3 py-2 ${
              p.left ? "border-zinc-900 bg-zinc-950/60 opacity-60" : "border-zinc-800 bg-zinc-900"
            }`}
          >
            <Avatar name={name} url={info?.avatarUrl ?? null} size="size-8" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium">
                {name}
                {p.playerId === you && <span className="text-zinc-400"> (toi)</span>}
              </span>
              {(status || (info && !info.connected)) && (
                <span className="text-xs text-zinc-400">
                  {status}
                  {info && !info.connected && " · déconnecté"}
                </span>
              )}
            </span>
            <span className="font-mono text-lg font-semibold tabular-nums">{p.score}</span>
          </li>
        );
      })}
    </ul>
  );
}
