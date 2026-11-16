import { asc, count, desc, eq } from "drizzle-orm";
import type {
  AdminCard,
  AdminCardList,
  AdminCategory,
  AdminQuestion,
  AdminQuestionList,
  CardInput,
  CategoryPrompt,
} from "@nakamagames/shared";
import type { Database } from "../../db/client";
import {
  quizCards,
  quizCategories,
  quizQuestions,
  type QuizCardRow,
  type QuizCategoryRow,
  type QuizQuestionRow,
} from "../../db/schema";
import type { MediaStore } from "../../media/store";
import { slugify, type QuestionBank, type QuizQuestion } from "./bank";
import { DEFAULT_CATEGORIES, cardToQuestions } from "./cards";

/** Question validée (sans identifiant), prête à être enregistrée. */
export type QuestionData = Omit<QuizQuestion, "id" | "themeId"> & { themeId?: string };

function toBankQuestion(row: QuizQuestionRow): QuizQuestion {
  return {
    id: row.id,
    themeId: slugify(row.theme),
    themeName: row.theme,
    prompt: row.prompt,
    answers: row.answers,
    image: row.image,
    credit: row.credit,
  };
}

function toColumns(q: QuestionData) {
  return {
    theme: q.themeName,
    prompt: q.prompt,
    answers: q.answers,
    image: q.image,
    credit: q.credit,
  };
}

/**
 * Questions du quiz : stockées en base, gardées en mémoire dans la banque utilisée par
 * les parties. Toute modification recharge la banque (quelques milliers de lignes au plus).
 */
export class QuizService {
  constructor(
    private readonly db: Database,
    readonly bank: QuestionBank,
    readonly media: MediaStore,
  ) {}

  imageUrl(path: string | null): string | null {
    return path ? `${this.media.publicBase}/${path}` : null;
  }

  /** Recharge la banque : questions rédigées + questions générées depuis les fiches. */
  async reload(): Promise<number> {
    const [rows, categories, cards] = await Promise.all([
      this.db.select().from(quizQuestions),
      this.db.select().from(quizCategories),
      this.db.select().from(quizCards),
    ]);
    const byId = new Map(categories.map((c) => [c.id, c]));
    const generated = cards.flatMap((card) => {
      const category = byId.get(card.categoryId);
      return category ? cardToQuestions(card, category) : [];
    });
    this.bank.replaceAll([...rows.map(toBankQuestion), ...generated]);
    return rows.length + generated.length;
  }

  /** Thèmes utilisés par les questions et les fiches (suggestions des formulaires). */
  private async allThemes(): Promise<string[]> {
    const [q, c] = await Promise.all([
      this.db.selectDistinct({ theme: quizQuestions.theme }).from(quizQuestions),
      this.db.selectDistinct({ theme: quizCards.theme }).from(quizCards),
    ]);
    return [...new Set([...q, ...c].map((r) => r.theme))].sort((a, b) => a.localeCompare(b, "fr"));
  }

  // --- Catégories de fiches ---

  /** Crée les catégories par défaut si aucune n'existe (premier démarrage). */
  async seedCategories(): Promise<number> {
    const existing = await this.db.select({ id: quizCategories.id }).from(quizCategories);
    if (existing.length > 0) return 0;
    await this.db.insert(quizCategories).values(DEFAULT_CATEGORIES);
    return DEFAULT_CATEGORIES.length;
  }

  async listCategories(): Promise<AdminCategory[]> {
    const [categories, counts] = await Promise.all([
      this.db.select().from(quizCategories).orderBy(asc(quizCategories.createdAt)),
      this.db
        .select({ categoryId: quizCards.categoryId, n: count() })
        .from(quizCards)
        .groupBy(quizCards.categoryId),
    ]);
    const byCategory = new Map(counts.map((c) => [c.categoryId, c.n]));
    return categories.map((c) => ({
      id: c.id,
      name: c.name,
      prompts: c.prompts,
      cardCount: byCategory.get(c.id) ?? 0,
    }));
  }

  async getCategory(id: string): Promise<QuizCategoryRow | undefined> {
    const [row] = await this.db.select().from(quizCategories).where(eq(quizCategories.id, id));
    return row;
  }

  /** Renvoie null si le nom est déjà pris. */
  async saveCategory(
    id: string | null,
    data: { name: string; prompts: CategoryPrompt[] },
  ): Promise<QuizCategoryRow | null | undefined> {
    const [taken] = await this.db
      .select({ id: quizCategories.id })
      .from(quizCategories)
      .where(eq(quizCategories.name, data.name));
    if (taken && taken.id !== id) return null;
    const [row] = id
      ? await this.db.update(quizCategories).set(data).where(eq(quizCategories.id, id)).returning()
      : await this.db.insert(quizCategories).values(data).returning();
    await this.reload();
    return row;
  }

