# syntax=docker/dockerfile:1
# Image du serveur Node (API + temps réel). Contexte de build : racine du dépôt.

ARG NODE_VERSION=26
ARG PNPM_VERSION=11.9.0

# --- Étape 1 : installation, build et extraction des seules dépendances de production ---
FROM node:${NODE_VERSION}-alpine AS build
ARG PNPM_VERSION
RUN npm install -g pnpm@${PNPM_VERSION}
WORKDIR /repo

# Manifestes d'abord : la couche d'installation reste en cache tant qu'ils ne changent pas.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter "@nakamagames/server..."

COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/server apps/server
RUN pnpm --filter @nakamagames/server build \
 && pnpm --filter @nakamagames/server deploy --prod --legacy /out

# --- Étape 2 : image d'exécution minimale ---
FROM node:${NODE_VERSION}-alpine
ENV NODE_ENV=production \
    API_HOST=0.0.0.0 \
    API_PORT=3000
WORKDIR /app

COPY --from=build /out/package.json ./
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /out/dist ./dist
COPY --from=build /out/drizzle ./drizzle
# Questions du quiz (fichiers CSV/JSON versionnés dans le dépôt).
COPY --from=build /out/content ./content

ARG APP_VERSION=dev
ENV APP_VERSION=${APP_VERSION}

# Dossier inscriptible pour les images stockées localement (volume Docker en production).
RUN mkdir -p /app/data/media && chown -R node:node /app/data

# Pas de root dans le conteneur.
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--enable-source-maps", "dist/index.js"]
