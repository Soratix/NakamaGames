import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { quizSpeedPoints, type QuizSettings, type QuizSnapshot } from "@nakamagames/shared";
import { RoomManager } from "../../rooms/manager";
import type { PlayerIdentity, Room } from "../../rooms/room";
import { QuestionBank, type QuizQuestion } from "./bank";
import { createQuizModule } from "./module";

const q = (n: number, answer: string, image: string | null = null): QuizQuestion => ({
  id: `q${n}`,
  tags: n % 2 ? ["geo"] : ["sci"],
  prompt: `Question ${n} ?`,
  answers: [answer],
  image,
  credit: null,
});

const player = (id: string, isGuest = false): PlayerIdentity => ({
  id,
  displayName: id.toUpperCase(),
  avatarUrl: null,
  isGuest,
});

describe("quizSpeedPoints", () => {
  it("donne 100 au premier, puis décroît jusqu'à 50 sur le temps restant", () => {
    expect(quizSpeedPoints(null, 20_000, 5_000)).toBe(100);
    // 1re bonne réponse à t=0 avec 20 s restantes : à mi-chemin (10 s) → 75
    expect(quizSpeedPoints(0, 20_000, 10_000)).toBe(75);
    // 1re bonne réponse à t=10 s (10 s restantes) : 5 s plus tard → 75, décroissance 2× plus rapide
    expect(quizSpeedPoints(10_000, 20_000, 15_000)).toBe(75);
    expect(quizSpeedPoints(0, 20_000, 20_000)).toBe(50);
    expect(quizSpeedPoints(0, 20_000, 99_000)).toBe(50);
  });
});

