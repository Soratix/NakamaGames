import { defineConfig } from "tsup";

// Build de production : un seul fichier JS pour notre code (serveur + paquet partagé).
// Les dépendances npm (fastify, socket.io…) restent dans node_modules.
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  platform: "node",
  target: "node26",
  outDir: "dist",
  clean: true,
  sourcemap: true,
  noExternal: ["@nakamagames/shared"],
});
