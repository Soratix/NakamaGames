#!/usr/bin/env bash
# Rapatriement unique des images des jeux : OVH Perso (media.soratix.fr) → VPS (volume « media »).
# À lancer dans /opt/nakamagames tant que l'hébergement OVH existe et que MEDIA_FTP_* est encore
# dans .env. Relançable sans risque : seules les images nouvelles ou modifiées sont retéléchargées.
#
#   ./import-media.sh            1. téléchargement FTP dans media-import/ (copie gardée sur le VPS)
#                                2. contrôle des noms de fichiers
#                                3. copie dans le conteneur app (volume « media »)
#   ./import-media.sh --verify   après la bascule (MEDIA_FTP_* retirées de .env, app redémarré) :
#                                chaque image doit répondre 200 en image/webp sur /api/media/…
#
# Pendant les étapes 1 à 3, le serveur continue de servir les images depuis OVH : aucune coupure.
# Ne supprime rien, ni chez OVH ni sur le VPS.
set -Eeuo pipefail
umask 077
cd "$(dirname "$(readlink -f "$0")")"

STAGE=media-import
# Même règle que le serveur (apps/server/src/media/store.ts, assertSafePath).
SAFE_PATH='^[a-z]+/[A-Za-z0-9_-]{8,64}\.webp$'

list_staged() {
  (cd "$STAGE" && find . -type f -name '*.webp' | sed 's|^\./||' | sort)
}

if [[ ${1:-} == --verify ]]; then
  [[ -d $STAGE ]] || { echo "dossier $STAGE/ absent : lancer d'abord ./import-media.sh"; exit 1; }
  mapfile -t files < <(list_staged)
  echo "vérification de ${#files[@]} image(s) sur http://127.0.0.1:3000/api/media/…"
  bad=0
  for f in "${files[@]}"; do
    read -r code type < <(curl -s -o /dev/null -m 15 -w '%{http_code} %{content_type}\n' \
      "http://127.0.0.1:3000/api/media/$f")
    if [[ $code != 200 || $type != image/webp* ]]; then
      echo "    ✗ $f → $code $type"
      bad=$((bad + 1))
    fi
  done
  if ((bad > 0)); then
    echo "ÉCHEC : $bad image(s) inaccessible(s)."
    echo "Retour arrière possible : remettre les lignes MEDIA_FTP_* dans .env puis docker compose up -d app."
    exit 1
  fi
  echo "OK : les ${#files[@]} image(s) sont servies par le VPS."
  exit 0
fi

set -a
# shellcheck disable=SC1091
source <(grep -E '^MEDIA_[A-Z_]+=' .env)
set +a
: "${MEDIA_FTP_HOST:?manquant dans .env (à conserver pendant le rapatriement)}"
: "${MEDIA_FTP_USER:?manquant dans .env}"
: "${MEDIA_FTP_PASSWORD:?manquant dans .env}"
MEDIA_FTP_DIR=${MEDIA_FTP_DIR:-media}

if [[ ${MEDIA_FTP_SECURE:-true} == false ]]; then
  ftp_tls="set ftp:ssl-allow false"
else
  ftp_tls="set ftp:ssl-force true; set ftp:ssl-protect-data true; set ssl:verify-certificate true"
fi

echo "1/3 téléchargement depuis $MEDIA_FTP_HOST:$MEDIA_FTP_DIR/ → $STAGE/"
mkdir -p "$STAGE"
# Mot de passe passé par l'environnement : invisible dans la liste des processus.
LFTP_PASSWORD=$MEDIA_FTP_PASSWORD lftp <<EOF
set cmd:fail-exit true
$ftp_tls
set net:timeout 30
set net:max-retries 3
open --env-password -u "$MEDIA_FTP_USER" "$MEDIA_FTP_HOST"
mirror --only-newer --no-perms --no-symlinks --include-glob '*.webp' --verbose=1 $MEDIA_FTP_DIR $STAGE
EOF

echo "2/3 contrôle des noms"
mapfile -t files < <(list_staged)
echo "    ${#files[@]} image(s)"
((${#files[@]} > 0)) || { echo "aucune image téléchargée : rien à faire"; exit 0; }
bad=0
for f in "${files[@]}"; do
  [[ $f =~ $SAFE_PATH ]] || { echo "    ✗ nom refusé par le serveur : $f"; bad=$((bad + 1)); }
done
((bad == 0)) || { echo "ÉCHEC : $bad fichier(s) au nom invalide, rien n'a été copié."; exit 1; }

echo "3/3 copie dans le conteneur app (/app/data/media)"
docker compose cp "$STAGE/." app:/app/data/media/ >/dev/null
# docker cp crée les fichiers au nom de root : on les rend au compte « node » du serveur.
docker compose exec -T -u root app chown -R node:node /app/data/media
copied=$(docker compose exec -T app sh -c "find /app/data/media -type f -name '*.webp' | wc -l")
echo "    $copied image(s) dans le volume"

echo "OK. Étape suivante (docs/media.md) : mettre en place le nouveau compose.yml"
echo "(docs/deploiement.md, « Migration depuis OVH »), puis ./import-media.sh --verify."
