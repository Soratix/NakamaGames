import { describe, expect, it } from "vitest";
import { discordAvatarUrl } from "./user";
import { hostCanStartGame } from "./rooms";

describe("hostCanStartGame", () => {
  const player = (id: string, isGuest: boolean) => ({
    id,
    displayName: id,
    avatarUrl: null,
    isGuest,
    connected: true,
    joinedAt: 0,
  });

  it("autorise un hôte avec compte et refuse un hôte invité", () => {
    const players = [player("a", false), player("g", true)];
    expect(hostCanStartGame({ hostId: "a", players })).toBe(true);
    expect(hostCanStartGame({ hostId: "g", players })).toBe(false);
  });
});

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
