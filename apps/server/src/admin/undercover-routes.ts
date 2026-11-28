import type { FastifyInstance } from "fastify";
import type { AdminUndercoverPair } from "@nakamagames/shared";
import type { AppContext } from "../context";
import { validatePair } from "../games/undercover/service";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IMPORT_MAX = 100_000;

/** Paires de mots d'Undercover (enregistré dans le bloc réservé aux admins de admin/routes.ts). */
export async function undercoverRoutes(admin: FastifyInstance, ctx: AppContext) {
  const service = ctx.undercover;

  admin.get("/api/admin/undercover/pairs", async (): Promise<{ pairs: AdminUndercoverPair[] }> => ({
    pairs: await service.list(),
  }));

  const save = async (id: string | null, body: unknown) => {
    const result = validatePair(body);
    if (!result.ok) return { status: 400, body: { error: result.reason } };
    const saved = await service.save(id, result.value);
    if (saved === null) return { status: 409, body: { error: "Cette paire existe déjà." } };
    if (!saved) return { status: 404, body: { error: "introuvable" } };
    return { status: id ? 200 : 201, body: saved };
  };

  admin.post("/api/admin/undercover/pairs", async (request, reply) => {
    const res = await save(null, request.body);
    return reply.code(res.status).send(res.body);
  });

  admin.put<{ Params: { id: string } }>(
    "/api/admin/undercover/pairs/:id",
    async (request, reply) => {
      if (!UUID.test(request.params.id)) return reply.code(404).send({ error: "introuvable" });
      const res = await save(request.params.id, request.body);
      return reply.code(res.status).send(res.body);
    },
  );

  admin.delete<{ Params: { id: string } }>(
    "/api/admin/undercover/pairs/:id",
    async (request, reply) => {
      if (!UUID.test(request.params.id) || !(await service.remove(request.params.id))) {
        return reply.code(404).send({ error: "introuvable" });
      }
      return reply.code(204).send();
    },
  );

  /** Ajout en masse : { text: "Chat / Chien\nCafé / Thé" }. */
  admin.post("/api/admin/undercover/import", async (request, reply) => {
    const text = (request.body as { text?: unknown } | null)?.text;
    if (typeof text !== "string" || text.length > IMPORT_MAX) {
      return reply.code(400).send({ error: "Texte manquant ou trop long." });
    }
    return service.importText(text);
  });
}
