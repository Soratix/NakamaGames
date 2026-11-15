import { describe, expect, it } from "vitest";
import { buildAuthorizeUrl } from "./discord";
import { generateToken, hashToken } from "./sessions";

describe("buildAuthorizeUrl", () => {
  it("ne demande que le scope identify et transmet le state", () => {
    const url = new URL(
      buildAuthorizeUrl(
        {
          clientId: "123",
          clientSecret: "s",
          redirectUri: "http://localhost:5173/api/auth/discord/callback",
        },
        "etat-aleatoire",
      ),
    );
    expect(url.origin + url.pathname).toBe("https://discord.com/oauth2/authorize");
    expect(url.searchParams.get("scope")).toBe("identify");
    expect(url.searchParams.get("state")).toBe("etat-aleatoire");
    expect(url.searchParams.get("client_id")).toBe("123");
    expect(url.searchParams.get("redirect_uri")).toBe(
      "http://localhost:5173/api/auth/discord/callback",
    );
  });
});

describe("jetons de session", () => {
  it("génère des jetons aléatoires de 256 bits", () => {
    const a = generateToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateToken()).not.toBe(a);
  });

  it("ne stocke qu'une empreinte SHA-256 stable", () => {
    expect(hashToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
