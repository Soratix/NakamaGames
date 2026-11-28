import { asc, eq } from "drizzle-orm";
import {
  UNDERCOVER_LIMITS,
  normalizeAnswer,
  type AdminUndercoverPair,
  type ImportResult,
  type UndercoverPairInput,
} from "@nakamagames/shared";
import type { Database } from "../../db/client";
import { undercoverPairs, type UndercoverPairRow } from "../../db/schema";
import type { WordBank } from "./words";

export type PairValidation =
  { ok: true; value: UndercoverPairInput } | { ok: false; reason: string };

const clean = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** Vérifie une paire saisie dans l'administration. */
export function validatePair(input: unknown): PairValidation {
  const { wordA, wordB } = (input ?? {}) as Record<string, unknown>;
  const a = clean(wordA);
  const b = clean(wordB);
  if (!a || !b) return { ok: false, reason: "Les deux mots sont obligatoires." };
  if (a.length > UNDERCOVER_LIMITS.word || b.length > UNDERCOVER_LIMITS.word) {
    return { ok: false, reason: `${UNDERCOVER_LIMITS.word} caractères maximum par mot.` };
  }
  if (normalizeAnswer(a) === normalizeAnswer(b)) {
    return { ok: false, reason: "Les deux mots doivent être différents." };
  }
  return { ok: true, value: { wordA: a, wordB: b } };
}

/** Clé d'une paire, quel que soit l'ordre et la casse (pour repérer les doublons). */
function pairKey(p: UndercoverPairInput) {
  return [normalizeAnswer(p.wordA), normalizeAnswer(p.wordB)].sort().join("|");
}

function toAdmin(row: UndercoverPairRow): AdminUndercoverPair {
  return {
    id: row.id,
    wordA: row.wordA,
    wordB: row.wordB,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Paires de mots d'Undercover : stockées en base, gardées en mémoire pour les parties. */
export class UndercoverService {
  constructor(
    private readonly db: Database,
    readonly words: WordBank,
  ) {}

  async reload() {
    const rows = await this.db.select().from(undercoverPairs);
    this.words.replaceAll(rows.map((r) => ({ id: r.id, wordA: r.wordA, wordB: r.wordB })));
  }

  async list(): Promise<AdminUndercoverPair[]> {
    const rows = await this.db.select().from(undercoverPairs).orderBy(asc(undercoverPairs.wordA));
    return rows.map(toAdmin);
  }

  /** Crée ou modifie une paire ; null si elle existe déjà, undefined si introuvable. */
  async save(id: string | null, input: UndercoverPairInput) {
    const existing = await this.db.select().from(undercoverPairs);
    const key = pairKey(input);
    if (existing.some((r) => r.id !== id && pairKey(r) === key)) return null;
    const [row] = id
      ? await this.db
          .update(undercoverPairs)
          .set(input)
          .where(eq(undercoverPairs.id, id))
          .returning()
      : await this.db.insert(undercoverPairs).values(input).returning();
    if (!row) return undefined;
    await this.reload();
    return toAdmin(row);
  }

  async remove(id: string): Promise<boolean> {
    const deleted = await this.db
      .delete(undercoverPairs)
      .where(eq(undercoverPairs.id, id))
      .returning({ id: undercoverPairs.id });
    await this.reload();
    return deleted.length > 0;
  }

  /** Ajout en masse : une paire par ligne, « mot / mot » (ou « ; », « , », tabulation). */
  async importText(text: string): Promise<ImportResult> {
    const existing = new Set((await this.db.select().from(undercoverPairs)).map(pairKey));
    const errors: string[] = [];
    const values: UndercoverPairInput[] = [];
    text.split(/\r?\n/).forEach((line, i) => {
      if (!line.trim()) return;
      const parts = line.split(/\s*[/;,\t]\s*/);
      const result =
        parts.length === 2
          ? validatePair({ wordA: parts[0], wordB: parts[1] })
          : ({ ok: false, reason: "format attendu : mot / mot" } as const);
      if (!result.ok) return void errors.push(`ligne ${i + 1} : ${result.reason}`);
      const key = pairKey(result.value);
      if (existing.has(key)) return void errors.push(`ligne ${i + 1} : paire déjà présente`);
      existing.add(key);
      values.push(result.value);
    });
    if (values.length > 0) await this.db.insert(undercoverPairs).values(values);
    await this.reload();
    return { imported: values.length, errors };
  }
}
