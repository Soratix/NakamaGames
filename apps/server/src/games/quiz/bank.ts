import { createHash, randomInt } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { QuizTheme } from "@nakamagames/shared";
import { normalizeAnswer } from "@nakamagames/shared";

// Banque de questions du quiz, chargée au démarrage depuis content/quiz/*.csv et *.json.
// Format documenté dans docs/quiz-questions.md.

export interface QuizQuestion {
  id: string;
  themeId: string;
  themeName: string;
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
}

export interface LoadReport {
  files: number;
  questions: number;
  errors: string[];
}

/** Images : dossier du jeu + nom aléatoire en WebP (jamais la réponse dans l'URL). */
const IMAGE_PATH = /^quiz\/[A-Za-z0-9_-]{8,64}\.webp$/;

const RawQuestion = z.object({
  id: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{1,64}$/, "id : lettres, chiffres, - et _ uniquement")
    .optional(),
  theme: z.string({ error: "thème manquant" }).trim().min(1, "thème manquant").max(60),
  question: z
    .string({ error: "question manquante" })
    .trim()
    .min(3, "question manquante")
    .max(500, "question trop longue (500 caractères max)"),
  answers: z
    .array(z.string().trim().max(100, "réponse trop longue (100 caractères max)"), {
      error: "au moins une réponse attendue",
    })
    .transform((list) => list.filter((a) => normalizeAnswer(a).length > 0))
    .pipe(z.array(z.string()).min(1, "au moins une réponse attendue")),
  image: z
    .string()
    .trim()
    .regex(IMAGE_PATH, "image : « quiz/nom-aleatoire.webp » attendu")
    .optional(),
  credit: z.string().trim().max(300).optional(),
});
type RawQuestion = z.input<typeof RawQuestion>;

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

const HEADER_ALIASES: Record<string, keyof RawQuestion> = {
  id: "id",
  theme: "theme",
  question: "question",
  reponses: "answers",
  reponse: "answers",
  answers: "answers",
  image: "image",
  credit: "credit",
  source: "credit",
};

function csvToRaw(text: string, file: string, errors: string[]): Array<[number, unknown]> {
  const [header, ...lines] = parseCsv(text);
  if (!header) return [];
  const columns = header.map((h) => HEADER_ALIASES[slugify(h).replace(/-/g, "")]);
  if (!columns.includes("question") || !columns.includes("answers")) {
    errors.push(`${file} : en-tête attendu « theme;question;reponses;image;credit »`);
    return [];
  }
  return lines.map((cells, i) => {
    const raw: Record<string, unknown> = {};
    columns.forEach((col, c) => {
      const value = cells[c]?.trim() ?? "";
      if (!col || value === "") return;
      raw[col] = col === "answers" ? value.split("|") : value;
    });
    return [i + 2, raw]; // n° de ligne dans le tableur (en-tête = ligne 1)
  });
}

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
  const fileTheme = typeof doc.theme === "string" ? doc.theme : undefined;
  return list.map((q, i) => {
    const item = { ...(q as Record<string, unknown>) };
    item.theme ??= fileTheme;
    if (typeof item.answers === "string") item.answers = item.answers.split("|");
    return [i + 1, item];
  });
}

/** Valide une question (formulaire, import ou fichier). Renvoie la question ou les raisons du refus. */
export function validateQuestion(
  raw: unknown,
): { ok: true; value: Omit<QuizQuestion, "id"> & { id?: string } } | { ok: false; reason: string } {
  const parsed = RawQuestion.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, reason: parsed.error.issues.map((i) => i.message).join(", ") };
  }
  const q = parsed.data;
  return {
    ok: true,
    value: {
      id: q.id,
      themeId: slugify(q.theme),
      themeName: q.theme,
      prompt: q.question,
      // Dédoublonnage (« MHA » et « mha » ne servent à rien deux fois), en gardant la
      // première écriture : c'est elle qui est affichée à la révélation.
      answers: q.answers.filter(
        (a, i) => q.answers.findIndex((b) => normalizeAnswer(b) === normalizeAnswer(a)) === i,
      ),
      image: q.image ?? null,
      credit: q.credit ?? null,
    },
  };
}

