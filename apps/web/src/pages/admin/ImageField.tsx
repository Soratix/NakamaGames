import { useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import { adminApi } from "../../api";

/**
 * Image facultative de la question : clic, glisser-déposer ou coller (Ctrl+V).
 * L'image est envoyée tout de suite au serveur (conversion WebP + nom aléatoire).
 */
export function ImageField({
  image,
  url,
  onChange,
}: {
  image: string | null;
  url: string | null;
  onChange: (value: { image: string; url: string } | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  async function upload(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Ce fichier n'est pas une image.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await adminApi.uploadImage(file);
      onChange({ image: res.image, url: res.url });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    void upload(e.dataTransfer.files[0]);
  }

  function onPaste(e: ClipboardEvent) {
    const file = [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
    if (file) {
      e.preventDefault();
      void upload(file);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {image && url ? (
        <div className="flex items-start gap-3">
          <img
            src={url}
            alt="Image de la question"
            className="max-h-48 max-w-[16rem] rounded-lg border border-zinc-800 object-contain"
          />
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="rounded-lg bg-zinc-800 px-3 py-1.5 text-sm hover:bg-zinc-700"
            >
              Remplacer
            </button>
            <button
              type="button"
              onClick={() => onChange(null)}
              className="rounded-lg px-3 py-1.5 text-sm text-red-300 hover:bg-red-950"
            >
              Retirer l'image
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
          onPaste={onPaste}
          disabled={busy}
          className={`flex h-28 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed text-sm transition ${
            over ? "border-violet-400 bg-violet-950/40" : "border-zinc-700 hover:border-zinc-500"
          }`}
        >
          {busy ? (
            <span className="text-zinc-300">Envoi et conversion…</span>
          ) : (
            <>
              <span className="text-zinc-300">Choisir une image, la glisser ici ou la coller</span>
              <span className="text-xs text-zinc-500">
                JPEG, PNG, WebP, GIF ou AVIF · 10 Mo max · convertie en WebP 1280 px
              </span>
            </>
          )}
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          void upload(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}
