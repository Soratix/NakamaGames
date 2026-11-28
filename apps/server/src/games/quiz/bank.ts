import { createHash, randomInt } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  QUESTION_LIMITS,
  matchesTags,
  normalizeAnswer,
  type EstimateScoring,
  type QuizQuestionKind,
  type QuizSettings,
  type QuizTag,
} from "@nakamagames/shared";

// Banque de questions du quiz utilisée par les parties (en mémoire, rechargée depuis la base)
// + lecture des fichiers CSV/JSON d'import. Format documenté dans docs/quiz-questions.md.

export interface QuizQuestion {
  id: string;
  /** Identifiants des tags. */
  tags: string[];
  prompt: string;
  answers: string[];
  /** Chemin relatif sur le serveur de médias, ex. « quiz/3Hq9…Xw.webp ». */
  image: string | null;
  credit: string | null;
  /**
   * Questions générées depuis une même fiche : identifiant commun. Une partie ne tire
   * qu'une question par groupe (sinon la 2e question sur la même image serait triviale).
   */
  group?: string;
  /** Texte affiché à la révélation (fiche complète, ex. « Izuku Midoriya — My Hero Academia »). */
  reveal?: string;
  /** « answer » (défaut) : réponse tapée ; « sort » : éléments à remettre dans l'ordre ; « estimate » : nombre. */
  kind?: QuizQuestionKind;
  /** Texte affiché en citation (fiches citation / paroles). */
  quote?: string | null;
  /** Questions de tri : éléments dans le BON ordre. */
  sortItems?: Array<{
    id: string;
    text: string | null;
    image: string | null;
    detail: string | null;
  }>;
  /** Questions d'estimation : bonne valeur et barème. */
  estimate?: EstimateScoring & { unit: string | null; detail: string | null };
}

/** Question lue dans un fichier ou un formulaire : tags désignés par leur nom. */
export interface ParsedQuestion {
  id?: string;
  tagNames: string[];
  prompt: string;
  answers: string[];
  image: string | null;
  credit: string | null;
}

export type TagFilter = Pick<QuizSettings, "includeTags" | "excludeTags">;
const NO_FILTER: TagFilter = { includeTags: [], excludeTags: [] };

/** Images : dossier du jeu + nom aléatoire en WebP (jamais la réponse dans l'URL). */
export const IMAGE_PATH = /^quiz\/[A-Za-z0-9_-]{8,64}\.webp$/;

const TagNames = z
  .array(z.string().trim().max(QUESTION_LIMITS.tag, "nom de tag trop long"))
  .transform((list) => [...new Set(list.filter(Boolean))])
  .pipe(z.array(z.string()).max(QUESTION_LIMITS.tags, `${QUESTION_LIMITS.tags} tags maximum`));

const RawQuestion = z.object({
  id: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{1,64}$/, "id : lettres, chiffres, - et _ uniquement")
    .optional(),
  tags: TagNames.optional(),
  question: z
    .string({ error: "question manquante" })
    .trim()
    .min(3, "question manquante")
    .max(QUESTION_LIMITS.prompt, "question trop longue (500 caractères max)"),
  answers: z
    .array(
      z.string().trim().max(QUESTION_LIMITS.answer, "réponse trop longue (100 caractères max)"),
      {
        error: "au moins une réponse attendue",
      },
    )
    .transform((list) => list.filter((a) => normalizeAnswer(a).length > 0))
    .pipe(z.array(z.string()).min(1, "au moins une réponse attendue")),
  image: z
    .string()
    .trim()
    .regex(IMAGE_PATH, "image : « quiz/nom-aleatoire.webp » attendu")
    .optional(),
  credit: z.string().trim().max(QUESTION_LIMITS.credit).optional(),
});

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "divers"
  );
}

/** Réponses dédoublonnées (« MHA » et « mha » : une seule), en gardant la première écriture. */
export function dedupeAnswers(list: readonly string[]): string[] {
  return list.filter(
    (a, i) => list.findIndex((b) => normalizeAnswer(b) === normalizeAnswer(a)) === i,
  );
}

