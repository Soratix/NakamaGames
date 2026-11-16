import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { quizSortPoints, type QuizSnapshot } from "@nakamagames/shared";
import { validateSort } from "../../admin/cards-routes";
import { RoomManager } from "../../rooms/manager";
import type { PlayerIdentity, Room } from "../../rooms/room";
import { QuestionBank } from "./bank";
import { createQuizModule } from "./module";

const player = (id: string): PlayerIdentity => ({
  id,
  displayName: id,
  avatarUrl: null,
  isGuest: false,
});

// Inventions de la plus ancienne à la plus récente (ordre correct).
const items = [
  { id: "crayon", text: "Crayon", image: null, detail: "1565" },
  { id: "radio", text: "Radio", image: null, detail: "1895" },
  { id: "voiture", text: "Voiture", image: null, detail: "1886" },
  { id: "tele", text: "Télévision", image: "quiz/abcdefgh1234.webp", detail: "1926" },
];
// (radio et voiture volontairement dans un ordre quelconque : seul l'ordre enregistré compte)

describe("quizSortPoints", () => {
  it("points proportionnels aux éléments bien placés", () => {
    const correct = ["a", "b", "c", "d"];
    expect(quizSortPoints(["a", "b", "c", "d"], correct)).toBe(100);
    expect(quizSortPoints(["a", "b", "d", "c"], correct)).toBe(50);
    expect(quizSortPoints(["d", "c", "b", "a"], correct)).toBe(0);
    expect(quizSortPoints(["a", "c", "b"], ["a", "b", "c"])).toBe(33);
  });
});

describe("question de tri en partie", () => {
  let manager: RoomManager;
  let room: Room;
  const snap = (id: string) => room.game!.snapshotFor(id) as QuizSnapshot;

  beforeEach(() => {
    vi.useFakeTimers();
    const bank = new QuestionBank(
      [
        {
          id: "sort:1",
          kind: "sort",
          tags: [],
          prompt: "Classe ces inventions de la plus ancienne à la plus récente",
          answers: [],
          image: null,
          credit: null,
          sortItems: items,
        },
      ],
      [],
    );
    manager = new RoomManager({
      games: new Map([
        [
          "quiz",
          createQuizModule({
            bank,
            mediaBaseUrl: "https://m",
            timings: { countdownMs: 1000, revealMs: 5000 },
          }),
        ],
      ]),
    });
    room = manager.create(player("host"), "quiz");
    manager.join(room.code, player("bob"));
    manager.join(room.code, player("eve"));
    manager.updateGameSettings("host", { questionCount: 3, timePerQuestion: 20 });
    manager.startGame("host");
    vi.advanceTimersByTime(1000);
  });

  afterEach(() => {
    manager.dispose();
    vi.useRealTimers();
  });

  it("mélange les éléments, sans dévoiler les détails ni le bon ordre", () => {
    const s = snap("host");
    expect(s.question?.kind).toBe("sort");
    const shown = s.question!.items!;
    expect(shown.map((i) => i.id).sort()).toEqual(items.map((i) => i.id).sort());
    expect(shown.map((i) => i.id)).not.toEqual(items.map((i) => i.id));
    expect(shown.some((i) => "detail" in i)).toBe(false);
    expect(shown.find((i) => i.id === "tele")?.imageUrl).toBe("https://m/quiz/abcdefgh1234.webp");
    expect(s.sortAnswer).toBeNull();
    expect(s.yourOrder).toEqual(shown.map((i) => i.id));
  });

  it("retient l'ordre de chacun à la fin du chrono, points partiels sans rapidité", () => {
    const ids = items.map((i) => i.id);
    // host : tout juste ; bob : 2 bien placés ; eve ne touche à rien (ordre de départ).
    expect(manager.gameAction("host", { type: "sort", order: ids })).toEqual({ correct: false });
    manager.gameAction("bob", { type: "sort", order: ["crayon", "radio", "tele", "voiture"] });
    const start = snap("eve").yourOrder!;

    // Pas de révélation anticipée : on attend la fin du chrono.
    vi.advanceTimersByTime(19_000);
    expect(snap("host").phase).toBe("question");
    vi.advanceTimersByTime(1000);

    const r = snap("host");
    expect(r.phase).toBe("reveal");
    expect(r.sortAnswer?.map((i) => [i.id, i.detail])).toEqual(items.map((i) => [i.id, i.detail]));
    const points = (id: string) => r.scores.find((s) => s.playerId === id)?.points;
    expect(points("host")).toBe(100);
    expect(points("bob")).toBe(50);
    expect(points("eve")).toBe(quizSortPoints(start, ids));
    expect(snap("bob").yourOrder).toEqual(["crayon", "radio", "tele", "voiture"]);
  });

  it("refuse un ordre qui n'est pas une permutation des éléments, et les réponses tapées", () => {
    expect(() => manager.gameAction("bob", { type: "sort", order: ["crayon", "radio"] })).toThrow(
      "invalid",
    );
    expect(() =>
      manager.gameAction("bob", { type: "sort", order: ["crayon", "radio", "voiture", "pirate"] }),
    ).toThrow("invalid");
    expect(() => manager.gameAction("bob", { type: "answer", text: "radio" })).toThrow("invalid");
  });

  it("le chat n'est pas filtré pendant une question de tri", () => {
    expect(manager.allowChat(room, "bob", "radio avant voiture ?")).toBe(true);
  });
});

describe("validateSort", () => {
  const ok = (raw: unknown) => validateSort(raw, () => true);
  const base = {
    tagIds: [],
    prompt: "Classe du plus petit au plus grand",
    items: [
      { text: "Fourmi" },
      { image: "quiz/abcdefgh1234.webp" },
      { text: "Baleine", detail: "30 m" },
    ],
  };

  it("accepte 3 à 6 éléments, chacun texte et/ou image, et leur donne un identifiant", () => {
    const res = ok(base);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.items.map((i) => [i.text, i.image, i.detail])).toEqual([
      ["Fourmi", null, null],
      [null, "quiz/abcdefgh1234.webp", null],
      ["Baleine", null, "30 m"],
    ]);
    expect(new Set(res.value.items.map((i) => i.id)).size).toBe(3);
  });

  it("refuse moins de 3 éléments, plus de 6, ou un élément vide", () => {
    expect(ok({ ...base, items: base.items.slice(0, 2) })).toMatchObject({ ok: false });
    expect(ok({ ...base, items: Array(7).fill({ text: "x" }) })).toMatchObject({ ok: false });
    expect(ok({ ...base, items: [...base.items, { text: "  " }] })).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/élément 4/),
    });
  });
});
