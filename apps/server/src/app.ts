import Fastify from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import type { AppContext } from "./context";
import type { User } from "./db/schema";
import { SESSION_COOKIE } from "./auth/sessions";
import { authRoutes, setSessionCookie } from "./auth/routes";
import { userRoutes } from "./users/routes";
import { roomRoutes } from "./rooms/routes";
import { adminRoutes } from "./admin/routes";
import { isAllowedOrigin } from "./http/security";

declare module "fastify" {
  interface FastifyRequest {
    /** Utilisateur connecté (null si anonyme). */
    user: User | null;
    sessionToken: string | null;
  }
}

export const VERSION = process.env.APP_VERSION ?? "dev";

export async function buildApp(ctx: AppContext) {
  const isDev = ctx.config.NODE_ENV === "development";
  const publicOrigin = new URL(ctx.config.PUBLIC_URL).origin;

  const app = Fastify({
    logger: {
      level: ctx.config.LOG_LEVEL,
      // En dev : logs lisibles. En prod : JSON compact (plus léger, exploitable par `docker logs`).
      ...(isDev && {
        transport: { target: "pino-pretty", options: { translateTime: "HH:MM:ss" } },
      }),
      // Jamais de cookies ni de jetons dans les logs.
      redact: ["req.headers.cookie", "req.headers.authorization", 'res.headers["set-cookie"]'],
    },
    // Derrière Caddy : on fait confiance à l'en-tête X-Forwarded-For pour l'IP réelle.
    trustProxy: !isDev,
  });

  // Cookies signés avec SESSION_SECRET (utilisé pour le cookie temporaire de l'OAuth).
  await app.register(cookie, { secret: ctx.config.SESSION_SECRET });
  await app.register(rateLimit, { max: 300, timeWindow: "1 minute" });

  app.decorateRequest("user", null);
  app.decorateRequest("sessionToken", null);

  // Contrôle d'origine (CSRF) puis identification de l'utilisateur à partir du cookie de session.
  app.addHook("onRequest", async (request, reply) => {
    if (!isAllowedOrigin(request.method, request.headers.origin, publicOrigin)) {
      return reply.code(403).send({ error: "origine refusée" });
    }
    const token = request.cookies[SESSION_COOKIE];
    if (!token) return;
    const session = await ctx.sessions.validate(token);
    if (!session) {
      reply.clearCookie(SESSION_COOKIE, { path: "/" });
      return;
    }
    request.user = session.user;
    request.sessionToken = token;
    if (session.renewed) setSessionCookie(ctx, reply, token, session.expiresAt);
  });

  app.get("/api/health", async () => ({ status: "ok", version: VERSION }));

  await app.register(async (scope) => authRoutes(scope, ctx));
  await app.register(async (scope) => userRoutes(scope, ctx));
  await app.register(async (scope) => roomRoutes(scope, ctx));
  await app.register(async (scope) => adminRoutes(scope, ctx));

  return app;
}
