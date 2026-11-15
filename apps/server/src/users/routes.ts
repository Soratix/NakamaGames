import type { FastifyInstance } from "fastify";
import type { AppContext } from "../context";
import { clearSessionCookie } from "../auth/routes";
import { deleteUser } from "./repository";

export async function userRoutes(app: FastifyInstance, ctx: AppContext) {
  // Suppression du compte et de toutes les données associées (droit à l'effacement).
  app.delete("/api/me", async (request, reply) => {
    if (!request.user) return reply.code(401).send({ error: "non connecté" });
    await deleteUser(ctx.db, request.user.id);
    request.log.info({ userId: request.user.id }, "compte supprimé");
    clearSessionCookie(reply);
    return reply.code(204).send();
  });
}
