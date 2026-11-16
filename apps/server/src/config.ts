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
  /** Serveur des images des jeux (OVH Perso) — utilisé quand l'envoi FTP est configuré. */
  MEDIA_BASE_URL: z.url().default("https://media.soratix.fr"),

  // Envoi des images par FTP vers OVH. Sans MEDIA_FTP_HOST, les images sont gardées sur le
  // serveur lui-même (dossier MEDIA_LOCAL_DIR) et servies par /api/media/…
  MEDIA_FTP_HOST: z.string().optional(),
  MEDIA_FTP_USER: z.string().optional(),
  MEDIA_FTP_PASSWORD: z.string().optional(),
  /** Dossier de destination sur l'hébergement (celui servi par media.soratix.fr). */
  MEDIA_FTP_DIR: z.string().default("media"),
  /** FTPS (FTP chiffré par TLS) : à garder activé si l'hébergeur le permet. */
  MEDIA_FTP_SECURE: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  MEDIA_LOCAL_DIR: z.string().default("data/media"),

  /** Identifiants Discord des administrateurs (séparés par des virgules). */
  ADMIN_DISCORD_IDS: z
    .string()
    .default("")
    .transform((s) =>
      s
        .split(",")
        .map((id) => id.trim())
        .filter((id) => /^\d+$/.test(id)),
    ),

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