  /** Suppression refusée (false) tant que la catégorie contient des fiches. */
  async removeCategory(id: string): Promise<"ok" | "not_found" | "not_empty"> {
    const [used] = await this.db
      .select({ n: count() })
      .from(quizCards)
      .where(eq(quizCards.categoryId, id));
    if ((used?.n ?? 0) > 0) return "not_empty";
    const deleted = await this.db
      .delete(quizCategories)
      .where(eq(quizCategories.id, id))
      .returning({ id: quizCategories.id });
    return deleted.length > 0 ? "ok" : "not_found";
  }

  // --- Fiches ---

  async listCards(): Promise<AdminCardList> {
    const [cards, categories, themes] = await Promise.all([
      this.db.select().from(quizCards).orderBy(desc(quizCards.createdAt)),
      this.listCategories(),
      this.allThemes(),
    ]);
    return { cards: cards.map((c) => this.toAdminCard(c)), categories, themes };
  }

  async saveCard(id: string | null, data: CardInput): Promise<AdminCard | null> {
    let previousImage: string | null = null;
    let row: QuizCardRow | undefined;
    if (id) {
      const [before] = await this.db.select().from(quizCards).where(eq(quizCards.id, id));
      if (!before) return null;
      previousImage = before.image !== data.image ? before.image : null;
      [row] = await this.db
        .update(quizCards)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(quizCards.id, id))
        .returning();
    } else {
      [row] = await this.db.insert(quizCards).values(data).returning();
    }
    await this.reload();
    await this.removeImage(previousImage);
    return this.toAdminCard(row!);
  }

  async removeCard(id: string): Promise<boolean> {
    const [row] = await this.db.delete(quizCards).where(eq(quizCards.id, id)).returning();
    if (!row) return false;
    await this.reload();
    await this.removeImage(row.image);
    return true;
  }

  private toAdminCard(row: QuizCardRow): AdminCard {
    return {
      id: row.id,
      categoryId: row.categoryId,
      theme: row.theme,
      image: row.image,
      imageUrl: this.imageUrl(row.image)!,
      credit: row.credit,
      answers: row.answers,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async list(): Promise<AdminQuestionList> {
    const rows = await this.db
      .select()
      .from(quizQuestions)
      .orderBy(asc(quizQuestions.theme), asc(quizQuestions.createdAt));
    const themes = await this.allThemes();
    return { questions: rows.map((r) => this.toAdmin(r)), themes };
  }

  async create(q: QuestionData): Promise<AdminQuestion> {
    const [row] = await this.db.insert(quizQuestions).values(toColumns(q)).returning();
    await this.reload();
    return this.toAdmin(row!);
  }

  /** Renvoie la question modifiée et l'ancienne image si elle a changé (à supprimer). */
  async update(id: string, q: QuestionData) {
    const [before] = await this.db.select().from(quizQuestions).where(eq(quizQuestions.id, id));
    if (!before) return null;
    const [row] = await this.db
      .update(quizQuestions)
      .set({ ...toColumns(q), updatedAt: new Date() })
      .where(eq(quizQuestions.id, id))
      .returning();
    await this.reload();
    await this.removeImage(before.image !== row!.image ? before.image : null);
    return this.toAdmin(row!);
  }

  async remove(id: string): Promise<boolean> {
    const [row] = await this.db.delete(quizQuestions).where(eq(quizQuestions.id, id)).returning();
    if (!row) return false;
    await this.reload();
    await this.removeImage(row.image);
    return true;
  }

  /** Ajout en masse ; les questions déjà présentes (même thème + même intitulé) sont ignorées. */
  async importMany(list: QuestionData[]): Promise<{ imported: number; duplicates: string[] }> {
    const existing = new Set(
      (await this.db.select().from(quizQuestions)).map((r) => key(r.theme, r.prompt)),
    );
    const duplicates: string[] = [];
    const fresh = list.filter((q) => {
      const k = key(q.themeName, q.prompt);
      if (existing.has(k)) {
        duplicates.push(q.prompt);
        return false;
      }
      existing.add(k);
      return true;
    });
    if (fresh.length > 0) await this.db.insert(quizQuestions).values(fresh.map(toColumns));
    await this.reload();
    return { imported: fresh.length, duplicates };
  }

  async count(): Promise<number> {
    return (await this.db.select({ id: quizQuestions.id }).from(quizQuestions)).length;
  }

  /** Suppression « au mieux » d'une image devenue inutile (une erreur n'empêche rien). */
  private async removeImage(path: string | null) {
    if (!path) return;
    try {
      await this.media.remove(path);
    } catch {
      // Image orpheline : sans gravité (nom aléatoire, non référencée).
    }
  }

  private toAdmin(row: QuizQuestionRow): AdminQuestion {
    return {
      id: row.id,
      theme: row.theme,
      prompt: row.prompt,
      answers: row.answers,
      image: row.image,
      imageUrl: this.imageUrl(row.image),
      credit: row.credit,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}

const key = (theme: string, prompt: string) =>
  `${slugify(theme)}|${prompt.trim().toLowerCase().replace(/\s+/g, " ")}`;
