import { z } from "zod";
import { DEFAULT_LISTE_SETTINGS, LISTE_MIN_PLAYERS, type ListeSettings } from "@nakamagames/shared";
import { RoomError } from "../../rooms/room";
import type { GameModule } from "../types";
import { ListeGame } from "./game";

const SettingsPatch = z.object({ directGuess: z.boolean() }).partial().strict();

export function createListeModule(): GameModule {
  return {
    id: "liste",

    defaultSettings: () => ({ ...DEFAULT_LISTE_SETTINGS }),

    mergeSettings(current, patch) {
      const parsed = SettingsPatch.safeParse(patch);
      if (!parsed.success) throw new RoomError("invalid");
      return { ...(current as ListeSettings), ...parsed.data };
    },

    create(host, settings) {
      if (host.players().length < LISTE_MIN_PLAYERS) throw new RoomError("too_few_players");
      return new ListeGame(host, { ...(settings as ListeSettings) });
    },
  };
}
