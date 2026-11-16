import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { QuestionBank, parseCsv, parseQuestionDir } from "./bank";

describe("parseCsv", () => {
  it("gère le séparateur « ; », les guillemets et les retours à la ligne", () => {
    const rows = parseCsv('\uFEFFa;b;c\r\n1;"deux; et ""trois""";"ligne\nsuite"\n\n');
    expect(rows).toEqual([
      ["a", "b", "c"],
      ["1", 'deux; et "trois"', "ligne\nsuite"],
    ]);
  });

  it("détecte le séparateur « , »", () => {
    expect(parseCsv("a,b\n1,2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});

describe("lecture des fichiers de questions", () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "quiz-"));
    await writeFile(
      path.join(dir, "geo.csv"),
      [
        "Tags;Question;Réponses;Image;Crédit",
        "Géographie;Capitale de l'Australie ?;Canberra;;",
        "Monuments;Quel est ce monument ?;Tour Eiffel|La tour Eiffel;quiz/aB3dE5fG7hJ9kL.webp;Photo X, CC BY 4.0",
        "Géographie;Sans réponse ?;;;",
        "Géographie;Mauvaise image ?;Oui;tour-eiffel.jpg;",
        "Géographie|Histoire;Deux tags ?;Oui;;",
      ].join("\n"),
    );
    await writeFile(
      path.join(dir, "sciences.json"),
      JSON.stringify({
        theme: "Sciences",
        questions: [
          { id: "sci-1", question: "Symbole de l'or ?", answers: ["Au"] },
          { id: "sci-1", question: "Doublon ?", answers: "Oui" },
        ],
      }),
    );
    await writeFile(path.join(dir, "casse.json"), "{ pas du json");
  });

  afterAll(() => rm(dir, { recursive: true, force: true }));

  it("lit CSV et JSON (un tag, ancien en-tête « theme »), rapporte les lignes invalides", async () => {
    const { questions, errors, files } = await parseQuestionDir(dir);
    expect(files).toBe(3);
    expect(questions).toHaveLength(3);
    expect(errors).toHaveLength(5);
    const report = errors.join("\n");
    expect(report).toMatch(/geo\.csv:4 .*réponse/);
    expect(report).toMatch(/geo\.csv:5 .*image/);
    expect(report).toMatch(/sci-1.*double/);
    expect(report).toMatch(/geo.csv:6 .*1 tags maximum/);
    expect(report).toMatch(/casse\.json : JSON invalide/);

    expect(questions.find((q) => q.image)).toMatchObject({
      tagNames: ["Monuments"],
      // « La tour Eiffel » = « Tour Eiffel » une fois l'article retiré : doublon supprimé.
      answers: ["Tour Eiffel"],
      image: "quiz/aB3dE5fG7hJ9kL.webp",
      credit: "Photo X, CC BY 4.0",
    });
    expect(questions.find((q) => q.prompt === "Symbole de l'or ?")?.tagNames).toEqual(["Sciences"]);
  });

  // Garde-fou CI : une question invalide dans le dépôt fait échouer les tests (et bloque le déploiement).
  it("tous les fichiers de questions du dépôt sont valides", async () => {
    const { questions, errors } = await parseQuestionDir(path.resolve("content/quiz"));
    expect(errors, errors.join("\n")).toEqual([]);
    expect(questions.length).toBeGreaterThan(0);
  });
});

describe("QuestionBank : filtre de tags", () => {
  const tags = [
    { id: "manga", name: "Manga" },
    { id: "film", name: "Film" },
    { id: "sport", name: "Sport" },
  ];
  const q = (id: string, ...t: string[]) => ({
    id,
    tags: t,
    prompt: id,
    answers: ["x"],
    image: null,
    credit: null,
  });
  const bank = new QuestionBank(
    [
      q("naruto", "manga"),
      q("akira", "manga", "film"),
      q("titanic", "film"),
      q("foot", "sport"),
      q("libre"),
    ],
    tags,
  );
  const ids = (include: string[], exclude: string[]) =>
    bank
      .pick({ includeTags: include, excludeTags: exclude }, 10, new Set())
      .map((x) => x.id)
      .sort();

  it("sans filtre : toutes les questions, y compris sans tag", () => {
    expect(ids([], [])).toEqual(["akira", "foot", "libre", "naruto", "titanic"]);
  });

  it("inclus : au moins un tag inclus", () => {
    expect(ids(["manga"], [])).toEqual(["akira", "naruto"]);
    expect(ids(["manga", "sport"], [])).toEqual(["akira", "foot", "naruto"]);
  });

  it("exclus : aucune question portant un tag exclu, même si elle a un tag inclus", () => {
    expect(ids(["manga"], ["film"])).toEqual(["naruto"]);
    expect(ids([], ["sport"])).toEqual(["akira", "libre", "naruto", "titanic"]);
  });

  it("compte les questions par tag et pour un filtre", () => {
    expect(bank.tags()).toEqual([
      { id: "film", name: "Film", count: 2 },
      { id: "manga", name: "Manga", count: 2 },
      { id: "sport", name: "Sport", count: 1 },
    ]);
    expect(bank.count({ includeTags: ["manga"], excludeTags: ["film"] })).toBe(1);
  });

  it("évite les questions déjà jouées tant que possible", () => {
    const played = new Set(["naruto", "akira", "titanic", "foot"]);
    expect(bank.pick({ includeTags: [], excludeTags: [] }, 1, played)[0]?.id).toBe("libre");
  });
});
