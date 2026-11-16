import { useState, type DragEvent } from "react";
import type { QuizSortItem } from "@nakamagames/shared";
import type { RoomActions } from "../../realtime/roomActions";

/** Contenu d'un élément : image et/ou texte, dans un encadré. */
function ItemContent({ item }: { item: QuizSortItem }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3">
      {item.imageUrl && (
        <img
          src={item.imageUrl}
          alt={item.text ?? ""}
          draggable={false}
          className="h-16 w-20 shrink-0 rounded-lg bg-zinc-950 object-contain sm:h-20 sm:w-28"
        />
      )}
      {item.text && <span className="min-w-0 font-medium break-words">{item.text}</span>}
    </span>
  );
}

/**
 * Question de tri pendant le chrono : le joueur range les éléments (glisser-déposer ou ▲▼).
 * Chaque changement est envoyé au serveur ; l'ordre affiché à la fin du chrono est retenu.
 */
export function SortBoard({
  items,
  initialOrder,
  actions,
}: {
  items: QuizSortItem[];
  initialOrder: string[];
  actions: RoomActions;
}) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const [order, setOrder] = useState<string[]>(() =>
    initialOrder.length === items.length ? initialOrder : items.map((i) => i.id),
  );
  const [dragging, setDragging] = useState<string | null>(null);

  function apply(next: string[]) {
    setOrder(next);
    void actions.sort(next);
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= order.length || from === to) return;
    const next = [...order];
    const [id] = next.splice(from, 1);
    next.splice(to, 0, id!);
    apply(next);
  }

  function onDrop(e: DragEvent, target: number) {
    e.preventDefault();
    if (dragging) move(order.indexOf(dragging), target);
    setDragging(null);
  }

  return (
    <div className="flex flex-col gap-2">
      <ol className="flex flex-col gap-2">
        {order.map((id, n) => {
          const item = byId.get(id);
          if (!item) return null;
          return (
            <li
              key={id}
              draggable
              onDragStart={() => setDragging(id)}
              onDragEnd={() => setDragging(null)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => onDrop(e, n)}
              className={`flex items-center gap-3 rounded-xl border bg-zinc-900 p-2 transition ${
                dragging === id ? "border-violet-500 opacity-50" : "border-zinc-700"
              } cursor-grab active:cursor-grabbing`}
            >
              <span className="w-6 text-center font-mono text-lg font-bold text-violet-300">
                {n + 1}
              </span>
              <ItemContent item={item} />
              <span className="flex shrink-0 flex-col gap-1">
                <button
                  type="button"
                  disabled={n === 0}
                  onClick={() => move(n, n - 1)}
                  aria-label={`Monter ${item.text ?? `l'élément ${n + 1}`}`}
                  className="rounded-lg bg-zinc-800 px-3 py-1 hover:bg-zinc-700 disabled:opacity-30"
                >
                  ▲
                </button>
                <button
                  type="button"
                  disabled={n === order.length - 1}
                  onClick={() => move(n, n + 1)}
                  aria-label={`Descendre ${item.text ?? `l'élément ${n + 1}`}`}
                  className="rounded-lg bg-zinc-800 px-3 py-1 hover:bg-zinc-700 disabled:opacity-30"
                >
                  ▼
                </button>
              </span>
            </li>
          );
        })}
      </ol>
      <p className="text-center text-xs text-zinc-500">
        Range les éléments (glisser-déposer ou ▲▼). Ton ordre est retenu à la fin du chrono.
      </p>
    </div>
  );
}

/** Révélation d'une question de tri : bon ordre, détails, et tes éléments bien placés. */
export function SortReveal({
  answer,
  yourOrder,
  points,
}: {
  answer: QuizSortItem[];
  yourOrder: string[] | null;
  points: number | null;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-center text-sm text-zinc-400">
        Bon ordre — tu marques <strong className="text-emerald-300">+{points ?? 0}</strong>
      </p>
      <ol className="flex flex-col gap-2">
        {answer.map((item, n) => {
          const good = yourOrder?.[n] === item.id;
          return (
            <li
              key={item.id}
              className={`flex items-center gap-3 rounded-xl border p-2 ${
                good ? "border-emerald-600 bg-emerald-900/30" : "border-zinc-700 bg-zinc-900"
              }`}
            >
              <span className="w-6 text-center font-mono text-lg font-bold text-zinc-300">
                {n + 1}
              </span>
              <ItemContent item={item} />
              {item.detail && (
                <span className="shrink-0 rounded-lg bg-zinc-800 px-2 py-1 text-sm font-semibold text-amber-200">
                  {item.detail}
                </span>
              )}
              <span className={`w-5 text-center ${good ? "text-emerald-400" : "text-red-400"}`}>
                {good ? "✓" : "✗"}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
