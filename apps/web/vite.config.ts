import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  // Lit API_PORT dans le .env racine (même valeur que le serveur Node), 3000 par défaut.
  const env = loadEnv(mode, "../..", "API_");
  const apiTarget = `http://127.0.0.1:${env.API_PORT || "3000"}`;

  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      strictPort: true,
      // En dev, Vite relaie l'API et le temps réel vers le serveur Node :
      // le navigateur ne voit qu'une seule origine, comme en production derrière Caddy.
      proxy: {
        "/api": apiTarget,
        "/socket.io": { target: apiTarget, ws: true },
      },
    },
  };
});