/** Lit un fichier CSV ou JSON de questions ; les lignes invalides sont rapportées, pas levées. */
export function parseQuestionFile(
  file: string,
  text: string,
): { questions: QuizQuestion[]; errors: string[] } {
  const errors: string[] = [];
  const questions: QuizQuestion[] = [];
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
    const id =
      q.id ??
      "auto-" + createHash("sha1").update(`${q.themeId}|${q.prompt}`).digest("hex").slice(0, 12);
    if (ids.has(id)) {
      errors.push(`${file}:${line} ignorée — identifiant « ${id} » en double`);
      continue;
    }
    ids.add(id);
    questions.push({ ...q, id });
  }
  return { questions, errors };
}

export class QuestionBank {
  private byId = new Map<string, QuizQuestion>();

  constructor(questions: QuizQuestion[] = []) {
    this.replaceAll(questions);
  }

  /** Remplace tout le contenu (rechargement après une modification dans l'administration). */
  replaceAll(questions: QuizQuestion[]) {
    this.byId = new Map(questions.map((q) => [q.id, q]));
  }

  get size() {
    return this.byId.size;
  }

  get(id: string) {
    return this.byId.get(id);
  }

  /**
   * Thèmes et nombre de questions jouables dans une partie : une fiche ne compte qu'une
   * fois (une seule de ses questions peut sortir par partie).
   */
  themes(): QuizTheme[] {
    const map = new Map<string, QuizTheme>();
    const counted = new Set<string>();
    for (const q of this.byId.values()) {
      const t = map.get(q.themeId) ?? { id: q.themeId, name: q.themeName, count: 0 };
      const key = `${q.themeId}|${q.group ?? q.id}`;
      if (!counted.has(key)) {
        counted.add(key);
        t.count++;
      }
      map.set(q.themeId, t);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }

  /**
   * Tire `count` questions au hasard dans les thèmes demandés (tous si vide), en évitant
   * celles déjà jouées dans le salon tant que possible.
   */
  pick(
    themes: readonly string[],
    count: number,
    alreadyPlayed: ReadonlySet<string>,
  ): QuizQuestion[] {
    const pool = [...this.byId.values()].filter(
      (q) => themes.length === 0 || themes.includes(q.themeId),
    );
    const fresh = shuffle(pool.filter((q) => !alreadyPlayed.has(q.id)));
    const seen = shuffle(pool.filter((q) => alreadyPlayed.has(q.id)));
    // Une seule question par fiche dans une même partie.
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

  /** Charge tous les fichiers .csv et .json d'un dossier (les erreurs sont rapportées, pas levées). */
  static async load(dir: string): Promise<{ bank: QuestionBank; report: LoadReport }> {
    const errors: string[] = [];
    const questions: QuizQuestion[] = [];
    let entries: string[] = [];
    try {
      entries = (await readdir(dir)).filter((f) => /\.(csv|json)$/i.test(f)).sort();
    } catch {
      errors.push(`dossier introuvable : ${dir}`);
    }

    const ids = new Set<string>();
    for (const file of entries) {
      const text = await readFile(path.join(dir, file), "utf8");
      const parsed = parseQuestionFile(file, text);
      errors.push(...parsed.errors);
      for (const q of parsed.questions) {
        if (ids.has(q.id)) {
          errors.push(`${file} : identifiant « ${q.id} » en double (déjà dans un autre fichier)`);
          continue;
        }
        ids.add(q.id);
        questions.push(q);
      }
    }
    return {
      bank: new QuestionBank(questions),
      report: { files: entries.length, questions: questions.length, errors },
    };
  }
}

function shuffle<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}
