import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QuizSnapshot } from "@nakamagames/shared";
import { validateEstimate } from "../../admin/estimate-routes";
import { RoomManager } from "../../rooms/manager";
import type { PlayerIdentity, Room } from "../../rooms/room";
import { QuestionBank, type QuizQuestion } from "./bank";
import { createQuizModule } from "./module";

const player = (id: string): PlayerIdentity => ({
  id,
  displayName: id,
  avatarUrl: null,
  isGuest: false,
});

const marches: QuizQuestion = {
  id: "estimate:1",
  kind: "estimate",
  tags: [],
  prompt: "Combien de marches compte la tour Eiffel ?",
  answers: [],
  image: null,
  credit: null,
  estimate: {
    answer: 1665,
    mode: "percent",
    tolerance: 40,
    unit: "marches",
    detail: "Jusqu'au sommet",
  },
};

describe("question d'estimation en partie", () => {
  let manager: RoomManager;
  let room: Room;
  const snap = (id: string) => room.game!.snapshotFor(id) as QuizSnapshot;
  const score = (s: QuizSnapshot, id: string) => s.scores.find((x) => x.playerId === id)!;

  beforeEach(() => {
    vi.useFakeTimers();
    const bank = new QuestionBank([marches], []);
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

  it("montre la question et l'unité, jamais la réponse avant la révélation", () => {
    const s = snap("host");
    expect(s.phase).toBe("question");
    expect(s.question).toMatchObject({ kind: "estimate", unit: "marches", items: null });
    expect(s.answer).toBeNull();
    expect(s.estimateReveal).toBeNull();
    expect(s.yourEstimate).toBeNull();
    expect(JSON.stringify(s)).not.toContain("1665");
  });

  it("une proposition par joueur, verrouillée, cachée aux autres jusqu'à la révélation", () => {
    expect(manager.gameAction("bob", { type: "estimate", text: "1 500" })).toEqual({
      correct: false,
      value: 1500,
    });
    // Seconde proposition ignorée : la première reste.
    expect(manager.gameAction("bob", { type: "estimate", text: "1665" })).toEqual({
      correct: false,
      value: 1500,
    });
    expect(snap("bob").yourEstimate).toBe(1500);
    const forEve = snap("eve");
    expect(forEve.yourEstimate).toBeNull();
    expect(JSON.stringify(forEve)).not.toContain("1500");
    // Les autres voient qu'il a répondu, sans les points.
    expect(score(forEve, "bob")).toMatchObject({ found: true, points: null, score: 0 });
    expect(score(forEve, "eve")).toMatchObject({ found: false, points: null });
  });

  it("révèle dès que tout le monde a répondu, points selon l'écart, sans rapidité", () => {
    manager.gameAction("host", { type: "estimate", text: "1665" }); // exact
    manager.gameAction("bob", { type: "estimate", text: "2 000 marches" }); // +20 %
    expect(snap("host").phase).toBe("question");
    manager.gameAction("eve", { type: "estimate", text: "5k" }); // bien au-delà de ±40 %

    const r = snap("host");
    expect(r.phase).toBe("reveal");
    expect(score(r, "host").points).toBe(100);
    expect(score(r, "bob").points).toBe(75);
    expect(score(r, "eve").points).toBe(0);
    expect(r.estimateReveal).toMatchObject({
      value: 1665,
      unit: "marches",
      mode: "percent",
      tolerance: 40,
      detail: "Jusqu'au sommet",
    });
    expect(r.estimateReveal!.guesses.map((g) => [g.playerId, g.value, g.points])).toEqual([
      ["host", 1665, 100],
      ["bob", 2000, 75],
      ["eve", 5000, 0],
    ]);
    expect(r.answer).toBeNull();
  });

  it("à la fin du chrono, seuls ceux qui ont proposé marquent", () => {
    manager.gameAction("bob", { type: "estimate", text: "1700" });
    vi.advanceTimersByTime(20_000);
    const r = snap("eve");
    expect(r.phase).toBe("reveal");
    expect(score(r, "bob").points).toBeGreaterThan(95);
    expect(score(r, "eve")).toMatchObject({ found: false, points: null, score: 0 });
    expect(r.estimateReveal!.guesses).toHaveLength(1);
  });

  it("refuse un texte qui n'est pas un nombre et les autres types d'action", () => {
    expect(() => manager.gameAction("bob", { type: "estimate", text: "beaucoup" })).toThrow(
      "invalid",
    );
    expect(() => manager.gameAction("bob", { type: "answer", text: "1665" })).toThrow("invalid");
    expect(() => manager.gameAction("bob", { type: "sort", order: [] })).toThrow("invalid");
    expect(snap("bob").yourEstimate).toBeNull();
  });

  it("le chat n'est pas filtré pendant une estimation", () => {
    expect(manager.allowChat(room, "bob", "je dirais 1665")).toBe(true);
  });
});

describe("validateEstimate", () => {
  const ok = (raw: unknown) => validateEstimate(raw, () => true);
  const base = {
    tagIds: [],
    prompt: "En quelle année la tour Eiffel a-t-elle été inaugurée ?",
    answer: 1889,
    unit: " ",
    mode: "absolute",
    tolerance: 20,
    detail: "",
    image: null,
    credit: null,
  };

  it("accepte une question complète et vide les champs facultatifs blancs", () => {
    expect(ok(base)).toEqual({
      ok: true,
      value: { ...base, unit: null, detail: null },
    });
  });

  it("refuse une tolérance nulle ou hors bornes, et le % quand la réponse vaut 0", () => {
    expect(ok({ ...base, tolerance: 0 })).toMatchObject({ ok: false });
    expect(ok({ ...base, mode: "percent", tolerance: 5000 })).toMatchObject({ ok: false });
    expect(ok({ ...base, mode: "percent", answer: 0, tolerance: 50 })).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/unités/),
    });
    expect(ok({ ...base, answer: "1889" })).toMatchObject({ ok: false });
    expect(ok({ ...base, mode: "relatif" })).toMatchObject({ ok: false });
  });

  it("ne garde que les tags connus", () => {
    const tag = "11111111-1111-4111-8111-111111111111";
    const res = validateEstimate({ ...base, tagIds: [tag] }, () => false);
    expect(res).toMatchObject({ ok: true, value: { tagIds: [] } });
  });
});