describe("partie de quiz", () => {
  let manager: RoomManager;
  let room: Room;
  let messages: string[];

  const snap = (id: string) => room.game!.snapshotFor(id) as QuizSnapshot;
  const answer = (id: string, text: string) => manager.gameAction(id, { type: "answer", text });

  beforeEach(() => {
    vi.useFakeTimers();
    messages = [];
    const bank = new QuestionBank(
      [q(1, "Canberra", "quiz/abcdefgh1234.webp"), q(2, "Au"), q(3, "Loire")],
      [
        { id: "geo", name: "Géo" },
        { id: "sci", name: "Sciences" },
      ],
    );
    manager = new RoomManager({
      games: new Map([
        [
          "quiz",
          createQuizModule({
            bank,
            mediaBaseUrl: "https://media.example/",
            timings: { countdownMs: 3000, revealMs: 5000 },
          }),
        ],
      ]),
      events: {
        changed: () => {},
        gameChanged: () => {},
        message: (_r, m) => messages.push(m.text),
      },
    });
    room = manager.create(player("host"), "quiz");
    manager.join(room.code, player("bob"));
    manager.updateGameSettings("host", { questionCount: 3, timePerQuestion: 20 });
  });

  afterEach(() => {
    manager.dispose();
    vi.useRealTimers();
  });

  it("refuse le lancement par un non-hôte, ou par un hôte invité", () => {
    expect(() => manager.startGame("bob")).toThrow("not_host");
    const r2 = manager.create(player("acc"), "quiz");
    manager.join(r2.code, player("guest", true));
    manager.leave("acc");
    expect(() => manager.startGame("guest")).toThrow("auth_required");
  });

  it("valide les réglages et refuse de les changer en cours de partie", () => {
    expect(() => manager.updateGameSettings("host", { questionCount: 999 })).toThrow("invalid");
    expect(() => manager.updateGameSettings("host", { pirate: true })).toThrow("invalid");
    manager.updateGameSettings("host", { includeTags: ["geo", "inconnu", "geo"] });
    expect((room.gameSettings as QuizSettings).includeTags).toEqual(["geo"]);
    // Exclure un tag inclus le retire des inclus (un tag n'est jamais les deux à la fois).
    manager.updateGameSettings("host", { excludeTags: ["geo"] });
    expect(room.gameSettings).toMatchObject({ includeTags: [], excludeTags: ["geo"] });
    manager.updateGameSettings("host", { excludeTags: [] });
    manager.startGame("host");
    expect(() => manager.updateGameSettings("host", { scoring: "fixed" })).toThrow("game_running");
  });

  it("déroule une partie complète avec le barème dégressif", () => {
    manager.startGame("host");
    expect(room.status).toBe("playing");
    expect(snap("host").phase).toBe("countdown");
    expect(snap("host").question).toBeNull();

    vi.advanceTimersByTime(3000);
    const s1 = snap("host");
    expect(s1.phase).toBe("question");
    expect(s1.answer).toBeNull(); // jamais la réponse pendant la question

    // Mauvaise réponse, puis bonne réponse rapide du premier joueur.
    const first = s1.question!.prompt === "Question 1 ?" ? "Canberra" : s1.question!.prompt;
    const goodAnswer = (prompt: string) =>
      ({ "Question 1 ?": "canbera", "Question 2 ?": "AU", "Question 3 ?": "la loire" })[prompt]!;
    expect(first).toBeTruthy();
    expect(answer("host", "Paris")).toEqual({ correct: false });
    vi.advanceTimersByTime(2000);
    expect(answer("host", goodAnswer(s1.question!.prompt))).toEqual({ correct: true, points: 100 });
    // Bob trouve 9 s plus tard : il restait 18 s après la 1re bonne réponse → 100 - 50 × 9/18 = 75
    vi.advanceTimersByTime(9000);
    expect(answer("bob", goodAnswer(s1.question!.prompt))).toEqual({ correct: true, points: 75 });

    // Tout le monde a trouvé : révélation immédiate, avec la réponse.
    const r1 = snap("bob");
    expect(r1.phase).toBe("reveal");
    expect(r1.answer).toBeTruthy();
    expect(r1.firstFoundBy).toBe("host");
    expect(r1.scores.map((s) => [s.playerId, s.score])).toEqual([
      ["host", 100],
      ["bob", 75],
    ]);

    // Questions 2 et 3 : personne ne trouve, fin du chrono puis révélation.
    vi.advanceTimersByTime(5000);
    expect(snap("host").phase).toBe("question");
    expect(snap("host").index).toBe(1);
    vi.advanceTimersByTime(20_000);
    expect(snap("host").phase).toBe("reveal");
    vi.advanceTimersByTime(5000 + 20_000 + 5000);

    const end = snap("host");
    expect(end.phase).toBe("results");
    expect(room.status).toBe("lobby");
    expect(room.game!.running).toBe(false);
    expect(messages).toContain("Partie terminée !");
  });

  it("bloque les spoilers dans le chat uniquement pendant une question", () => {
    manager.startGame("host");
    vi.advanceTimersByTime(3000);
    const prompt = snap("host").question!.prompt;
    const ans = { "Question 1 ?": "Canberra", "Question 2 ?": "Au", "Question 3 ?": "Loire" }[
      prompt
    ]!;
    expect(manager.allowChat(room, "bob", `c'est ${ans} !`)).toBe(false);
    expect(manager.allowChat(room, "bob", "aucune idée")).toBe(true);
  });

  it("affiche les mauvaises propositions seulement si l'option est activée", () => {
    manager.updateGameSettings("host", { showGuesses: true });
    manager.startGame("host");
    vi.advanceTimersByTime(3000);
    answer("bob", "Sydney");
    expect(snap("host").guesses).toMatchObject([{ playerId: "bob", text: "Sydney" }]);
  });

  it("un joueur qui arrive en cours de partie démarre à 0 point", () => {
    manager.startGame("host");
    vi.advanceTimersByTime(3000);
    manager.join(room.code, player("late"));
    expect(snap("late").scores.find((s) => s.playerId === "late")?.score).toBe(0);
  });

  it("l'hôte peut arrêter la partie", () => {
    manager.startGame("host");
    manager.stopGame("host");
    expect(room.game).toBeNull();
    expect(room.status).toBe("lobby");
    expect(() => manager.gameAction("bob", { type: "answer", text: "x" })).toThrow("no_game");
  });

  it("construit l'URL de l'image depuis le serveur de médias", () => {
    manager.startGame("host");
    vi.advanceTimersByTime(3000);
    const urls: (string | null)[] = [];
    for (let i = 0; i < 3; i++) {
      urls.push(snap("host").question!.imageUrl);
      vi.advanceTimersByTime(20_000 + 5000);
    }
    expect(urls).toContain("https://media.example/quiz/abcdefgh1234.webp");
  });
});
