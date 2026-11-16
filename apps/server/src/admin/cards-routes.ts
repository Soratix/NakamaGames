import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  QUESTION_LIMITS,
  SORT_LIMITS,
  type AdminCategory,
  type AdminTag,
} from "@nakamagames/shared";
import { IMAGE_PATH } from "../games/quiz/bank";
import type { SortData } from "../games/quiz/service";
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

const SortItemSchema = z.object({
  id: z
    .string()
    .regex(/^[a-z0-9]{1,16}$/)
    .optional(),
  text: z.string().trim().max(SORT_LIMITS.text, "texte d'élément trop long").nullish(),
  image: z.string().regex(IMAGE_PATH, "image invalide").nullish(),
  detail: z.string().trim().max(SORT_LIMITS.detail, "détail trop long").nullish(),
});

const SortSchema = z.object({
  tagIds: z.array(z.uuid()).max(QUESTION_LIMITS.tags, "un seul tag"),
  prompt: z
    .string({ error: "consigne manquante" })
    .trim()
    .min(3, "consigne manquante")
    .max(QUESTION_LIMITS.prompt, "consigne trop longue"),
  items: z
    .array(SortItemSchema, { error: "éléments manquants" })
    .min(SORT_LIMITS.minItems, `au moins ${SORT_LIMITS.minItems} éléments`)
    .max(SORT_LIMITS.maxItems, `${SORT_LIMITS.maxItems} éléments maximum`),
});

/** Valide une question de tri : chaque élément est un texte et/ou une image. */
export function validateSort(
  raw: unknown,
  isKnownTag: (id: string) => boolean,
): { ok: true; value: SortData } | { ok: false; reason: string } {
  const parsed = SortSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, reason: parsed.error.issues.map((i) => i.message).join(", ") };
  }
  const ids = new Set<string>();
  const items: SortData["items"] = [];
  for (const [n, item] of parsed.data.items.entries()) {
    const text = item.text || null;
    const image = item.image || null;
    if (!text && !image) return { ok: false, reason: `élément ${n + 1} : texte ou image attendu` };
    let id = item.id && !ids.has(item.id) ? item.id : randomBytes(4).toString("hex");
    while (ids.has(id)) id = randomBytes(4).toString("hex");
    ids.add(id);
    items.push({ id, text, image, detail: item.detail || null });
  }
  return {
    ok: true,
    value: {
      tagIds: [...new Set(parsed.data.tagIds)].filter(isKnownTag),
      prompt: parsed.data.prompt,
      items,
    },
  };
}

/** Questions de tri (éléments à remettre dans l'ordre). */
export async function sortRoutes(admin: FastifyInstance, ctx: AppContext) {
  const quiz = ctx.quiz;

  admin.get("/api/admin/quiz/sorts", async () => quiz.listSorts());

  const save = async (id: string | null, body: unknown) => {
    const result = validateSort(body, (t) => quiz.bank.hasTag(t));
    if (!result.ok) return { status: 400, body: { error: result.reason } };
    const saved = await quiz.saveSort(id, result.value);
    if (!saved) return { status: 404, body: { error: "introuvable" } };
    return { status: id ? 200 : 201, body: saved };
  };

  admin.post("/api/admin/quiz/sorts", async (request, reply) => {
    const res = await save(null, request.body);
    return reply.code(res.status).send(res.body);
  });

  admin.put<{ Params: { id: string } }>("/api/admin/quiz/sorts/:id", async (request, reply) => {
    if (!UUID.test(request.params.id)) return reply.code(404).send({ error: "introuvable" });
    const res = await save(request.params.id, request.body);
    return reply.code(res.status).send(res.body);
  });

  admin.delete<{ Params: { id: string } }>("/api/admin/quiz/sorts/:id", async (request, reply) => {
    if (!UUID.test(request.params.id) || !(await quiz.removeSort(request.params.id))) {
      return reply.code(404).send({ error: "introuvable" });
    }
    return reply.code(204).send();
  });
}
