import type { FastifyInstance } from "fastify";
import { QUESTION_LIMITS, type AdminCategory, type AdminTag } from "@nakamagames/shared";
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
    const result = validateCard(body, category, (t) => quiz.bank.hasTag(t));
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

/** Tags (liste gérée par les admins ; les questions et fiches en portent plusieurs). */
export async function tagRoutes(admin: FastifyInstance, ctx: AppContext) {
  const quiz = ctx.quiz;
  const TagName = (body: unknown) => {
    const name = (body as { name?: unknown } | null)?.name;
    if (typeof name !== "string") return null;
    const clean = name.replace(/\s+/g, " ").trim();
    return clean.length >= 1 && clean.length <= QUESTION_LIMITS.tag ? clean : null;
  };

  admin.get("/api/admin/quiz/tags", async (): Promise<{ tags: AdminTag[] }> => ({
    tags: await quiz.listTags(),
  }));

  const save = async (id: string | null, body: unknown) => {
    const name = TagName(body);
    if (!name) {
      return {
        status: 400,
        body: { error: `Nom de tag : 1 à ${QUESTION_LIMITS.tag} caractères.` },
      };
    }
    const saved = await quiz.saveTag(id, name);
    if (saved === null) return { status: 409, body: { error: "Ce tag existe déjà." } };
    if (!saved) return { status: 404, body: { error: "introuvable" } };
    const tag = (await quiz.listTags()).find((t) => t.id === saved.id);
    return { status: id ? 200 : 201, body: tag };
  };

  admin.post("/api/admin/quiz/tags", async (request, reply) => {
    const res = await save(null, request.body);
    return reply.code(res.status).send(res.body);
  });

  admin.put<{ Params: { id: string } }>("/api/admin/quiz/tags/:id", async (request, reply) => {
    if (!UUID.test(request.params.id)) return reply.code(404).send({ error: "introuvable" });
    const res = await save(request.params.id, request.body);
    return reply.code(res.status).send(res.body);
  });

  admin.delete<{ Params: { id: string } }>("/api/admin/quiz/tags/:id", async (request, reply) => {
    if (!UUID.test(request.params.id) || !(await quiz.removeTag(request.params.id))) {
      return reply.code(404).send({ error: "introuvable" });
    }
    return reply.code(204).send();
  });
}
