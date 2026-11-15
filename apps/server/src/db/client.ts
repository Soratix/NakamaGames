import path from "node:path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import type { DbConnection } from "../config";
import * as schema from "./schema";

export type Database = ReturnType<typeof createDatabase>["db"];

export function createDatabase(conn: DbConnection) {
  // Pool réduit : petit VPS et peu de joueurs simultanés.
  const sql = postgres({ ...conn, max: 5, onnotice: () => {} });
  const db = drizzle(sql, { schema });
  return { db, close: () => sql.end({ timeout: 5 }) };
}

/**
 * Applique les migrations SQL versionnées (dossier `drizzle/`) au démarrage.
 * Le serveur tourne en une seule instance : pas de risque de migrations concurrentes.
 */
export async function runMigrations(conn: DbConnection) {
  const sql = postgres({ ...conn, max: 1, onnotice: () => {} });
  try {
    await migrate(drizzle(sql), { migrationsFolder: path.resolve("drizzle") });
  } finally {
    await sql.end({ timeout: 5 });
  }
}
