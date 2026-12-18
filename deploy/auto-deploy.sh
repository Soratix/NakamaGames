#!/usr/bin/env bash
# Déploiement automatique, lancé par GitHub Actions après une CI verte sur main.
# La clé SSH de la CI est limitée à CETTE commande sur le VPS (authorized_keys : command=…,restrict) :
# elle ne peut rien faire d'autre, quelle que soit la commande demandée.
#
#   1. sauvegarde de la base (backup.sh) : point de retour avant d'éventuelles migrations ;
#   2. deploy.sh : téléchargement des nouvelles images et redémarrage ;
#   3. contrôle : le serveur doit répondre sur /api/health, sinon la CI passe au rouge.
set -Eeuo pipefail
cd "$(dirname "$(readlink -f "$0")")"

# Un seul déploiement à la fois.
exec 8>auto-deploy.lock
flock -n 8 || { echo "un déploiement est déjà en cours"; exit 1; }

echo "== 1/3 sauvegarde avant déploiement"
./backup.sh

echo "== 2/3 déploiement"
./deploy.sh

echo "== 3/3 contrôle du serveur"
for _ in $(seq 1 30); do
  # Silencieux pendant les essais : le serveur met quelques secondes à démarrer.
  if curl -fs -m 5 http://127.0.0.1:3000/api/health; then
    echo
    echo "OK : déploiement terminé"
    exit 0
  fi
  sleep 2
done
echo "ÉCHEC : le serveur ne répond pas sur /api/health après 60 s"
docker compose ps
docker compose logs --tail 30 app
exit 1
