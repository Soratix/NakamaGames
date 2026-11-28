import { z } from "zod";
import {
  BLUFF_LIMITS as L,
  BLUFF_MIN_PLAYERS,
  DEFAULT_BLUFF_SETTINGS,
  type BluffSettings,
} from "@nakamagames/shared";
import { RoomError } from "../../rooms/room";
import type { GameModule } from "../types";
import { BluffGame, DEFAULT_BLUFF_TIMINGS, type BluffTimings } from "./game";
import type { BluffWordBank } from "./words";

const PLAYED_KEY = "bluff:played";
const PLAYED_MEMORY = 500;

const int = (min: number, max: number) => z.number().int().min(min).max(max);
/** 0 = sans chrono, sinon dans les bornes. */
const optional = (min: number, max: number) => z.union([z.literal(0), int(min, max)]);

const SettingsPatch = z
  .object({
    rounds: int(L.rounds.min, L.rounds.max),
    writeTime: optional(L.writeTime.min, L.writeTime.max),
    voteTime: optional(L.voteTime.min, L.voteTime.max),
    decoys: z.boolean(),
  })
  .partial()
  .strict();

export interface BluffModuleOptions {
  words: BluffWordBank;
  timings?: BluffTimings;
}

export function createBluffModule({ words, timings }: BluffModuleOptions): GameModule {
  return {
    id: "bluff",

    defaultSettings: () => ({ ...DEFAULT_BLUFF_SETTINGS }),

    mergeSettings(current, patch) {
      const parsed = SettingsPatch.safeParse(patch);
      if (!parsed.success) throw new RoomError("invalid");
      return { ...(current as BluffSettings), ...parsed.data };
    },

    create(host, settings, memory) {
      const s = settings as BluffSettings;
      if (host.players().length < BLUFF_MIN_PLAYERS) throw new RoomError("too_few_players");

      const played = (memory.get(PLAYED_KEY) as Set<string> | undefined) ?? new Set<string>();
      // Moins de mots que de manches : la partie est raccourcie.
      const picked = words.pick(s.rounds, played);
      if (picked.length === 0) throw new RoomError("no_bluff_words");
      for (const w of picked) {
        played.delete(w.id);
        played.add(w.id);
      }
      while (played.size > PLAYED_MEMORY) played.delete(played.values().next().value!);
      memory.set(PLAYED_KEY, played);

      const ids = new Set(picked.map((w) => w.id));
      const decoys = words
        .all()
        .filter((w) => !ids.has(w.id))
        .map((w) => w.definition);
      return new BluffGame(host, { ...s }, picked, decoys, timings ?? DEFAULT_BLUFF_TIMINGS);
    },
  };
}
