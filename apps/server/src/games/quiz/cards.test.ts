import { describe, expect, it } from "vitest";
import type { QuizCardRow, QuizCategoryRow } from "../../db/schema";
import { QuestionBank } from "./bank";
import { cardToQuestions, cleanAnswers, validateCard, validateCategory } from "./cards";

const personnage: QuizCategoryRow = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Personnage",
  kind: "image",
  prompts: [
    { id: "nom", text: "Comment s'appelle ce personnage ?" },
    { id: "oeuvre", text: "De quelle œuvre vient ce personnage ?" },
  ],
  createdAt: new Date(),
};

const card = (id: string, answers: Record<string, string[]>): QuizCardRow => ({
  id,
  categoryId: personnage.id,
  tagIds: ["manga"],
  image: "quiz/abcdefgh1234.webp",
  quote: null,
  credit: null,
  answers,
  createdAt: new Date(),
  updatedAt: new Date(),
});

describe("fiches", () => {
  it("génère une question par question type renseignée, avec la fiche complète en révélation", () => {
    const qs = cardToQuestions(
      card("deku", {
        nom: ["Izuku Midoriya", "Deku"],
        oeuvre: ["My Hero Academia", "MHA"],
      }),
      personnage,
    );
    expect(qs.map((q) => q.prompt)).toEqual([
      "Comment s'appelle ce personnage ?",
      "De quelle œuvre vient ce personnage ?",
    ]);
    expect(qs[1]).toMatchObject({
      answers: ["My Hero Academia", "MHA"],
      tags: ["manga"],
      image: "quiz/abcdefgh1234.webp",
      group: "deku",
      reveal: "Izuku Midoriya — My Hero Academia",
    });
  });

  it("ignore les questions types sans réponse", () => {
    const qs = cardToQuestions(card("x", { nom: ["Naruto Uzumaki"], oeuvre: [] }), personnage);
    expect(qs).toHaveLength(1);
    expect(qs[0]?.reveal).toBe("Naruto Uzumaki");
  });

  it("ne tire qu'une question par fiche dans une partie", () => {
    const cards = ["a", "b", "c"].map((id) =>
      card(id, { nom: [`Nom ${id}`], oeuvre: [`Œuvre ${id}`] }),
    );
    const bank = new QuestionBank(
      cards.flatMap((c) => cardToQuestions(c, personnage)),
      [{ id: "manga", name: "Manga" }],
    );
    expect(bank.size).toBe(6);
    // Dans les réglages : 3 questions jouables (une par fiche), pas 6.
    expect(bank.tags()).toEqual([{ id: "manga", name: "Manga", count: 3 }]);
    for (let i = 0; i < 20; i++) {
      const picked = bank.pick({ includeTags: [], excludeTags: [] }, 10, new Set());
      expect(picked).toHaveLength(3);
      expect(new Set(picked.map((q) => q.group)).size).toBe(3);
    }
  });

  it("nettoie et dédoublonne les réponses en gardant la première écriture", () => {
    expect(cleanAnswers(["  Son   Goku ", "son goku", "Sangoku", "!!", ""])).toEqual([
      "Son Goku",
      "Sangoku",
    ]);
  });

  it("valide une fiche : image obligatoire, au moins une réponse, questions types connues", () => {
    const base = {
      categoryId: personnage.id,
      tagIds: ["11111111-1111-4111-8111-111111111111"],
      image: "quiz/abcdefgh1234.webp",
      credit: "",
      answers: { nom: ["Goku"], inconnu: ["x"] },
    };
    // Un seul tag ; un tag inconnu est ignoré.
    const known = (id: string) => id === "11111111-1111-4111-8111-111111111111";
    const ok = validateCard(base, personnage, known);
    expect(ok).toEqual({
      ok: true,
      value: {
        ...base,
        tagIds: ["11111111-1111-4111-8111-111111111111"],
        quote: null,
        credit: null,
        answers: { nom: ["Goku"] },
      },
    });
    expect(
      validateCard(
        { ...base, tagIds: ["22222222-2222-4222-8222-222222222222"] },
        personnage,
        known,
      ),
    ).toMatchObject({
      ok: true,
      value: { tagIds: [] },
    });
    expect(
      validateCard(
        {
          ...base,
          tagIds: ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"],
        },
        personnage,
        known,
      ),
    ).toMatchObject({ ok: false });
    expect(validateCard({ ...base, image: "" }, personnage, known)).toMatchObject({ ok: false });
    expect(validateCard({ ...base, answers: { nom: [] } }, personnage, known)).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/au moins une/),
    });
    expect(validateCard(base, undefined, known)).toMatchObject({
      ok: false,
      reason: "catégorie inconnue",
    });
  });

  it("fiche texte (citation) : texte obligatoire, pas d'image, citation affichée en partie", () => {
    const citation: QuizCategoryRow = {
      ...personnage,
      id: "00000000-0000-4000-8000-000000000002",
      name: "Citation",
      kind: "text",
      prompts: [{ id: "auteur", text: "Qui a dit cette citation ?" }],
    };
    const raw = {
      categoryId: citation.id,
      tagIds: [],
      image: "quiz/abcdefgh1234.webp",
      quote: "  Je suis ton père.  ",
      answers: { auteur: ["Dark Vador", "Darth Vader"] },
    };
    const ok = validateCard(raw, citation, () => true);
    expect(ok).toMatchObject({ ok: true, value: { image: null, quote: "Je suis ton père." } });
    expect(validateCard({ ...raw, quote: "" }, citation, () => true)).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/texte/),
    });
    const [q] = cardToQuestions(
      { ...card("vador", { auteur: ["Dark Vador"] }), image: null, quote: "Je suis ton père." },
      citation,
    );
    expect(q).toMatchObject({ quote: "Je suis ton père.", image: null, reveal: "Dark Vador" });
  });

  it("valide une catégorie et garde les identifiants des questions types existantes", () => {
    const res = validateCategory({
      name: " Monument ",
      prompts: [{ id: "nom", text: "Quel est ce monument ?" }, { text: "Dans quelle ville ?" }],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.name).toBe("Monument");
    expect(res.value.prompts[0]).toEqual({ id: "nom", text: "Quel est ce monument ?" });
    expect(res.value.prompts[1]?.id).toMatch(/^[0-9a-f]{8}$/);
    expect(validateCategory({ name: "X", prompts: [] })).toMatchObject({ ok: false });
  });
});
