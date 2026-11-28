import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import multipart from "@fastify/multipart";
import type {
  AdminQuestion,
  AdminQuestionList,
  ImageUploadResult,
  ImportResult,
  QuestionInput,
} from "@nakamagames/shared";
import { QUESTION_LIMITS } from "@nakamagames/shared";
import type { AppContext } from "../context";
import { parseQuestionFile, validateQuestion } from "../games/quiz/bank";
import type { QuestionData } from "../games/quiz/service";
import { IMAGE_MAX_INPUT_BYTES, ImageError, processImage, randomImagePath } from "../media/images";
import { LocalMediaStore, assertSafePath } from "../media/store";
import { cardRoutes, sortRoutes, tagRoutes } from "./cards-routes";
import { estimateRoutes } from "./estimate-routes";
import { bluffRoutes } from "./bluff-routes";
import { undercoverRoutes } from "./undercover-routes";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isAdmin(ctx: AppContext, request: FastifyRequest): boolean {
  return !!request.user && ctx.config.ADMIN_DISCORD_IDS.includes(request.user.discordId);
}

/** Formulaire → question validée (tags existants uniquement), ou réponse 400 avec la raison. */
async function parseInput(
  ctx: AppContext,
  body: unknown,
  reply: FastifyReply,
): Promise<QuestionData | null> {
  const input = (body ?? {}) as Partial<QuestionInput>;
  const tagIds = Array.isArray(input.tagIds)
    ? input.tagIds.filter((t): t is string => typeof t === "string" && UUID.test(t))
    : [];
  if (tagIds.length > QUESTION_LIMITS.tags) {
    void reply.code(400).send({ error: `${QUESTION_LIMITS.tags} tags maximum` });
    return null;
  }
  const result = validateQuestion({
    question: input.prompt,
    answers: input.answers,
    image: input.image ?? undefined,
    credit: input.credit || undefined,
  });
  if (!result.ok) {
    void reply.code(400).send({ error: result.reason });
    return null;
  }
  const { tagNames: _names, id: _id, ...data } = result.value;
  return { ...data, tagIds: await ctx.quiz.knownTagIds(tagIds) };
}

