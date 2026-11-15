#!/bin/sh
# Déploiement / mise à jour sur le VPS (à lancer dans /opt/nakamagames).
# Télécharge les dernières images publiées par GitHub Actions, relance les conteneurs
# modifiés et supprime les anciennes images devenues inutiles.
set -eu
cd "$(dirname "$0")"

docker compose pull
docker compose up -d --remove-orphans
# Images « orphelines » (anciennes versions remplacées par le pull) : libère le disque.
docker image prune -f
docker compose ps
