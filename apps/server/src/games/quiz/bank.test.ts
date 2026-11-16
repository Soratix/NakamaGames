import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { QuestionBank, parseCsv } from "./bank";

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

describe("QuestionBank.load", () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "quiz-"));
    await writeFile(
      path.join(dir, "geo.csv"),
      [
        "Thème;Question;Réponses;Image;Crédit",
        "Géographie;Capitale de l'Australie ?;Canberra;;",
        "Géographie;Quel est ce monument ?;Tour Eiffel|La tour Eiffel;quiz/aB3dE5fG7hJ9kL.webp;Photo X, CC BY 4.0",
        "Géographie;Sans réponse ?;;;",
        "Géographie;Mauvaise image ?;Oui;tour-eiffel.jpg;",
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

  it("charge CSV et JSON, et rapporte les lignes invalides sans planter", async () => {
    const { bank, report } = await QuestionBank.load(dir);
    expect(report.files).toBe(3);
    expect(bank.size).toBe(3);
    expect(report.errors).toHaveLength(4);
    expect(report.errors.join("\n")).toMatch(/geo\.csv:4 .*réponse/);
    expect(report.errors.join("\n")).toMatch(/geo\.csv:5 .*image/);
    expect(report.errors.join("\n")).toMatch(/sci-1.*double/);
    expect(report.errors.join("\n")).toMatch(/casse\.json : JSON invalide/);

    expect(bank.themes()).toEqual([
      { id: "geographie", name: "Géographie", count: 2 },
      { id: "sciences", name: "Sciences", count: 1 },
    ]);
    const eiffel = bank.pick(["geographie"], 10, new Set()).find((q) => q.image);
    expect(eiffel).toMatchObject({
      // « La tour Eiffel » = « Tour Eiffel » une fois l'article retiré : doublon supprimé.
      answers: ["Tour Eiffel"],
      image: "quiz/aB3dE5fG7hJ9kL.webp",
      credit: "Photo X, CC BY 4.0",
    });
  });

  it("évite les questions déjà jouées tant que possible", async () => {
    const { bank } = await QuestionBank.load(dir);
    const all = bank.pick([], 10, new Set());
    const played = new Set(all.slice(0, 2).map((q) => q.id));
    const next = bank.pick([], 1, played);
    expect(played.has(next[0]!.id)).toBe(false);
  });

  // Garde-fou CI : une question invalide dans le dépôt fait échouer les tests (et bloque le déploiement).
  it("tous les fichiers de questions du dépôt sont valides", async () => {
    const { bank, report } = await QuestionBank.load(path.resolve("content/quiz"));
    expect(report.errors, report.errors.join("\n")).toEqual([]);
    expect(bank.size).toBeGreaterThan(0);
  });
});
