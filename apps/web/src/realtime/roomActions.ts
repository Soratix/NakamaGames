import {
  ROOM_ERROR_MESSAGES,
  type AckResult,
  type GameAction,
  type GameActionResult,
  type GameSettingsPatch,
  type JoinResult,
  type RoomErrorCode,
  type RoomSettings,
} from "@nakamagames/shared";
import type { AppSocket } from "./socketStore";

export type ActionError = RoomErrorCode | "timeout";
export type ActionResult<T = object> = AckResult<T> | { ok: false; error: "timeout" };

const TIMEOUT_MS = 8000;

export function errorMessage(error: ActionError): string {
  return error === "timeout"
    ? "Le serveur ne répond pas. Vérifie ta connexion."
    : ROOM_ERROR_MESSAGES[error];
}

/** Envoie un événement et attend l'accusé de réception du serveur (avec délai maximal). */
function request<T>(send: (cb: (err: Error | null, res: AckResult<T>) => void) => void) {
  return new Promise<ActionResult<T>>((resolve) => {
    send((err, res) => resolve(err ? { ok: false, error: "timeout" } : res));
  });
}

export function roomActions(socket: AppSocket) {
  const s = () => socket.timeout(TIMEOUT_MS);
  return {
    create: (gameId: string, settings: Partial<RoomSettings> = {}) =>
      request<{ code: string }>((cb) => s().emit("room:create", { gameId, ...settings }, cb)),
    join: (code: string, guestName?: string) =>
      request<JoinResult>((cb) => s().emit("room:join", { code, guestName }, cb)),
    leave: () => request((cb) => s().emit("room:leave", cb)),
    settings: (patch: Partial<RoomSettings>) =>
      request((cb) => s().emit("room:settings", patch, cb)),
    kick: (playerId: string) => request((cb) => s().emit("room:kick", { playerId }, cb)),
    transferHost: (playerId: string) =>
      request((cb) => s().emit("room:transfer-host", { playerId }, cb)),
    chat: (text: string) => request((cb) => s().emit("chat:send", { text }, cb)),

    gameSettings: (patch: GameSettingsPatch) =>
      request((cb) => s().emit("game:settings", patch, cb)),
    /** Action de jeu quelconque (ex. indice ou vote d'Undercover). */
    play: (payload: GameAction) =>
      request<GameActionResult>((cb) => s().emit("game:action", payload, cb)),
    startGame: () => request((cb) => s().emit("game:start", cb)),
    stopGame: () => request((cb) => s().emit("game:stop", cb)),
    answer: (text: string) =>
      request<GameActionResult>((cb) => s().emit("game:action", { type: "answer", text }, cb)),
    /** Nouvel ordre des éléments (questions de tri) : retenu à la fin du chrono. */
    sort: (order: string[]) =>
      request<GameActionResult>((cb) => s().emit("game:action", { type: "sort", order }, cb)),
    /** Proposition chiffrée (questions d'estimation) : une seule, verrouillée. */
    estimate: (text: string) =>
      request<GameActionResult>((cb) => s().emit("game:action", { type: "estimate", text }, cb)),
  };
}

export type RoomActions = ReturnType<typeof roomActions>;
