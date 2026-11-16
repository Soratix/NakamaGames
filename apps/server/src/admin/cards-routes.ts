import type { FastifyInstance } from "fastify";
import type { AdminCategory } from "@nakamagames/shared";
import type { AppContext } from "../context";
import { validateCard, validateCategory } from "../games/quiz/cards";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Catégories et fiches (enregistré dans le bloc réservé aux admins de admin/routes.ts).
 */
export async function cardRoutes(admin: FastifyInstance, ctx: AppContext) {
  const quiz = ctx.quiz;

  // --- Catégories ---

  admin.get("/api/admin/quiz/categories", async (): Promise<{ categories: AdminCategory[] }> => ({
    categories: await quiz.listCategories(),
  }));

  const saveCategory = async (id: string | null, body: unknown) => {
    const result = validateCategory(body);
    if (!result.ok) return { status: 400, body: { error: result.reason } };
    const saved = await quiz.saveCategory(id, result.value);
    if (saved === null) return { status: 409, body: { error: "Une catégorie porte déjà ce nom." } };
    if (!saved) return { status: 404, body: { error: "introuvable" } };
    const category = (await quiz.listCategories()).find((c) => c.id === saved.id);
    return { status: id ? 200 : 201, body: category };
  };

  admin.post("/api/admin/quiz/categories", async (request, reply) => {
    const res = await saveCategory(null, request.body);
    return reply.code(res.status).send(res.body);
  });

  admin.put<{ Params: { id: string } }>(
    "/api/admin/quiz/categories/:id",
    async (request, reply) => {
      if (!UUID.test(request.params.id)) return reply.code(404).send({ error: "introuvable" });
      const res = await saveCategory(request.params.id, request.body);
      return reply.code(res.status).send(res.body);
    },
  );

  admin.delete<{ Params: { id: string } }>(
    "/api/admin/quiz/categories/:id",
    async (request, reply) => {
      if (!UUID.test(request.params.id)) return reply.code(404).send({ error: "introuvable" });
      const res = await quiz.removeCategory(request.params.id);
      if (res === "not_empty") {
        return reply.code(409).send({
          error: "Cette catégorie contient des fiches : supprime-les ou déplace-les d'abord.",
        });
      }
      if (res === "not_found") return reply.code(404).send({ error: "introuvable" });
      return reply.code(204).send();
    },
  );

  // --- Fiches ---

  admin.get("/api/admin/quiz/cards", async () => quiz.listCards());

  const saveCard = async (id: string | null, body: unknown) => {
    const categoryId = (body as { categoryId?: unknown } | null)?.categoryId;
    const category =
      typeof categoryId === "string" && UUID.test(categoryId)
        ? await quiz.getCategory(categoryId)
        : undefined;
    const result = validateCard(body, category);
    if (!result.ok) return { status: 400, body: { error: result.reason } };
    const saved = await quiz.saveCard(id, result.value);
    if (!saved) return { status: 404, body: { error: "introuvable" } };
    return { status: id ? 200 : 201, body: saved };
  };

  admin.post("/api/admin/quiz/cards", async (request, reply) => {
    const res = await saveCard(null, request.body);
    return reply.code(res.status).send(res.body);
  });

  admin.put<{ Params: { id: string } }>("/api/admin/quiz/cards/:id", async (request, reply) => {
    if (!UUID.test(request.params.id)) return reply.code(404).send({ error: "introuvable" });
    const res = await saveCard(request.params.id, request.body);
    return reply.code(res.status).send(res.body);
  });

  admin.delete<{ Params: { id: string } }>("/api/admin/quiz/cards/:id", async (request, reply) => {
    if (!UUID.test(request.params.id) || !(await quiz.removeCard(request.params.id))) {
      return reply.code(404).send({ error: "introuvable" });
    }
    return reply.code(204).send();
  });
}
