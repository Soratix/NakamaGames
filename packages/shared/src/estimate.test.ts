import { describe, expect, it } from "vitest";
import { formatEstimate, formatEstimateGap, parseEstimate, quizEstimatePoints } from "./estimate";

describe("parseEstimate", () => {
  it("nombres simples et signes", () => {
    expect(parseEstimate("1889")).toBe(1889);
    expect(parseEstimate("  42 ")).toBe(42);
    expect(parseEstimate("-300")).toBe(-300);
    expect(parseEstimate("−12")).toBe(-12);
    expect(parseEstimate("0")).toBe(0);
  });

  it("séparateurs de milliers", () => {
    expect(parseEstimate("1 700 000")).toBe(1_700_000);
    expect(parseEstimate("1\u202f700\u00a0000")).toBe(1_700_000);
    expect(parseEstimate("1'700'000")).toBe(1_700_000);
    expect(parseEstimate("1.700.000")).toBe(1_700_000);
    expect(parseEstimate("1,700,000")).toBe(1_700_000);
    expect(parseEstimate("1.500")).toBe(1500);
  });

  it("décimales (virgule française ou point)", () => {
    expect(parseEstimate("42,195")).toBe(42.195);
    expect(parseEstimate("3.14")).toBe(3.14);
    expect(parseEstimate("0.500")).toBe(0.5);
    expect(parseEstimate("1.234,5")).toBe(1234.5);
    expect(parseEstimate("1,234.5")).toBe(1234.5);
    expect(parseEstimate("12.")).toBe(12);
  });

  it("multiplicateurs", () => {
    expect(parseEstimate("1,5 k")).toBe(1500);
    expect(parseEstimate("1.5k")).toBe(1500);
    expect(parseEstimate("2 M")).toBe(2_000_000);
    expect(parseEstimate("3 millions")).toBe(3_000_000);
    expect(parseEstimate("1,2 milliard")).toBe(1_200_000_000);
    expect(parseEstimate("1,1 k")).toBe(1100);
  });

  it("unité ignorée (le « m » minuscule n'est pas un million)", () => {
    expect(parseEstimate("330 m")).toBe(330);
    expect(parseEstimate("1665 marches")).toBe(1665);
    expect(parseEstimate("300000 km/s")).toBe(300_000);
    expect(parseEstimate("environ 200")).toBe(200);
    expect(parseEstimate("~ 50 %")).toBe(50);
  });

  it("refuse ce qui n'est pas un nombre", () => {
    for (const bad of ["", "abc", "mille", "1o00", "12 34a5", "1,2,3", "1.23.4"]) {
      expect(parseEstimate(bad), bad).toBeNull();
    }
    expect(parseEstimate("9".repeat(20))).toBeNull();
  });
});

describe("quizEstimatePoints", () => {
  const pct = { answer: 1000, mode: "percent" as const, tolerance: 50 };

  it("courbe indulgente près du but, en %", () => {
    expect(quizEstimatePoints(1000, pct)).toBe(100);
    expect(quizEstimatePoints(1100, pct)).toBe(96); // 10 %
    expect(quizEstimatePoints(750, pct)).toBe(75); // 25 %
    expect(quizEstimatePoints(1400, pct)).toBe(36); // 40 %
    expect(quizEstimatePoints(1500, pct)).toBe(0); // 50 % : tolérance atteinte
    expect(quizEstimatePoints(5000, pct)).toBe(0);
  });

  it("écart en unités (années)", () => {
    const year = { answer: 1889, mode: "absolute" as const, tolerance: 20 };
    expect(quizEstimatePoints(1889, year)).toBe(100);
    expect(quizEstimatePoints(1899, year)).toBe(75);
    expect(quizEstimatePoints(1879, year)).toBe(75);
    expect(quizEstimatePoints(1909, year)).toBe(0);
  });

  it("cas limites", () => {
    expect(quizEstimatePoints(0, { answer: 0, mode: "percent", tolerance: 50 })).toBe(100);
    expect(quizEstimatePoints(1, { answer: 0, mode: "percent", tolerance: 50 })).toBe(0);
    expect(quizEstimatePoints(Number.NaN, pct)).toBe(0);
  });
});

describe("affichage", () => {
  it("nombres à la française", () => {
    expect(formatEstimate(1_700_000)).toBe("1\u00a0700\u00a0000");
    expect(formatEstimate(42.195, "km")).toBe("42,195\u00a0km");
    // Pas d'espace dans un nombre de 4 chiffres (ann\u00e9es, \u00ab 1665 marches \u00bb).
    expect(formatEstimate(1996)).toBe("1996");
    expect(formatEstimate(-1665)).toBe("-1665");
    expect(formatEstimate(12_345)).toBe("12\u00a0345");
  });

  it("écart lisible", () => {
    const pct = { answer: 1000, mode: "percent" as const, tolerance: 50 };
    expect(formatEstimateGap(1000, pct)).toBe("exact");
    expect(formatEstimateGap(1250, pct)).toBe("+25\u00a0%");
    expect(formatEstimateGap(995, pct)).toBe("−0,5\u00a0%");
    expect(formatEstimateGap(1880, { answer: 1889, mode: "absolute", tolerance: 20 })).toBe("−9");
  });
});
