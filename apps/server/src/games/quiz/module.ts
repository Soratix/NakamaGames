import { z } from "zod";
import { DEFAULT_QUIZ_SETTINGS, QUIZ_LIMITS, type QuizSettings } from "@nakamagames/shared";
import { RoomError } from "../../rooms/room";
import type { GameModule } from "../types";
import type { QuestionBank } from "./bank";
import { DEFAULT_TIMINGS, QuizGame, type QuizTimings } from "./game";

const PLAYED_KEY = "quiz:played";
const PLAYED_MEMORY = 500;

const SettingsPatch = z
  .object({
    questionCount: z
      .number()
      .int()
      .min(QUIZ_LIMITS.questionCount.min)
      .max(QUIZ_LIMITS.questionCount.max),
    timePerQuestion: z
      .number()
      .int()
      .min(QUIZ_LIMITS.timePerQuestion.min)
      .max(QUIZ_LIMITS.timePerQuestion.max),
    scoring: z.enum(["speed", "fixed"]),
    showGuesses: z.boolean(),
    includeTags: z.array(z.string().max(80)).max(100),
    excludeTags: z.array(z.string().max(80)).max(100),
  })
  .partial()
  .strict();

export interface QuizModuleOptions {
  bank: QuestionBank;
  /** Base des URL d'images, ex. https://media.soratix.fr */
  mediaBaseUrl: string;
  timings?: QuizTimings;
}

export function createQuizModule({ bank, mediaBaseUrl, timings }: QuizModuleOptions): GameModule {
  const base = mediaBaseUrl.replace(/\/+$/, "");
  const mediaUrl = (path: string) => `${base}/${path}`;

  return {
    id: "quiz",

    defaultSettings: () => ({ ...DEFAULT_QUIZ_SETTINGS, includeTags: [], excludeTags: [] }),

    mergeSettings(current, patch) {
      const parsed = SettingsPatch.safeParse(patch);
      if (!parsed.success) throw new RoomError("invalid");
      const next: QuizSettings = { ...(current as QuizSettings), ...parsed.data };
      // On ne garde que les tags existants (dédoublonnés) ; un tag ne peut pas être à la fois
      // inclus et exclu : la dernière modification l'emporte.
      const clean = (list: string[]) => [...new Set(list)].filter((t) => bank.hasTag(t));
      next.includeTags = clean(next.includeTags);
      next.excludeTags = clean(next.excludeTags);
      if (parsed.data.excludeTags) {
        next.includeTags = next.includeTags.filter((t) => !next.excludeTags.includes(t));
      } else {
        next.excludeTags = next.excludeTags.filter((t) => !next.includeTags.includes(t));
      }
      return next;
    },

    create(host, settings, memory) {
      const played = (memory.get(PLAYED_KEY) as Set<string> | undefined) ?? new Set<string>();
      const quizSettings = settings as QuizSettings;
      const questions = bank.pick(quizSettings, quizSettings.questionCount, played);
      if (questions.length === 0) throw new RoomError("no_questions");

      // Mémorise les questions posées pour ne pas les reproposer aux prochaines parties.
      for (const q of questions) {
        played.delete(q.id);
        played.add(q.id);
      }
      while (played.size > PLAYED_MEMORY) played.delete(played.values().next().value!);
      memory.set(PLAYED_KEY, played);

      return new QuizGame(
        host,
        quizSettings,
        questions,
        mediaUrl,
        (id) => bank.tagName(id),
        timings ?? DEFAULT_TIMINGS,
      );
    },
  };
}
