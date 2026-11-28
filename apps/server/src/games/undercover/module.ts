import { z } from "zod";
import {
  DEFAULT_UNDERCOVER_SETTINGS,
  UNDERCOVER_LIMITS as L,
  UNDERCOVER_MIN_PLAYERS,
  maxImpostors,
  type UndercoverSettings,
} from "@nakamagames/shared";
import { RoomError } from "../../rooms/room";
import type { GameModule } from "../types";
import { DEFAULT_UNDERCOVER_TIMINGS, UndercoverGame, type UndercoverTimings } from "./game";
import type { WordBank } from "./words";

const PLAYED_KEY = "undercover:played";
const PLAYED_MEMORY = 300;

const int = (min: number, max: number) => z.number().int().min(min).max(max);
/** 0 = désactivé, sinon dans les bornes. */
const optional = (min: number, max: number) => z.union([z.literal(0), int(min, max)]);

const SettingsPatch = z
  .object({
    impostorCount: int(L.impostorCount.min, L.impostorCount.max),
    impostorKnows: z.boolean(),
    cluesPerVote: int(L.cluesPerVote.min, L.cluesPerVote.max),
    clueTime: optional(L.clueTime.min, L.clueTime.max),
    voteTime: optional(L.voteTime.min, L.voteTime.max),
    endMode: z.enum(["single", "elimination"]),
    tieRule: z.enum(["revote", "random", "nobody"]),
    revealRole: z.boolean(),
    lastChance: z.boolean(),
    winAtParity: z.boolean(),
    winAtPlayersLeft: optional(L.winAtPlayersLeft.min, L.winAtPlayersLeft.max),
    maxVotes: optional(L.maxVotes.min, L.maxVotes.max),
  })
  .partial()
  .strict();

export interface UndercoverModuleOptions {
  words: WordBank;
  timings?: UndercoverTimings;
}

export function createUndercoverModule({ words, timings }: UndercoverModuleOptions): GameModule {
  return {
    id: "undercover",

    defaultSettings: () => ({ ...DEFAULT_UNDERCOVER_SETTINGS }),

    mergeSettings(current, patch) {
      const parsed = SettingsPatch.safeParse(patch);
      if (!parsed.success) throw new RoomError("invalid");
      return { ...(current as UndercoverSettings), ...parsed.data };
    },

    create(host, settings, memory) {
      const s = settings as UndercoverSettings;
      const count = host.players().length;
      if (count < UNDERCOVER_MIN_PLAYERS || s.impostorCount > maxImpostors(count)) {
        throw new RoomError("not_enough_players");
      }

      const played = (memory.get(PLAYED_KEY) as Set<string> | undefined) ?? new Set<string>();
      const pair = words.pick(played);
      if (!pair) throw new RoomError("no_words");
      played.delete(pair.id);
      played.add(pair.id);
      while (played.size > PLAYED_MEMORY) played.delete(played.values().next().value!);
      memory.set(PLAYED_KEY, played);

      // Le mot des imposteurs est tiré au hasard dans la paire.
      const swap = Math.random() < 0.5;
      const civil = swap ? pair.wordB : pair.wordA;
      const impostor = swap ? pair.wordA : pair.wordB;
      return new UndercoverGame(
        host,
        { ...s },
        { civil, impostor },
        timings ?? DEFAULT_UNDERCOVER_TIMINGS,
      );
    },
  };
}
