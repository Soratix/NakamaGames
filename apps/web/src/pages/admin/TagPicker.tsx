import { useState } from "react";
import { QUESTION_LIMITS, type AdminTag } from "@nakamagames/shared";
import { adminApi } from "../../api";

/**
 * Choix du tag d'une question ou d'une fiche (un seul) : clic sur une étiquette pour la choisir ;
 * « + nouveau tag » pour en créer un sans quitter le formulaire.
 */
export function TagPicker({
  tags,
  value,
  onChange,
  onTagCreated,
}: {
  tags: AdminTag[];
  value: string[];
  onChange: (ids: string[]) => void;
  /** Un tag vient d'être créé : la liste du parent doit être rafraîchie. */
  onTagCreated: (tag: AdminTag) => void;
}) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Un seul tag : choisir une étiquette remplace la précédente.
  function choose(id: string) {
    onChange(value.includes(id) ? [] : [id]);
  }

  async function create() {
    const clean = name.replace(/\s+/g, " ").trim();
    if (!clean) return;
    const existing = tags.find((t) => t.name.toLowerCase() === clean.toLowerCase());
    if (existing) {
      onChange([existing.id]);
      setName("");
      setCreating(false);
      return;
    }
    try {
      const tag = await adminApi.saveTag(null, clean);
      onTagCreated(tag);
      onChange([tag.id]);
      setName("");
      setCreating(false);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Tag">
        {tags.map((t) => {
          const active = value.includes(t.id);
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => choose(t.id)}
              className={`rounded-full border px-3 py-1 text-sm transition ${
                active
                  ? "border-violet-500 bg-violet-600/30 text-violet-100"
                  : "border-zinc-700 text-zinc-400 hover:border-zinc-500 hover:text-zinc-200"
              }`}
            >
              {active && "✓ "}
              {t.name}
            </button>
          );
        })}
        {!creating && (
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="rounded-full border border-dashed border-zinc-600 px-3 py-1 text-sm text-zinc-400 hover:border-zinc-400 hover:text-zinc-200"
          >
            + nouveau tag
          </button>
        )}
      </div>
      {creating && (
        // Pas de <form> imbriqué dans le formulaire parent : Entrée est gérée à la main.
        <div className="flex gap-2">
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault(); // ne soumet pas le formulaire parent
                void create();
              }
              if (e.key === "Escape") setCreating(false);
            }}
            maxLength={QUESTION_LIMITS.tag}
            placeholder="Nom du nouveau tag"
            aria-label="Nom du nouveau tag"
            className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-sm focus:border-violet-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void create()}
            className="rounded-lg bg-zinc-800 px-3 py-1.5 text-sm hover:bg-zinc-700"
          >
            Créer
          </button>
          <button
            type="button"
            onClick={() => setCreating(false)}
            className="rounded-lg px-2 text-sm text-zinc-400 hover:text-zinc-200"
          >
            Annuler
          </button>
        </div>
      )}
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}

/** Étiquettes en lecture seule (listes). */
export function TagBadges({ ids, tags }: { ids: string[]; tags: Map<string, string> }) {
  return (
    <>
      {ids.map((id) =>
        tags.has(id) ? (
          <span key={id} className="rounded bg-violet-900/50 px-1.5 py-0.5 text-violet-200">
            {tags.get(id)}
          </span>
        ) : null,
      )}
    </>
  );
}
