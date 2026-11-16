import type { FastifyInstance } from "fastify";
import {
  isValidRoomCode,
  normalizeRoomCode,
  type PublicRoomSummary,
  type QuizTheme,
  type RoomPreview,
} from "@nakamagames/shared";
import type { AppContext } from "../context";

export async function roomRoutes(app: FastifyInstance, ctx: AppContext) {
  /** Salons publics (non complets), pour l'accueil. */
  app.get("/api/rooms/public", async (): Promise<{ rooms: PublicRoomSummary[] }> => ({
    rooms: ctx.rooms.listPublic(),
  }));

  /** Thèmes du quiz (pour les réglages de partie). */
  app.get("/api/games/quiz/themes", async (): Promise<{ themes: QuizTheme[] }> => ({
    themes: ctx.quiz.bank.themes(),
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
