import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  CARD_LIMITS,
  QUESTION_LIMITS,
  normalizeAnswer,
  type CardInput,
  type CategoryInput,
  type CategoryPrompt,
} from "@nakamagames/shared";
import type { QuizCardRow, QuizCategoryRow } from "../../db/schema";
import type { QuizQuestion } from "./bank";

// Fiches : une image + les réponses de chaque « question type » de sa catégorie.
// Chaque fiche génère une question par question type renseignée.

/** Catégories créées au premier démarrage (modifiables ensuite depuis l'administration). */
export const DEFAULT_CATEGORIES: Array<{ name: string; prompts: CategoryPrompt[] }> = [
  {
    name: "Personnage",
    prompts: [
      { id: "nom", text: "Comment s'appelle ce personnage ?" },
      { id: "oeuvre", text: "De quelle œuvre vient ce personnage ?" },
    ],
  },
  {
    name: "Lieu / monument",
    prompts: [
      { id: "nom", text: "Quel est ce lieu ?" },
      { id: "pays", text: "Dans quel pays se trouve ce lieu ?" },
    ],
  },
  { name: "Affiche", prompts: [{ id: "titre", text: "Quel est ce film ou cette série ?" }] },
  { name: "Drapeau", prompts: [{ id: "pays", text: "De quel pays est ce drapeau ?" }] },
  { name: "Logo", prompts: [{ id: "marque", text: "Quelle est cette marque ?" }] },
];

const IMAGE_PATH = /^quiz\/[A-Za-z0-9_-]{8,64}\.webp$/;

/** Réponses nettoyées et dédoublonnées (en gardant la première écriture). */
export function cleanAnswers(list: readonly string[]): string[] {
  const out: string[] = [];
  for (const raw of list) {
    const a = raw.replace(/\s+/g, " ").trim().slice(0, QUESTION_LIMITS.answer);
    if (!normalizeAnswer(a)) continue;
    if (out.some((b) => normalizeAnswer(b) === normalizeAnswer(a))) continue;
    out.push(a);
  }
  return out.slice(0, QUESTION_LIMITS.answers);
}

const CategorySchema = z.object({
  name: z
    .string({ error: "nom manquant" })
    .trim()
    .min(1, "nom manquant")
    .max(CARD_LIMITS.categoryName, "nom trop long"),
  prompts: z
    .array(
      z.object({
        id: z
          .string()
          .regex(/^[a-z0-9-]{1,32}$/)
          .optional(),
        text: z.string().trim().min(3, "question type vide").max(QUESTION_LIMITS.prompt),
      }),
      { error: "questions types manquantes" },
    )
    .min(1, "au moins une question type")
    .max(CARD_LIMITS.prompts, `${CARD_LIMITS.prompts} questions types maximum`),
});

export function validateCategory(
  raw: unknown,
):
  { ok: true; value: { name: string; prompts: CategoryPrompt[] } } | { ok: false; reason: string } {
  const parsed = CategorySchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, reason: parsed.error.issues.map((i) => i.message).join(", ") };
  }
  const ids = new Set<string>();
  const prompts = parsed.data.prompts.map((p) => {
    let id = p.id && !ids.has(p.id) ? p.id : randomBytes(4).toString("hex");
    while (ids.has(id)) id = randomBytes(4).toString("hex");
    ids.add(id);
    return { id, text: p.text };
  });
  return { ok: true, value: { name: parsed.data.name, prompts } };
}

const CardSchema = z.object({
  categoryId: z.uuid({ error: "catégorie manquante" }),
  tagIds: z
    .array(z.uuid(), { error: "tags invalides" })
    .max(QUESTION_LIMITS.tags, `${QUESTION_LIMITS.tags} tags maximum`),
  image: z.string({ error: "image obligatoire" }).regex(IMAGE_PATH, "image obligatoire"),
  credit: z.string().trim().max(QUESTION_LIMITS.credit).nullish(),
  answers: z.record(z.string(), z.array(z.string().max(QUESTION_LIMITS.answer * 2)), {
    error: "réponses manquantes",
  }),
});

/** Valide une fiche par rapport aux questions types de sa catégorie. */
export function validateCard(
  raw: unknown,
  category: Pick<QuizCategoryRow, "prompts"> | undefined,
  isKnownTag: (id: string) => boolean,
): { ok: true; value: CardInput } | { ok: false; reason: string } {
  const parsed = CardSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, reason: parsed.error.issues.map((i) => i.message).join(", ") };
  }
  if (!category) return { ok: false, reason: "catégorie inconnue" };
  const answers: Record<string, string[]> = {};
  for (const p of category.prompts) {
    const list = cleanAnswers(parsed.data.answers[p.id] ?? []);
    if (list.length > 0) answers[p.id] = list;
  }
  if (Object.keys(answers).length === 0) {
    return { ok: false, reason: "au moins une question type doit avoir une réponse" };
  }
  return {
    ok: true,
    value: {
      categoryId: parsed.data.categoryId,
      tagIds: [...new Set(parsed.data.tagIds)].filter(isKnownTag),
      image: parsed.data.image,
      credit: parsed.data.credit || null,
      answers,
    },
  };
}

/** Questions générées par une fiche (une par question type renseignée). */
export function cardToQuestions(card: QuizCardRow, category: QuizCategoryRow): QuizQuestion[] {
  const filled = category.prompts.filter((p) => (card.answers[p.id]?.length ?? 0) > 0);
  // Révélation : la fiche complète, ex. « Izuku Midoriya — My Hero Academia ».
  const reveal = filled.map((p) => card.answers[p.id]![0]!).join(" — ");
  return filled.map((p) => ({
    id: `card:${card.id}:${p.id}`,
    tags: card.tagIds,
    prompt: p.text,
    answers: card.answers[p.id]!,
    image: card.image,
    credit: card.credit,
    group: card.id,
    reveal,
  }));
}

export type { CardInput, CategoryInput };
