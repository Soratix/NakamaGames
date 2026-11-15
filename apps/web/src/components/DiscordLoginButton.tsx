import { discordLoginUrl } from "../api";

export function DiscordLoginButton({ size = "md" }: { size?: "md" | "lg" }) {
  const sizing = size === "lg" ? "px-6 py-3 text-base" : "px-4 py-2 text-sm";
  return (
    <a
      href={discordLoginUrl()}
      className={`inline-flex items-center justify-center rounded-lg bg-[#5865F2] font-semibold text-white shadow transition hover:bg-[#4752c4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400 ${sizing}`}
    >
      Se connecter avec Discord
    </a>
  );
}
