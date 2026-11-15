import { describe, expect, it } from "vitest";
import { parseConfig } from "./config";

const valid = {
  POSTGRES_USER: "u",
  POSTGRES_PASSWORD: "p&#@/:?",
  POSTGRES_DB: "db",
  DISCORD_CLIENT_ID: "1571484508996243536",
  DISCORD_CLIENT_SECRET: "secret",
  SESSION_SECRET: "x".repeat(43),
};

describe("configuration", () => {
  it("applique les valeurs par défaut et retire le « / » final de PUBLIC_URL", () => {
    const r = parseConfig({ ...valid, PUBLIC_URL: "https://nakamagames.soratix.fr/" });
    expect(r.success).toBe(true);
    expect(r.data?.PUBLIC_URL).toBe("https://nakamagames.soratix.fr");
    expect(r.data?.API_PORT).toBe(3000);
    expect(r.data?.API_HOST).toBe("127.0.0.1");
  });

  it("ignore la variable PORT imposée par les outils de lancement", () => {
    const r = parseConfig({ ...valid, PORT: "5173" });
    expect(r.data?.API_PORT).toBe(3000);
  });

  it("refuse un secret de session trop court", () => {
    expect(parseConfig({ ...valid, SESSION_SECRET: "court" }).success).toBe(false);
  });

  it("refuse un secret Discord vide", () => {
    expect(parseConfig({ ...valid, DISCORD_CLIENT_SECRET: "" }).success).toBe(false);
  });
});
