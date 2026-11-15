import type { MeResponse } from "@nakamagames/shared";

// Petites fonctions d'appel à l'API. Les cookies de session (même origine) partent automatiquement.

export class ApiError extends Error {
  constructor(public readonly status: number) {
    super(`Erreur API ${status}`);
  }
}

async function request(method: string, path: string): Promise<Response> {
  const res = await fetch(path, { method, headers: { Accept: "application/json" } });
  if (!res.ok) throw new ApiError(res.status);
  return res;
}

export const api = {
  me: async (): Promise<MeResponse> => (await request("GET", "/api/auth/me")).json(),
  logout: async () => void (await request("POST", "/api/auth/logout")),
  deleteAccount: async () => void (await request("DELETE", "/api/me")),
};

/** Lien de connexion : navigation complète vers le serveur, qui redirige vers Discord. */
export function discordLoginUrl(returnTo: string = window.location.pathname): string {
  return `/api/auth/discord/login?redirect=${encodeURIComponent(returnTo)}`;
}
