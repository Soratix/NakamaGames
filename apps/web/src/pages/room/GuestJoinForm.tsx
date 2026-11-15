import { useState, type FormEvent } from "react";
import { GUEST_NAME_MAX, GUEST_NAME_MIN, getGame, type RoomPreview } from "@nakamagames/shared";
import { DiscordLoginButton } from "../../components/DiscordLoginButton";

export const GUEST_NAME_KEY = "ng_guest_name";

/** Formulaire d'entrée d'un invité (sans compte Discord). */
export function GuestJoinForm({
  preview,
  onSubmit,
}: {
  preview: RoomPreview;
  onSubmit: (name: string) => void;
}) {
  const [name, setName] = useState(() => localStorage.getItem(GUEST_NAME_KEY) ?? "");
  const clean = name.replace(/\s+/g, " ").trim();
  const valid = clean.length >= GUEST_NAME_MIN && clean.length <= GUEST_NAME_MAX;
  const game = getGame(preview.gameId);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    localStorage.setItem(GUEST_NAME_KEY, clean);
    onSubmit(clean);
  }

  return (
    <div className="mx-auto flex max-w-md flex-col gap-6">
      <header>
        <h1 className="text-2xl font-bold">
          {game?.emoji} {game?.name} · salon de {preview.hostName}
        </h1>
        <p className="text-sm text-zinc-400">
          {preview.playerCount}/{preview.maxPlayers} joueurs
        </p>
      </header>

      <div className="flex flex-col items-start gap-2">
        <DiscordLoginButton />
        <p className="text-sm text-zinc-400">Recommandé : ton pseudo et ton avatar Discord.</p>
      </div>

      <form
        onSubmit={submit}
        className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-5"
      >
        <h2 className="font-semibold">Ou jouer en invité</h2>
        <p className="rounded-lg border border-amber-900/60 bg-amber-950/40 px-3 py-2 text-sm text-amber-200">
          En invité, certaines fonctionnalités sont indisponibles : pas d'amis, pas de statistiques,
          impossible de créer un salon. Ta place est liée à ce navigateur.
        </p>
        <label htmlFor="guest-name" className="text-sm text-zinc-300">
          Ton pseudo ({GUEST_NAME_MIN} à {GUEST_NAME_MAX} caractères)
        </label>
        <input
          id="guest-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={GUEST_NAME_MAX + 10}
          autoComplete="nickname"
          className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 focus:border-violet-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!valid}
          className="self-start rounded-lg bg-violet-600 px-4 py-2 font-semibold text-white transition hover:bg-violet-500 disabled:opacity-50"
        >
          Rejoindre en invité
        </button>
      </form>
    </div>
  );
}
