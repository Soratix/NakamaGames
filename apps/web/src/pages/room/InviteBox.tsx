import { useState } from "react";

/** Code du salon + boutons pour copier ou partager l'invitation. */
export function InviteBox({ code }: { code: string }) {
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const link = `${window.location.origin}/salon/${code}`;

  async function copy(what: "code" | "link") {
    try {
      await navigator.clipboard.writeText(what === "code" ? code : link);
      setCopied(what);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      window.prompt("Copie ceci :", what === "code" ? code : link);
    }
  }

  async function share() {
    try {
      await navigator.share({ title: "NakamaGames", text: "Rejoins mon salon !", url: link });
    } catch {
      // Partage annulé : rien à faire.
    }
  }

  const btn = "rounded-lg bg-zinc-800 px-3 py-1.5 text-sm font-medium transition hover:bg-zinc-700";

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
      <div>
        <h2 className="text-sm text-zinc-400">Code du salon</h2>
        <p className="font-mono text-3xl font-bold tracking-[0.3em] text-violet-300">{code}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void copy("code")} className={btn}>
          {copied === "code" ? "Code copié ✓" : "Copier le code"}
        </button>
        <button type="button" onClick={() => void copy("link")} className={btn}>
          {copied === "link" ? "Lien copié ✓" : "Copier le lien"}
        </button>
        {"share" in navigator && (
          <button type="button" onClick={() => void share()} className={btn}>
            Partager…
          </button>
        )}
      </div>
    </section>
  );
}
