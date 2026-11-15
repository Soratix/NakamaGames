import { describe, expect, it } from "vitest";
import { isAllowedOrigin, safeRedirectPath } from "./security";

describe("safeRedirectPath", () => {
  it.each(["/", "/compte", "/r/ABC123?x=1#y"])("accepte le chemin interne %s", (p) => {
    expect(safeRedirectPath(p)).toBe(p);
  });

  it.each([
    "https://evil.com",
    "//evil.com",
    "/\\evil.com",
    "evil.com",
    "",
    "/ok\r\nSet-Cookie: x",
    "/" + "a".repeat(600),
    undefined,
    42,
  ])("refuse %j et renvoie vers l'accueil", (p) => {
    expect(safeRedirectPath(p)).toBe("/");
  });
});

describe("isAllowedOrigin", () => {
  const site = "https://nakamagames.soratix.fr";

  it("laisse passer les lectures (GET/HEAD) quelle que soit l'origine", () => {
    expect(isAllowedOrigin("GET", "https://evil.com", site)).toBe(true);
    expect(isAllowedOrigin("HEAD", undefined, site)).toBe(true);
  });

  it("exige l'origine du site pour les écritures", () => {
    expect(isAllowedOrigin("POST", site, site)).toBe(true);
    expect(isAllowedOrigin("DELETE", "https://evil.com", site)).toBe(false);
    expect(isAllowedOrigin("POST", undefined, site)).toBe(false);
  });
});
