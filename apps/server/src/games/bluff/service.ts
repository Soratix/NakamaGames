import { asc, eq } from "drizzle-orm";
import {
  BLUFF_LIMITS,
  normalizeAnswer,
  type AdminBluffWord,
  type BluffWordInput,
  type ImportResult,
} from "@nakamagames/shared";
import type { Database } from "../../db/client";
import { bluffWords, type BluffWordRow } from "../../db/schema";
import type { BluffWordBank } from "./words";

export type WordValidation = { ok: true; value: BluffWordInput } | { ok: false; reason: string };

const clean = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** Vérifie un mot saisi dans l'administration. */
export function validateWord(input: unknown): WordValidation {
  const { word, definition } = (input ?? {}) as Record<string, unknown>;
  const w = clean(word);
  const d = clean(definition);
  if (!w || !d) return { ok: false, reason: "Le mot et sa définition sont obligatoires." };
  if (w.length > BLUFF_LIMITS.word) {
    return { ok: false, reason: `${BLUFF_LIMITS.word} caractères maximum pour le mot.` };
  }
  if (d.length > BLUFF_LIMITS.definition) {
    return {
      ok: false,
      reason: `${BLUFF_LIMITS.definition} caractères maximum pour la définition.`,
    };
  }
  return { ok: true, value: { word: w, definition: d } };
}

const wordKey = (w: Pick<BluffWordInput, "word">) => normalizeAnswer(w.word);

function toAdmin(row: BluffWordRow): AdminBluffWord {
  return {
    id: row.id,
    word: row.word,
    definition: row.definition,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Mots du Bluff : stockés en base, gardés en mémoire pour les parties. */
export class BluffService {
  constructor(
    private readonly db: Database,
    readonly words: BluffWordBank,
  ) {}

  async reload() {
    const rows = await this.db.select().from(bluffWords);
    this.words.replaceAll(rows.map((r) => ({ id: r.id, word: r.word, definition: r.definition })));
  }

  async list(): Promise<AdminBluffWord[]> {
    const rows = await this.db.select().from(bluffWords).orderBy(asc(bluffWords.word));
    return rows.map(toAdmin);
  }

  /** Crée ou modifie un mot ; null s'il existe déjà, undefined si introuvable. */
  async save(id: string | null, input: BluffWordInput) {
    const existing = await this.db.select().from(bluffWords);
    const key = wordKey(input);
    if (existing.some((r) => r.id !== id && wordKey(r) === key)) return null;
    const [row] = id
      ? await this.db.update(bluffWords).set(input).where(eq(bluffWords.id, id)).returning()
      : await this.db.insert(bluffWords).values(input).returning();
    if (!row) return undefined;
    await this.reload();
    return toAdmin(row);
  }

  async remove(id: string): Promise<boolean> {
    const deleted = await this.db
      .delete(bluffWords)
      .where(eq(bluffWords.id, id))
      .returning({ id: bluffWords.id });
    await this.reload();
    return deleted.length > 0;
  }

  /** Ajout en masse : un mot par ligne, « mot : définition » (ou tabulation). */
  async importText(text: string): Promise<ImportResult> {
    const existing = new Set((await this.db.select().from(bluffWords)).map(wordKey));
    const errors: string[] = [];
    const values: BluffWordInput[] = [];
    text.split(/\r?\n/).forEach((line, i) => {
      if (!line.trim()) return;
      const match = /^(.+?)\s*(?::|\t)\s*(.+)$/.exec(line);
      const result = match
        ? validateWord({ word: match[1], definition: match[2] })
        : ({ ok: false, reason: "format attendu : mot : définition" } as const);
      if (!result.ok) return void errors.push(`ligne ${i + 1} : ${result.reason}`);
      const key = wordKey(result.value);
      if (existing.has(key)) return void errors.push(`ligne ${i + 1} : mot déjà présent`);
      existing.add(key);
      values.push(result.value);
    });
    if (values.length > 0) await this.db.insert(bluffWords).values(values);
    await this.reload();
    return { imported: values.length, errors };
  }
}