/** Valide une question (formulaire, import ou fichier). Renvoie la question ou les raisons du refus. */
export function validateQuestion(
  raw: unknown,
): { ok: true; value: ParsedQuestion } | { ok: false; reason: string } {
  const parsed = RawQuestion.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, reason: parsed.error.issues.map((i) => i.message).join(", ") };
  }
  const q = parsed.data;
  return {
    ok: true,
    value: {
      id: q.id,
      tagNames: q.tags ?? [],
      prompt: q.question,
      answers: dedupeAnswers(q.answers),
      image: q.image ?? null,
      credit: q.credit ?? null,
    },
  };
}

// --- CSV (Excel, Google Sheets, LibreOffice) ---

/** Lecteur CSV : guillemets, retours à la ligne dans les champs, séparateur « ; » ou « , ». */
export function parseCsv(text: string): string[][] {
  const content = text.replace(/^\uFEFF/, "");
  const firstLine = content.slice(0, content.search(/\r?\n|$/));
  const sep =
    (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < content.length; i++) {
    const c = content[i]!;
    if (quoted) {
      if (c === '"' && content[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === sep) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && content[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

type Column = "id" | "tags" | "question" | "answers" | "image" | "credit";
/** En-têtes acceptés (sans accents ni tirets). « theme » reste accepté pour les anciens fichiers. */
const HEADER_ALIASES: Record<string, Column> = {
  id: "id",
  tags: "tags",
  tag: "tags",
  theme: "tags",
  themes: "tags",
  question: "question",
  reponses: "answers",
  reponse: "answers",
  answers: "answers",
  image: "image",
  credit: "credit",
  source: "credit",
};

const LIST_COLUMNS: Column[] = ["tags", "answers"];

function csvToRaw(text: string, file: string, errors: string[]): Array<[number, unknown]> {
  const [header, ...lines] = parseCsv(text);
  if (!header) return [];
  const columns = header.map((h) => HEADER_ALIASES[slugify(h).replace(/-/g, "")]);
  if (!columns.includes("question") || !columns.includes("answers")) {
    errors.push(`${file} : en-tête attendu « tags;question;reponses;image;credit »`);
    return [];
  }
  return lines.map((cells, i) => {
    const raw: Record<string, unknown> = {};
    columns.forEach((col, c) => {
      const value = cells[c]?.trim() ?? "";
      if (!col || value === "") return;
      raw[col] = LIST_COLUMNS.includes(col) ? value.split("|") : value;
    });
    return [i + 2, raw]; // n° de ligne dans le tableur (en-tête = ligne 1)
  });
}

const asList = (v: unknown): string[] | undefined =>
  typeof v === "string" ? v.split("|") : Array.isArray(v) ? (v as string[]) : undefined;

function jsonToRaw(text: string, file: string, errors: string[]): Array<[number, unknown]> {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (err) {
    errors.push(`${file} : JSON invalide (${(err as Error).message})`);
    return [];
  }
  const doc = Array.isArray(data) ? { questions: data } : (data as Record<string, unknown>);
  const list = Array.isArray(doc.questions) ? doc.questions : [];
  const fileTags = asList(doc.tags ?? doc.theme);
  return list.map((q, i) => {
    const item = { ...(q as Record<string, unknown>) };
    item.tags = asList(item.tags ?? item.theme) ?? fileTags;
    delete item.theme;
    item.answers = asList(item.answers);
    return [i + 1, item];
  });
}

/** Lit un fichier CSV ou JSON de questions ; les lignes invalides sont rapportées, pas levées. */
export function parseQuestionFile(
  file: string,
  text: string,
): { questions: ParsedQuestion[]; errors: string[] } {
  const errors: string[] = [];
  const questions: ParsedQuestion[] = [];
  const raws = file.toLowerCase().endsWith(".json")
    ? jsonToRaw(text, file, errors)
    : csvToRaw(text, file, errors);
  const ids = new Set<string>();
  for (const [line, raw] of raws) {
    const result = validateQuestion(raw);
    if (!result.ok) {
      errors.push(`${file}:${line} ignorée — ${result.reason}`);
      continue;
    }
    const q = result.value;
    if (q.id && ids.has(q.id)) {
      errors.push(`${file}:${line} ignorée — identifiant « ${q.id} » en double`);
      continue;
    }
    if (q.id) ids.add(q.id);
    questions.push(q);
  }
  return { questions, errors };
}

/** Lit tous les fichiers .csv et .json d'un dossier (questions d'exemple du premier démarrage). */
export async function parseQuestionDir(
  dir: string,
): Promise<{ questions: ParsedQuestion[]; errors: string[]; files: number }> {
  const errors: string[] = [];
  const questions: ParsedQuestion[] = [];
  let entries: string[] = [];
  try {
    entries = (await readdir(dir)).filter((f) => /\.(csv|json)$/i.test(f)).sort();
  } catch {
    errors.push(`dossier introuvable : ${dir}`);
  }
  for (const file of entries) {
    const parsed = parseQuestionFile(file, await readFile(path.join(dir, file), "utf8"));
    questions.push(...parsed.questions);
    errors.push(...parsed.errors);
  }
  return { questions, errors, files: entries.length };
}

/** Identifiant stable d'une question de fichier (sert aux tests et aux exemples). */
export function fileQuestionId(q: ParsedQuestion): string {
  return q.id ?? "auto-" + createHash("sha1").update(q.prompt).digest("hex").slice(0, 12);
}

export class QuestionBank {
  private byId = new Map<string, QuizQuestion>();
  private tagNames = new Map<string, string>();

  constructor(questions: QuizQuestion[] = [], tags: Array<{ id: string; name: string }> = []) {
    this.replaceAll(questions, tags);
  }

  /** Remplace tout le contenu (rechargement après une modification dans l'administration). */
  replaceAll(questions: QuizQuestion[], tags: Array<{ id: string; name: string }>) {
    this.byId = new Map(questions.map((q) => [q.id, q]));
    this.tagNames = new Map(tags.map((t) => [t.id, t.name]));
  }

  get size() {
    return this.byId.size;
  }

  get(id: string) {
    return this.byId.get(id);
  }

  tagName(id: string): string | undefined {
    return this.tagNames.get(id);
  }

  hasTag(id: string): boolean {
    return this.tagNames.has(id);
  }

  /**
   * Tags et nombre de questions jouables par partie : une fiche ne compte qu'une fois (une
   * seule de ses questions peut sortir par partie). Seuls les tags utilisés sont listés.
   */
  tags(): QuizTag[] {
    const counted = new Map<string, Set<string>>();
    for (const q of this.byId.values()) {
      for (const tag of q.tags) {
        if (!this.tagNames.has(tag)) continue;
        const set = counted.get(tag) ?? new Set<string>();
        set.add(q.group ?? q.id);
        counted.set(tag, set);
      }
    }
    return [...counted.entries()]
      .map(([id, set]) => ({ id, name: this.tagNames.get(id)!, count: set.size }))
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }

  /** Nombre de questions jouables avec ce filtre (une par fiche). */
  count(filter: TagFilter = NO_FILTER): number {
    const keys = new Set<string>();
    for (const q of this.byId.values()) {
      if (matchesTags(q.tags, filter)) keys.add(q.group ?? q.id);
    }
    return keys.size;
  }

  /**
   * Tire `count` questions au hasard selon le filtre de tags, en évitant celles déjà jouées
   * dans le salon tant que possible, et au plus une question par fiche.
   */
  pick(filter: TagFilter, count: number, alreadyPlayed: ReadonlySet<string>): QuizQuestion[] {
    const pool = [...this.byId.values()].filter((q) => matchesTags(q.tags, filter));
    const fresh = shuffle(pool.filter((q) => !alreadyPlayed.has(q.id)));
    const seen = shuffle(pool.filter((q) => alreadyPlayed.has(q.id)));
    const groups = new Set<string>();
    const picked: QuizQuestion[] = [];
    for (const q of [...fresh, ...seen]) {
      if (picked.length >= count) break;
      if (q.group) {
        if (groups.has(q.group)) continue;
        groups.add(q.group);
      }
      picked.push(q);
    }
    return picked;
  }
}

function shuffle<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}
