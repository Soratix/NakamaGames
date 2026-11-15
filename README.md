# NakamaGames

Mini-jeux multijoueurs à jouer entre amis, avec connexion Discord.
Production : <https://nakamagames.soratix.fr>

## Stack

| Couche     | Choix                                                                    |
| ---------- | ------------------------------------------------------------------------ |
| Front      | React + Vite + Tailwind CSS (`apps/web`)                                 |
| Serveur    | Node.js 26 · Fastify (API REST) + Socket.IO (temps réel) (`apps/server`) |
| Partagé    | Types des événements, schémas, constantes (`packages/shared`)            |
| Base       | PostgreSQL 18 (+ Drizzle ORM, à venir)                                   |
| Production | Docker Compose sur le VPS, derrière Caddy (HTTPS automatique)            |

## Prérequis

- Node.js 26 (voir `.nvmrc`)
- pnpm (via Corepack : `npm install -g corepack && corepack enable`)
- Docker Desktop (pour PostgreSQL en local)

## Démarrage en local

```bash
pnpm install
cp .env.example .env      # puis remplir les secrets
pnpm db:up                # PostgreSQL sur 127.0.0.1:5432
pnpm dev                  # serveur (port 3000) + front (http://localhost:5173)
```

En dev, Vite relaie `/api` et `/socket.io` vers le serveur Node : le navigateur ne voit
qu'une seule origine, comme en production derrière Caddy.

## Scripts utiles

| Commande          | Rôle                                         |
| ----------------- | -------------------------------------------- |
| `pnpm dev`        | Lance serveur et front en mode développement |
| `pnpm check`      | Formatage + lint + vérification des types    |
| `pnpm build`      | Build de production des deux applications    |
| `pnpm format`     | Formate tout le code avec Prettier           |
| `pnpm db:up/down` | Démarre / arrête PostgreSQL en local         |

## Sécurité

- Les secrets vont uniquement dans `.env` (jamais versionné).
- La base n'est jamais exposée publiquement (ports liés à `127.0.0.1`).
