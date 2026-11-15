import { z } from "zod";

// Variables d'environnement validées au démarrage : si une valeur manque ou est invalide,
// le serveur refuse de démarrer avec un message clair plutôt que de planter plus tard.
const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  PUBLIC_URL: z.url().default("http://localhost:5173"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
});

export type Config = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = EnvSchema.safeParse(env);
  if (!result.success) {
    console.error("Configuration invalide :\n" + z.prettifyError(result.error));
    process.exit(1);
  }
  return result.data;
}
