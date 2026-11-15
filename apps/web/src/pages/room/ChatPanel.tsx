import { useEffect, useRef, useState, type FormEvent } from "react";
import { CHAT_MESSAGE_MAX, type ChatMessage } from "@nakamagames/shared";

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

export function ChatPanel({
  messages,
  you,
  onSend,
}: {
  messages: ChatMessage[];
  you: string;
  onSend: (text: string) => Promise<string | null>;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLOListElement>(null);

  // Défile automatiquement vers le dernier message.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    const err = await onSend(value);
    setError(err);
    if (!err) setText("");
  }

  return (
    <section className="flex h-80 flex-col rounded-2xl border border-zinc-800 bg-zinc-900 lg:h-[28rem]">
      <h2 className="border-b border-zinc-800 px-4 py-2 font-semibold">Chat</h2>
      <ol
        ref={listRef}
        className="flex-1 space-y-1 overflow-y-auto px-4 py-2 text-sm"
        aria-live="polite"
      >
        {messages.map((m) =>
          m.kind === "system" ? (
            <li key={m.id} className="text-xs text-zinc-500 italic">
              {m.text}
            </li>
          ) : (
            <li key={m.id} className="break-words">
              <span className="mr-1 text-xs text-zinc-500">{timeFormat.format(m.at)}</span>
              <span
                className={m.playerId === you ? "font-semibold text-violet-300" : "font-semibold"}
              >
                {m.displayName}
              </span>{" "}
              <span className="text-zinc-200">{m.text}</span>
            </li>
          ),
        )}
      </ol>
      <form onSubmit={submit} className="flex gap-2 border-t border-zinc-800 p-2">
        <label htmlFor="chat-input" className="sr-only">
          Message
        </label>
        <input
          id="chat-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={CHAT_MESSAGE_MAX}
          placeholder="Écris un message…"
          autoComplete="off"
          className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
        />
        <button
          type="submit"
          className="rounded-lg bg-violet-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-violet-500"
        >
          Envoyer
        </button>
      </form>
      {error && (
        <p role="alert" className="px-4 pb-2 text-xs text-red-400">
          {error}
        </p>
      )}
    </section>
  );
}
