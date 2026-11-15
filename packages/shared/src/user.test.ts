import { describe, expect, it } from "vitest";
import { discordAvatarUrl } from "./user";

describe("discordAvatarUrl", () => {
  it("utilise l'avatar personnalisé en WebP", () => {
    expect(discordAvatarUrl("80351110224678912", "8342729096ea3675442027381ff50dfe")).toBe(
      "https://cdn.discordapp.com/avatars/80351110224678912/8342729096ea3675442027381ff50dfe.webp?size=128",
    );
  });

  it("garde le GIF pour les avatars animés", () => {
    expect(discordAvatarUrl("1", "a_abc", 64)).toBe(
      "https://cdn.discordapp.com/avatars/1/a_abc.gif?size=64",
    );
  });

  it("calcule l'avatar par défaut à partir de l'identifiant", () => {
    // (80351110224678912 >> 22) % 6 = 19157197529 % 6 = 5
    expect(discordAvatarUrl("80351110224678912", null)).toBe(
      "https://cdn.discordapp.com/embed/avatars/5.png",
    );
  });
});
