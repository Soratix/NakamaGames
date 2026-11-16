import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { MeResponse } from "@nakamagames/shared";
import type { AppContext } from "../context";
import { safeRedirectPath } from "../http/security";
import { isAdmin } from "../admin/routes";
import { toPublicUser, upsertDiscordUser } from "../users/repository";
import { buildAuthorizeUrl, exchangeCode, fetchDiscordUser, revokeToken } from "./discord";
import { SESSION_COOKIE } from "./sessions";

/** Cookie temporaire qui relie le départ vers Discord et le retour (protection CSRF de l'OAuth). */
const OAUTH_COOKIE = "ng_oauth";
const OAUTH_COOKIE_PATH = "/api/auth";

const AUTH_RATE_LIMIT = { rateLimit: { max: 20, timeWindow: "1 minute" } };

export type AuthErrorCode = "cancelled" | "state" | "discord";

export function setSessionCookie(
  ctx: AppContext,
  reply: FastifyReply,
  token: string,
  expires: Date,
) {
  reply.setCookie(SESSION_COOKIE, token, {
    path: "/",
    httpOnly: true, // inaccessible au JavaScript de la page
    secure: ctx.config.NODE_ENV === "production", // HTTPS uniquement en production
    sameSite: "lax", // non envoyé par les requêtes POST venant d'autres sites
    expires,
  });
}

export function clearSessionCookie(reply: FastifyReply) {
  reply.clearCookie(SESSION_COOKIE, { path: "/" });
}

export async function authRoutes(app: FastifyInstance, ctx: AppContext) {
  const isProd = ctx.config.NODE_ENV === "production";

  // 1. Départ : on génère un « state » aléatoire, on le garde dans un cookie signé, et on part chez Discord.
  app.get<{ Querystring: { redirect?: string } }>(
    "/api/auth/discord/login",
    { config: AUTH_RATE_LIMIT },
    async (request, reply) => {
      const state = randomBytes(16).toString("base64url");
      const redirect = safeRedirectPath(request.query.redirect);
      reply.setCookie(OAUTH_COOKIE, `${state}|${redirect}`, {
        path: OAUTH_COOKIE_PATH,
        httpOnly: true,
        secure: isProd,
        sameSite: "lax", // envoyé lors du retour depuis discord.com (navigation GET)
        signed: true,
        maxAge: 10 * 60,
      });
      return reply.redirect(buildAuthorizeUrl(ctx.discord, state));
    },
  );

  // 2. Retour de Discord : on vérifie le state, on échange le code, on lit le profil, on ouvre une session.
  app.get<{ Querystring: { code?: string; state?: string; error?: string } }>(
    "/api/auth/discord/callback",
    { config: AUTH_RATE_LIMIT },
    async (request, reply) => {
      const fail = (code: AuthErrorCode) => reply.redirect(`/?auth_error=${code}`);

      const raw = request.cookies[OAUTH_COOKIE];
      reply.clearCookie(OAUTH_COOKIE, { path: OAUTH_COOKIE_PATH });

      if (request.query.error) return fail("cancelled"); // l'utilisateur a cliqué « Annuler »

      const unsigned = raw ? request.unsignCookie(raw) : null;
      if (!unsigned?.valid || !unsigned.value) return fail("state");
      const sep = unsigned.value.indexOf("|");
      const expectedState = unsigned.value.slice(0, sep);
      const redirect = safeRedirectPath(unsigned.value.slice(sep + 1));
      const { code, state } = request.query;
      if (sep < 0 || !code || !state || state !== expectedState) return fail("state");

      try {
        const accessToken = await exchangeCode(ctx.discord, code);
        const discordUser = await fetchDiscordUser(accessToken);
        revokeToken(ctx.discord, accessToken).catch((err) =>
          request.log.warn({ err }, "révocation du jeton Discord échouée"),
        );

        const user = await upsertDiscordUser(ctx.db, discordUser);
        const session = await ctx.sessions.create(user.id);
        setSessionCookie(ctx, reply, session.token, session.expiresAt);
        request.log.info({ userId: user.id }, "connexion Discord");
        return reply.redirect(redirect);
      } catch (err) {
        request.log.error({ err }, "échec de la connexion Discord");
        return fail("discord");
      }
    },
  );

  app.get("/api/auth/me", async (request): Promise<MeResponse> => {
    return {
      user: request.user ? toPublicUser(request.user) : null,
      isAdmin: isAdmin(ctx, request),
    };
  });

  app.post("/api/auth/logout", async (request, reply) => {
    if (request.sessionToken) await ctx.sessions.delete(request.sessionToken);
    clearSessionCookie(reply);
    return reply.code(204).send();
  });
}
