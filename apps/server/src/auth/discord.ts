import { z } from "zod";

// Client minimal pour l'OAuth2 Discord (flux « authorization code »).
// Doc : https://discord.com/developers/docs/topics/oauth2

const DISCORD_API = "https://discord.com/api/v10";
const AUTHORIZE_URL = "https://discord.com/oauth2/authorize";
const TIMEOUT_MS = 10_000;

export interface DiscordOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

const TokenResponse = z.object({ access_token: z.string(), token_type: z.string() });

const DiscordUser = z.object({
  id: z.string().regex(/^\d+$/),
  username: z.string(),
  global_name: z.string().nullish(),
  avatar: z.string().nullish(),
});
export type DiscordUser = z.infer<typeof DiscordUser>;

export class DiscordError extends Error {}

/** URL vers laquelle on redirige le navigateur pour demander l'autorisation à l'utilisateur. */
export function buildAuthorizeUrl(cfg: DiscordOAuthConfig, state: string): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: cfg.clientId,
    // « identify » uniquement : identifiant, pseudo, avatar. Ni email, ni serveurs, ni amis.
    scope: "identify",
    redirect_uri: cfg.redirectUri,
    state,
    // Ne pas redemander l'autorisation si l'utilisateur l'a déjà accordée.
    prompt: "none",
  });
  return `${AUTHORIZE_URL}?${params}`;
}

function form(data: Record<string, string>) {
  return {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(data),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  } satisfies RequestInit;
}

/** Échange le code reçu au retour de Discord contre un jeton d'accès (de courte durée). */
export async function exchangeCode(cfg: DiscordOAuthConfig, code: string): Promise<string> {
  const res = await fetch(
    `${DISCORD_API}/oauth2/token`,
    form({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      grant_type: "authorization_code",
      code,
      redirect_uri: cfg.redirectUri,
    }),
  );
  if (!res.ok) throw new DiscordError(`échange du code refusé (${res.status})`);
  return TokenResponse.parse(await res.json()).access_token;
}

export async function fetchDiscordUser(accessToken: string): Promise<DiscordUser> {
  const res = await fetch(`${DISCORD_API}/users/@me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new DiscordError(`lecture du profil refusée (${res.status})`);
  return DiscordUser.parse(await res.json());
}

/** Révoque le jeton : on n'en a plus besoin une fois le profil lu, inutile de le laisser valide. */
export async function revokeToken(cfg: DiscordOAuthConfig, accessToken: string): Promise<void> {
  const res = await fetch(
    `${DISCORD_API}/oauth2/token/revoke`,
    form({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      token: accessToken,
      token_type_hint: "access_token",
    }),
  );
  if (!res.ok) throw new DiscordError(`révocation refusée (${res.status})`);
}
