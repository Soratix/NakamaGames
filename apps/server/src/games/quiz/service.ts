import { asc, eq } from "drizzle-orm";
import type { AdminQuestion, AdminQuestionList } from "@nakamagames/shared";
import type { Database } from "../../db/client";
import { quizQuestions, type QuizQuestionRow } from "../../db/schema";
import type { MediaStore } from "../../media/store";
import { slugify, type QuestionBank, type QuizQuestion } from "./bank";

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

  async reload(): Promise<number> {
    const rows = await this.db.select().from(quizQuestions);
    this.bank.replaceAll(rows.map(toBankQuestion));
    return rows.length;
  }

  async list(): Promise<AdminQuestionList> {
    const rows = await this.db
      .select()
      .from(quizQuestions)
      .orderBy(asc(quizQuestions.theme), asc(quizQuestions.createdAt));
    const themes = [...new Set(rows.map((r) => r.theme))].sort((a, b) => a.localeCompare(b, "fr"));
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