function csvCell(value: string): string {
  return /[";\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export async function adminRoutes(app: FastifyInstance, ctx: AppContext) {
  const quiz = ctx.quiz;

  // Images servies par le serveur lui-même quand l'envoi FTP n'est pas configuré.
  if (quiz.media instanceof LocalMediaStore) {
    const root = path.resolve(quiz.media.dir);
    app.get<{ Params: { "*": string } }>("/api/media/*", async (request, reply) => {
      const rel = request.params["*"];
      try {
        assertSafePath(rel);
        const file = path.join(root, rel);
        await stat(file);
        return reply
          .type("image/webp")
          .header("Cache-Control", "public, max-age=31536000, immutable")
          .header("X-Robots-Tag", "noindex")
          .send(createReadStream(file));
      } catch {
        return reply.code(404).send({ error: "not_found" });
      }
    });
  }

  await app.register(async (admin) => {
    await admin.register(multipart, {
      limits: { fileSize: IMAGE_MAX_INPUT_BYTES, files: 1, fields: 5 },
    });

    // Toutes les routes de ce bloc sont réservées aux administrateurs.
    admin.addHook("preHandler", async (request, reply) => {
      if (!request.user) return reply.code(401).send({ error: "non connecté" });
      if (!isAdmin(ctx, request)) return reply.code(403).send({ error: "réservé aux admins" });
    });

    await cardRoutes(admin, ctx);
    await tagRoutes(admin, ctx);
    await sortRoutes(admin, ctx);
    await estimateRoutes(admin, ctx);
    await undercoverRoutes(admin, ctx);
    await bluffRoutes(admin, ctx);

    admin.get("/api/admin/quiz/questions", async (): Promise<AdminQuestionList> => quiz.list());

    admin.post("/api/admin/quiz/questions", async (request, reply) => {
      const data = await parseInput(ctx, request.body, reply);
      if (!data) return;
      const created: AdminQuestion = await quiz.create(data);
      request.log.info({ id: created.id }, "question créée");
      return reply.code(201).send(created);
    });

    admin.put<{ Params: { id: string } }>(
      "/api/admin/quiz/questions/:id",
      async (request, reply) => {
        if (!UUID.test(request.params.id)) return reply.code(404).send({ error: "introuvable" });
        const data = await parseInput(ctx, request.body, reply);
        if (!data) return;
        const updated = await quiz.update(request.params.id, data);
        if (!updated) return reply.code(404).send({ error: "introuvable" });
        return updated;
      },
    );

    admin.delete<{ Params: { id: string } }>(
      "/api/admin/quiz/questions/:id",
      async (request, reply) => {
        if (!UUID.test(request.params.id) || !(await quiz.remove(request.params.id))) {
          return reply.code(404).send({ error: "introuvable" });
        }
        return reply.code(204).send();
      },
    );

    // Envoi d'une image : conversion WebP + nom aléatoire + dépôt sur le serveur de médias.
    admin.post("/api/admin/quiz/images", async (request, reply) => {
      const file = await request.file();
      if (!file) return reply.code(400).send({ error: "Aucun fichier reçu." });
      let buffer: Buffer;
      try {
        buffer = await file.toBuffer();
      } catch {
        return reply.code(413).send({ error: "Image trop lourde (10 Mo maximum)." });
      }
      try {
        const { data, width, height } = await processImage(buffer);
        const image = randomImagePath("quiz");
        await quiz.media.put(image, data);
        const result: ImageUploadResult = {
          image,
          url: quiz.imageUrl(image)!,
          width,
          height,
          bytes: data.length,
        };
        return result;
      } catch (err) {
        if (err instanceof ImageError) return reply.code(400).send({ error: err.message });
        request.log.error({ err }, "envoi d'image échoué");
        return reply
          .code(502)
          .send({ error: "Envoi de l'image vers le serveur de médias échoué." });
      }
    });

    // Import en masse d'un fichier CSV ou JSON.
    admin.post("/api/admin/quiz/import", async (request, reply) => {
      const file = await request.file();
      if (!file) return reply.code(400).send({ error: "Aucun fichier reçu." });
      if (!/\.(csv|json)$/i.test(file.filename)) {
        return reply.code(400).send({ error: "Fichier .csv ou .json attendu." });
      }
      const text = (await file.toBuffer()).toString("utf8");
      const { questions, errors } = parseQuestionFile(file.filename, text);
      const { imported, duplicates } = await quiz.importMany(questions);
      const result: ImportResult = {
        imported,
        errors: [...errors, ...duplicates.map((p) => `déjà présente, ignorée : « ${p} »`)],
      };
      request.log.info({ imported, errors: result.errors.length }, "import de questions");
      return result;
    });

    // Export de toutes les questions (sauvegarde, ou retouche dans un tableur).
    admin.get("/api/admin/quiz/export", async (_request, reply) => {
      const { questions, tags } = await quiz.list();
      const tagName = new Map(tags.map((t) => [t.id, t.name]));
      const lines = [
        "tags;question;reponses;image;credit",
        ...questions.map((q) =>
          [
            q.tagIds
              .map((id) => tagName.get(id))
              .filter(Boolean)
              .join("|"),
            q.prompt,
            q.answers.join("|"),
            q.image ?? "",
            q.credit ?? "",
          ]
            .map(csvCell)
            .join(";"),
        ),
      ];
      return reply
        .type("text/csv; charset=utf-8")
        .header("Content-Disposition", 'attachment; filename="questions-quiz.csv"')
        .send("\uFEFF" + lines.join("\r\n") + "\r\n");
    });
  });
}
