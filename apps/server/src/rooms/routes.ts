import type { FastifyInstance } from "fastify";
import {
  isValidRoomCode,
  normalizeRoomCode,
  type PublicRoomSummary,
  type QuizTag,
  type RoomPreview,
} from "@nakamagames/shared";
import type { AppContext } from "../context";

export async function roomRoutes(app: FastifyInstance, ctx: AppContext) {
  /** Salons publics (non complets), pour l'accueil. */
  app.get("/api/rooms/public", async (): Promise<{ rooms: PublicRoomSummary[] }> => ({
    rooms: ctx.rooms.listPublic(),
  }));

  /** Tags du quiz utilisés par au moins une question (pour les réglages de partie). */
  app.get("/api/games/quiz/tags", async (): Promise<{ tags: QuizTag[]; total: number }> => ({
    tags: ctx.quiz.bank.tags(),
    total: ctx.quiz.bank.count(),
  }));

  /** Nombre de questions jouables pour un filtre (?include=id,id&exclude=id). */
  app.get<{ Querystring: { include?: string; exclude?: string } }>(
    "/api/games/quiz/count",
    async (request): Promise<{ count: number }> => {
      const list = (v?: string) => (v ? v.split(",").slice(0, 100) : []);
      return {
        count: ctx.quiz.bank.count({
          includeTags: list(request.query.include),
          excludeTags: list(request.query.exclude),
        }),
      };
    },
  );

  /** Nombre de paires de mots d'Undercover (pour les réglages de partie). */
  app.get("/api/games/undercover/count", async (): Promise<{ count: number }> => ({
    count: ctx.undercover.words.size,
  }));

  /** Nombre de mots du Bluff (pour les réglages de partie). */
  app.get("/api/games/bluff/count", async (): Promise<{ count: number }> => ({
    count: ctx.bluff.words.size,
  }));

  /** Aperçu d'un salon avant de le rejoindre (lien d'invitation). */
  app.get<{ Params: { code: string } }>(
    "/api/rooms/:code",
    async (request, reply): Promise<RoomPreview | void> => {
      const code = normalizeRoomCode(request.params.code);
      const preview = isValidRoomCode(code) ? ctx.rooms.preview(code) : undefined;
      if (!preview) return reply.code(404).send({ error: "not_found" });
      return preview;
    },
  );
}
