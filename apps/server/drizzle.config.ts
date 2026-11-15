import { defineConfig } from "drizzle-kit";

// Génération des migrations SQL à partir de src/db/schema.ts : `pnpm db:generate`.
// Les fichiers produits dans drizzle/ sont versionnés et appliqués au démarrage du serveur.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
});
