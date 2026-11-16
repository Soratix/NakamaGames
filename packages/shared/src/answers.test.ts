import { describe, expect, it } from "vitest";
import { editDistance, isCorrectAnswer, normalizeAnswer, revealsAnswer } from "./answers";

describe("normalizeAnswer", () => {
  it.each([
    ["Les Misérables", "miserables"],
    ["L'Étranger", "etranger"],
    ["  Saint-Exupéry !", "saint exupery"],
    ["Cœur", "coeur"],
    ["Tom & Jerry", "tom et jerry"],
    ["The Beatles", "beatles"],
  ])("%s → %s", (input, expected) => {
    expect(normalizeAnswer(input)).toBe(expected);
  });
});

describe("editDistance", () => {
  it("compte une inversion de deux lettres comme une seule faute", () => {
    expect(editDistance("canberra", "cnaberra")).toBe(1);
  });
  it("s'arrête tôt au-delà du maximum", () => {
    expect(editDistance("abcdef", "uvwxyz", 1)).toBe(2);
  });
});

describe("isCorrectAnswer", () => {
  const ok = (input: string, ...accepted: string[]) =>
    expect(isCorrectAnswer(input, accepted), `${input} ~ ${accepted}`).toBe(true);
  const ko = (input: string, ...accepted: string[]) =>
    expect(isCorrectAnswer(input, accepted), `${input} ≁ ${accepted}`).toBe(false);

  it("ignore accents, majuscules, articles et ponctuation", () => {
    ok("les miserables", "Les Misérables");
    ok("ETRANGER", "L'Étranger");
    ok("saint exupery", "Antoine de Saint-Exupéry", "Saint-Exupéry");
    ok("newyork", "New York");
  });

  it("tolère les fautes de frappe selon la longueur", () => {
    ok("Canbera", "Canberra"); // 1 faute sur 8 lettres
    ok("Misérabels", "Les Misérables"); // inversion
    ok("Pari", "Paris"); // 1 faute sur 5
    ko("Pa", "Paris");
    ko("Rome", "Oslo");
  });

  it("n'accepte aucune faute sur les réponses très courtes", () => {
    ok("Or", "Or");
    ko("Os", "Or");
  });

  it("exige les nombres exacts", () => {
    ok("1789", "1789");
    ko("1798", "1789");
    ko("1788", "1789");
  });

  it("accepte n'importe laquelle des réponses alternatives", () => {
    ok("Hugo", "Victor Hugo", "Hugo");
  });

  it("refuse une proposition vide", () => {
    ko("   ", "Paris");
    ko("!!!", "Paris");
  });
});

describe("revealsAnswer", () => {
  it("détecte la réponse dans une phrase", () => {
    expect(revealsAnswer("je crois que c'est Canberra non ?", ["Canberra"])).toBe(true);
    expect(revealsAnswer("Canbera", ["Canberra"])).toBe(true);
  });
  it("laisse passer les messages sans rapport", () => {
    expect(revealsAnswer("trop dur celle-là", ["Canberra"])).toBe(false);
  });
});
