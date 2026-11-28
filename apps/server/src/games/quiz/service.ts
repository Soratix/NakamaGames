import { asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import type {
  AdminCard,
  AdminCardList,
  AdminCategory,
  AdminEstimate,
  AdminEstimateList,
  AdminQuestion,
  AdminQuestionList,
  AdminSort,
  AdminSortList,
  AdminTag,
  CardInput,
  CategoryPrompt,
  EstimateInput,
} from "@nakamagames/shared";
import type { Database } from "../../db/client";
import {
  quizCards,
  quizCategories,
  quizEstimates,
  quizQuestions,
  quizSorts,
  quizTags,
  type QuizCardRow,
  type QuizCategoryRow,
  type QuizEstimateRow,
  type QuizQuestionRow,
  type QuizSortRow,
  type QuizTagRow,
} from "../../db/schema";
import type { MediaStore } from "../../media/store";
import type { ParsedQuestion, QuestionBank, QuizQuestion } from "./bank";
import { cardToQuestions } from "./cards";

/** Question de tri validée : éléments dans le bon ordre. */
export interface SortData {
  tagIds: string[];
  prompt: string;
  items: Array<{ id: string; text: string | null; image: string | null; detail: string | null }>;
}

/** Question d'estimation validée (tags existants uniquement). */
export type EstimateData = EstimateInput;

/** Question validée, prête à être enregistrée (tags désignés par leur identifiant). */
export interface QuestionData {
  tagIds: string[];
  prompt: string;
  answers: string[];
  image: string | null;
  credit: string | null;
}

function toBankQuestion(row: QuizQuestionRow): QuizQuestion {
  return {
    id: row.id,
    tags: row.tagIds,
    prompt: row.prompt,
    answers: row.answers,
    image: row.image,
    credit: row.credit,
  };
}

const sortByName = <T extends { name: string }>(list: T[]) =>
  list.sort((a, b) => a.name.localeCompare(b.name, "fr"));

/**
 * Contenu du quiz (questions, fiches, catégories, tags) : stocké en base, gardé en mémoire
 * dans la banque utilisée par les parties. Toute modification recharge la banque.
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
    const [rows, categories, cards, tags, sorts, estimates] = await Promise.all([
      this.db.select().from(quizQuestions),
      this.db.select().from(quizCategories),
      this.db.select().from(quizCards),
      this.db.select().from(quizTags),
      this.db.select().from(quizSorts),
      this.db.select().from(quizEstimates),
    ]);
    const byId = new Map(categories.map((c) => [c.id, c]));
    const generated = cards.flatMap((card) => {
      const category = byId.get(card.categoryId);
      return category ? cardToQuestions(card, category) : [];
    });
    const sortQuestions: QuizQuestion[] = sorts.map((r) => ({
      id: `sort:${r.id}`,
      kind: "sort",
      tags: r.tagIds,
      prompt: r.prompt,
      answers: [],
      image: null,
      credit: null,
      sortItems: r.items,
    }));
    const estimateQuestions: QuizQuestion[] = estimates.map((r) => ({
      id: `estimate:${r.id}`,
      kind: "estimate",
      tags: r.tagIds,
      prompt: r.prompt,
      answers: [],
      image: r.image,
      credit: r.credit,
      estimate: {
        answer: r.answer,
        mode: r.mode,
        tolerance: r.tolerance,
        unit: r.unit,
        detail: r.detail,
      },
    }));
    const all = [...rows.map(toBankQuestion), ...generated, ...sortQuestions, ...estimateQuestions];
    this.bank.replaceAll(all, tags);
    return all.length;
  }

  // --- Tags ---

  async listTags(): Promise<AdminTag[]> {
    const [tags, questions, cards, sorts, estimates] = await Promise.all([
      this.db.select().from(quizTags),
      this.db.select({ tagIds: quizQuestions.tagIds }).from(quizQuestions),
      this.db.select({ tagIds: quizCards.tagIds }).from(quizCards),
      this.db.select({ tagIds: quizSorts.tagIds }).from(quizSorts),
      this.db.select({ tagIds: quizEstimates.tagIds }).from(quizEstimates),
    ]);
    const usage = (rows: Array<{ tagIds: string[] }>) => {
      const map = new Map<string, number>();
      for (const r of rows) for (const t of r.tagIds) map.set(t, (map.get(t) ?? 0) + 1);
      return map;
    };
    const q = usage([...questions, ...sorts, ...estimates]);
    const c = usage(cards);
    return sortByName(
      tags.map((t) => ({
        id: t.id,
        name: t.name,
        questionCount: q.get(t.id) ?? 0,
        cardCount: c.get(t.id) ?? 0,
      })),
    );
  }

  /** Ne garde que les identifiants de tags existants (dédoublonnés). */
  async knownTagIds(ids: readonly string[]): Promise<string[]> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return [];
    const rows = await this.db
      .select({ id: quizTags.id })
      .from(quizTags)
      .where(inArray(quizTags.id, unique));
    const known = new Set(rows.map((r) => r.id));
    return unique.filter((id) => known.has(id));
  }

  /** Crée ou renomme un tag ; null si le nom est déjà pris, undefined si introuvable. */
  async saveTag(id: string | null, name: string): Promise<QuizTagRow | null | undefined> {
    const [taken] = await this.db
      .select({ id: quizTags.id })
      .from(quizTags)
      .where(sql`lower(${quizTags.name}) = lower(${name})`);
    if (taken && taken.id !== id) return null;
    const [row] = id
      ? await this.db.update(quizTags).set({ name }).where(eq(quizTags.id, id)).returning()
      : await this.db.insert(quizTags).values({ name }).returning();
    await this.reload();
    return row;
  }

  /** Supprime un tag et le retire de toutes les questions et fiches qui le portent. */
  async removeTag(id: string): Promise<boolean> {
    const deleted = await this.db.transaction(async (tx) => {
      await tx
        .update(quizQuestions)
        .set({ tagIds: sql`array_remove(${quizQuestions.tagIds}, ${id}::uuid)` })
        .where(sql`${id}::uuid = ANY(${quizQuestions.tagIds})`);
      await tx
        .update(quizCards)
        .set({ tagIds: sql`array_remove(${quizCards.tagIds}, ${id}::uuid)` })
        .where(sql`${id}::uuid = ANY(${quizCards.tagIds})`);
      await tx
        .update(quizSorts)
        .set({ tagIds: sql`array_remove(${quizSorts.tagIds}, ${id}::uuid)` })
        .where(sql`${id}::uuid = ANY(${quizSorts.tagIds})`);
      await tx
        .update(quizEstimates)
        .set({ tagIds: sql`array_remove(${quizEstimates.tagIds}, ${id}::uuid)` })
        .where(sql`${id}::uuid = ANY(${quizEstimates.tagIds})`);
      return tx.delete(quizTags).where(eq(quizTags.id, id)).returning({ id: quizTags.id });
    });
    if (deleted.length === 0) return false;
    await this.reload();
    return true;
  }

  /** Noms de tags → identifiants, en créant les tags manquants (imports de fichiers). */
  private async resolveTagNames(names: readonly string[]): Promise<Map<string, string>> {
    const wanted = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
    const all = await this.db.select().from(quizTags);
    const byName = new Map(all.map((t) => [t.name.toLowerCase(), t.id]));
    const missing = wanted.filter((n) => !byName.has(n.toLowerCase()));
    if (missing.length > 0) {
      const created = await this.db
        .insert(quizTags)
        .values(missing.map((name) => ({ name })))
        .onConflictDoNothing()
        .returning();
      for (const t of created) byName.set(t.name.toLowerCase(), t.id);
    }
    return byName;
  }

  // --- Questions rédigées ---

  async list(): Promise<AdminQuestionList> {
    const [rows, tags] = await Promise.all([
      this.db.select().from(quizQuestions).orderBy(desc(quizQuestions.createdAt)),
      this.listTags(),
    ]);
    return { questions: rows.map((r) => this.toAdmin(r)), tags };
  }

  async create(q: QuestionData): Promise<AdminQuestion> {
    const [row] = await this.db.insert(quizQuestions).values(q).returning();
    await this.reload();
    return this.toAdmin(row!);
  }

  async update(id: string, q: QuestionData): Promise<AdminQuestion | null> {
    const [before] = await this.db.select().from(quizQuestions).where(eq(quizQuestions.id, id));
    if (!before) return null;
    const [row] = await this.db
      .update(quizQuestions)
      .set({ ...q, updatedAt: new Date() })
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

  /**
   * Ajout en masse depuis un fichier (tags désignés par leur nom, créés au besoin) ; les
   * questions déjà présentes (même intitulé) sont ignorées.
   */
  async importMany(list: ParsedQuestion[]): Promise<{ imported: number; duplicates: string[] }> {
    const key = (prompt: string) => prompt.trim().toLowerCase().replace(/\s+/g, " ");
    const existing = new Set(
      (await this.db.select({ prompt: quizQuestions.prompt }).from(quizQuestions)).map((r) =>
        key(r.prompt),
      ),
    );
    const duplicates: string[] = [];
    const fresh = list.filter((q) => {
      if (existing.has(key(q.prompt))) {
        duplicates.push(q.prompt);
        return false;
      }
      existing.add(key(q.prompt));
      return true;
    });
    if (fresh.length > 0) {
      const tagIds = await this.resolveTagNames(fresh.flatMap((q) => q.tagNames));
      await this.db.insert(quizQuestions).values(
        fresh.map((q) => ({
          tagIds: [
            ...new Set(
              q.tagNames
                .map((n) => tagIds.get(n.trim().toLowerCase()))
                .filter((id): id is string => !!id),
            ),
          ],
          prompt: q.prompt,
          answers: q.answers,
          image: q.image,
          credit: q.credit,
        })),
      );
    }
    await this.reload();
    return { imported: fresh.length, duplicates };
  }

  async count(): Promise<number> {
    const [row] = await this.db.select({ n: count() }).from(quizQuestions);
    return row?.n ?? 0;
  }

  // --- Catégories de fiches ---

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
      kind: c.kind,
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
    data: { name: string; kind: "image" | "text"; prompts: CategoryPrompt[] },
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

  /** Suppression refusée tant que la catégorie contient des fiches. */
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
    const [cards, categories, tags] = await Promise.all([
      this.db.select().from(quizCards).orderBy(desc(quizCards.createdAt)),
      this.listCategories(),
      this.listTags(),
    ]);
    return { cards: cards.map((c) => this.toAdminCard(c)), categories, tags };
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

  // --- Questions de tri ---

  async listSorts(): Promise<AdminSortList> {
    const [rows, tags] = await Promise.all([
      this.db.select().from(quizSorts).orderBy(desc(quizSorts.createdAt)),
      this.listTags(),
    ]);
    return { sorts: rows.map((r) => this.toAdminSort(r)), tags };
  }

  async saveSort(id: string | null, data: SortData): Promise<AdminSort | null> {
    let before: QuizSortRow | undefined;
    let row: QuizSortRow | undefined;
    if (id) {
      [before] = await this.db.select().from(quizSorts).where(eq(quizSorts.id, id));
      if (!before) return null;
      [row] = await this.db
        .update(quizSorts)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(quizSorts.id, id))
        .returning();
    } else {
      [row] = await this.db.insert(quizSorts).values(data).returning();
    }
    await this.reload();
    // Images d'éléments retirées ou remplacées : supprimées du serveur de médias.
    const kept = new Set(data.items.map((i) => i.image).filter(Boolean));
    for (const item of before?.items ?? []) {
      if (item.image && !kept.has(item.image)) await this.removeImage(item.image);
    }
    return this.toAdminSort(row!);
  }

  async removeSort(id: string): Promise<boolean> {
    const [row] = await this.db.delete(quizSorts).where(eq(quizSorts.id, id)).returning();
    if (!row) return false;
    await this.reload();
    for (const item of row.items) await this.removeImage(item.image);
    return true;
  }

  private toAdminSort(row: QuizSortRow): AdminSort {
    return {
      id: row.id,
      tagIds: row.tagIds,
      prompt: row.prompt,
      items: row.items.map((i) => ({ ...i, imageUrl: this.imageUrl(i.image) })),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  // --- Questions d'estimation ---

  async listEstimates(): Promise<AdminEstimateList> {
    const [rows, tags] = await Promise.all([
      this.db.select().from(quizEstimates).orderBy(desc(quizEstimates.createdAt)),
      this.listTags(),
    ]);
    return { estimates: rows.map((r) => this.toAdminEstimate(r)), tags };
  }

  async saveEstimate(id: string | null, data: EstimateData): Promise<AdminEstimate | null> {
    let previousImage: string | null = null;
    let row: QuizEstimateRow | undefined;
    if (id) {
      const [before] = await this.db.select().from(quizEstimates).where(eq(quizEstimates.id, id));
      if (!before) return null;
      previousImage = before.image !== data.image ? before.image : null;
      [row] = await this.db
        .update(quizEstimates)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(quizEstimates.id, id))
        .returning();
    } else {
      [row] = await this.db.insert(quizEstimates).values(data).returning();
    }
    await this.reload();
    await this.removeImage(previousImage);
    return this.toAdminEstimate(row!);
  }

  async removeEstimate(id: string): Promise<boolean> {
    const [row] = await this.db.delete(quizEstimates).where(eq(quizEstimates.id, id)).returning();
    if (!row) return false;
    await this.reload();
    await this.removeImage(row.image);
    return true;
  }

  private toAdminEstimate(row: QuizEstimateRow): AdminEstimate {
    return {
      id: row.id,
      tagIds: row.tagIds,
      prompt: row.prompt,
      answer: row.answer,
      unit: row.unit,
      mode: row.mode,
      tolerance: row.tolerance,
      detail: row.detail,
      image: row.image,
      imageUrl: this.imageUrl(row.image),
      credit: row.credit,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  // --- Utilitaires ---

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
      tagIds: row.tagIds,
      prompt: row.prompt,
      answers: row.answers,
      image: row.image,
      imageUrl: this.imageUrl(row.image),
      credit: row.credit,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toAdminCard(row: QuizCardRow): AdminCard {
    return {
      id: row.id,
      categoryId: row.categoryId,
      tagIds: row.tagIds,
      image: row.image,
      imageUrl: this.imageUrl(row.image),
      quote: row.quote,
      credit: row.credit,
      answers: row.answers,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
