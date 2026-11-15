# syntax=docker/dockerfile:1
# Image « web » : Caddy (reverse proxy + HTTPS automatique) qui sert aussi le front compilé.
# Contexte de build : racine du dépôt.

ARG NODE_VERSION=26
ARG PNPM_VERSION=11.9.0

# --- Étape 1 : build du front (fichiers statiques) ---
FROM node:${NODE_VERSION}-alpine AS build
ARG PNPM_VERSION
RUN npm install -g pnpm@${PNPM_VERSION}
WORKDIR /repo

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter "@nakamagames/web..."

COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN pnpm --filter @nakamagames/web build

# --- Étape 2 : Caddy + fichiers statiques ---
FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/web/dist /srv
