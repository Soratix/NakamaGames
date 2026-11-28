import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ESTIMATE_LIMITS, QUESTION_LIMITS } from "@nakamagames/shared";
import type { AppContext } from "../context";
import { IMAGE_PATH } from "../games/quiz/bank";
import type { EstimateData } from "../games/quiz/service";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .nullish()
    .transform((v) => v || null);

const EstimateSchema = z.object({
  tagIds: z.array(z.uuid()).max(QUESTION_LIMITS.tags, "un seul tag"),
  prompt: z
    .string({ error: "question manquante" })
    .trim()
    .min(3, "question manquante")
    .max(QUESTION_LIMITS.prompt, "question trop longue"),
  answer: z
    .number({ error: "réponse (nombre) manquante" })
    .refine((n) => Number.isFinite(n) && Math.abs(n) <= ESTIMATE_LIMITS.maxAbs, "réponse invalide"),
  unit: optionalText(ESTIMATE_LIMITS.unit, "unité trop longue"),
  mode: z.enum(["percent", "absolute"], { error: "type d'écart invalide" }),
  tolerance: z
    .number({ error: "tolérance manquante" })
    .refine((n) => Number.isFinite(n) && n > 0, "tolérance positive attendue"),
  detail: optionalText(ESTIMATE_LIMITS.detail, "précision trop longue"),
  image: z
    .string()
    .regex(IMAGE_PATH, "image invalide")
    .nullish()
    .transform((v) => v || null),
  credit: optionalText(QUESTION_LIMITS.credit, "crédit trop long"),
});

/** Valide une question d'estimation (formulaire d'administration). */
export function validateEstimate(
  raw: unknown,
  isKnownTag: (id: string) => boolean,
): { ok: true; value: EstimateData } | { ok: false; reason: string } {
  const parsed = EstimateSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, reason: parsed.error.issues.map((i) => i.message).join(", ") };
  }
  const e = parsed.data;
  if (e.mode === "percent") {
    if (e.answer === 0) {
      return {
        ok: false,
        reason: "écart en % impossible quand la réponse vaut 0 : choisis un écart en unités",
      };
    }
    const { min, max } = ESTIMATE_LIMITS.percent;
    if (e.tolerance < min || e.tolerance > max) {
      return { ok: false, reason: `tolérance entre ${min} et ${max} %` };
    }
  }
  return { ok: true, value: { ...e, tagIds: [...new Set(e.tagIds)].filter(isKnownTag) } };
}

/** Questions d'estimation (réponse chiffrée, le plus proche marque le plus). */
export async function estimateRoutes(admin: FastifyInstance, ctx: AppContext) {
  const quiz = ctx.quiz;

  admin.get("/api/admin/quiz/estimates", async () => quiz.listEstimates());

  const save = async (id: string | null, body: unknown) => {
    const result = validateEstimate(body, (t) => quiz.bank.hasTag(t));
    if (!result.ok) return { status: 400, body: { error: result.reason } };
    const saved = await quiz.saveEstimate(id, result.value);
    if (!saved) return { status: 404, body: { error: "introuvable" } };
    return { status: id ? 200 : 201, body: saved };
  };

  admin.post("/api/admin/quiz/estimates", async (request, reply) => {
    const res = await save(null, request.body);
    return reply.code(res.status).send(res.body);
  });

  admin.put<{ Params: { id: string } }>("/api/admin/quiz/estimates/:id", async (request, reply) => {
    if (!UUID.test(request.params.id)) return reply.code(404).send({ error: "introuvable" });
    const res = await save(request.params.id, request.body);
    return reply.code(res.status).send(res.body);
  });

  admin.delete<{ Params: { id: string } }>(
    "/api/admin/quiz/estimates/:id",
    async (request, reply) => {
      if (!UUID.test(request.params.id) || !(await quiz.removeEstimate(request.params.id))) {
        return reply.code(404).send({ error: "introuvable" });
      }
      return reply.code(204).send();
    },
  );
}
