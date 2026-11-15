import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { ROOM_CODE_LENGTH, isValidRoomCode, normalizeRoomCode } from "@nakamagames/shared";

/** Champ « Rejoindre avec un code ». */
export function JoinByCode() {
  const navigate = useNavigate();
  const [value, setValue] = useState("");
  const code = normalizeRoomCode(value);
  const valid = isValidRoomCode(code);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (valid) navigate(`/salon/${code}`);
  }

  return (
    <form onSubmit={submit} className="flex w-full max-w-sm gap-2">
      <label htmlFor="room-code" className="sr-only">
        Code du salon
      </label>
      <input
        id="room-code"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Code du salon"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={ROOM_CODE_LENGTH + 4}
        className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono tracking-widest uppercase placeholder:font-sans placeholder:tracking-normal placeholder:normal-case focus:border-violet-500 focus:outline-none"
      />
      <button
        type="submit"
        disabled={!valid}
        className="rounded-lg bg-zinc-800 px-4 py-2 font-medium transition hover:bg-zinc-700 disabled:opacity-40"
      >
        Rejoindre
      </button>
    </form>
  );
}
