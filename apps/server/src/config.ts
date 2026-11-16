import { z } from "zod";

// Variables d'environnement validées au démarrage : si une valeur manque ou est invalide,
// le serveur refuse de démarrer avec un message clair plutôt que de planter plus tard.
const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  // Interface d'écoute : locale par défaut ; le conteneur de production passe HOST=0.0.0.0.
  API_HOST: z.string().default("127.0.0.1"),
  // Variable dédiée (et non PORT, souvent imposée par les outils de lancement au serveur web).
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  /** URL publique du site, sans « / » final (sert aux redirections OAuth et au contrôle d'origine). */
  PUBLIC_URL: z
    .url()
    .default("http://localhost:5173")
    .transform((u) => u.replace(/\/+$/, "")),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  /** Serveur des images des jeux (OVH Perso). */
  MEDIA_BASE_URL: z.url().default("https://media.soratix.fr"),

  // Connexion PostgreSQL : mêmes variables que le conteneur Postgres (pas d'URL à encoder).
  POSTGRES_HOST: z.string().default("localhost"),
  POSTGRES_PORT: z.coerce.number().int().min(1).max(65535).default(5432),
  POSTGRES_USER: z.string().min(1),
  POSTGRES_PASSWORD: z.string().min(1, "à renseigner"),
  POSTGRES_DB: z.string().min(1),

  DISCORD_CLIENT_ID: z.string().regex(/^\d+$/, "identifiant numérique attendu"),
  DISCORD_CLIENT_SECRET: z.string().min(1, "à renseigner (Developer Portal → OAuth2)"),
  SESSION_SECRET: z.string().min(32, "au moins 32 caractères aléatoires"),
});

export type Config = z.infer<typeof EnvSchema>;

export interface DbConnection {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

export function dbConnection(config: Config): DbConnection {
  return {
    host: config.POSTGRES_HOST,
    port: config.POSTGRES_PORT,
    user: config.POSTGRES_USER,
    password: config.POSTGRES_PASSWORD,
    database: config.POSTGRES_DB,
  };
}

export function parseConfig(env: NodeJS.ProcessEnv) {
  return EnvSchema.safeParse(env);
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = parseConfig(env);
  if (!result.success) {
    console.error("Configuration invalide :\n" + z.prettifyError(result.error));
    process.exit(1);
  }
  return result.data;
}
