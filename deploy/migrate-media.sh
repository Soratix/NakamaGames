#!/usr/bin/env bash
# Migration unique des images stockées sur le VPS (volume « media ») vers OVH Perso.
# À lancer dans /opt/nakamagames AVANT de renseigner MEDIA_FTP_* (le serveur sert encore les
# images locales pendant ce temps). Ne supprime rien : le volume local reste en secours.
#
#   1. copie des images hors du conteneur app (docker compose cp, pas de sudo) ;
#   2. envoi par FTP dans MEDIA_FTP_DIR (fichiers déjà présents et identiques ignorés) ;
#   3. vérification : chaque image doit répondre 200 en image/webp sur MEDIA_BASE_URL.
#
# Réglages lus dans .env (lignes MEDIA_* uniquement) : MEDIA_FTP_HOST, MEDIA_FTP_USER,
# MEDIA_FTP_PASSWORD, MEDIA_FTP_DIR (défaut media), MEDIA_FTP_SECURE (défaut true),
# MEDIA_BASE_URL (défaut https://media.soratix.fr).
set -Eeuo pipefail
umask 077
cd "$(dirname "$(readlink -f "$0")")"

set -a
# shellcheck disable=SC1091
source <(grep -E '^MEDIA_[A-Z_]+=' .env)
set +a
: "${MEDIA_FTP_HOST:?manquant dans .env}"
: "${MEDIA_FTP_USER:?manquant dans .env}"
: "${MEDIA_FTP_PASSWORD:?manquant dans .env}"
MEDIA_FTP_DIR=${MEDIA_FTP_DIR:-media}
MEDIA_BASE_URL=${MEDIA_BASE_URL:-https://media.soratix.fr}
MEDIA_BASE_URL=${MEDIA_BASE_URL%/}

if [[ ${MEDIA_FTP_SECURE:-true} == false ]]; then
  ftp_tls="set ftp:ssl-allow false"
else
  ftp_tls="set ftp:ssl-force true; set ftp:ssl-protect-data true; set ssl:verify-certificate true"
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

echo "1/3 copie des images depuis le conteneur app"
docker compose cp app:/app/data/media "$work/media" >/dev/null ||
  { echo "    aucune image locale (dossier absent)"; exit 0; }
mapfile -t files < <(cd "$work/media" && find . -type f -name '*.webp' | sed 's|^\./||' | sort)
echo "    ${#files[@]} image(s)"
((${#files[@]} > 0)) || { echo "rien à migrer"; exit 0; }

echo "2/3 envoi vers $MEDIA_FTP_HOST:$MEDIA_FTP_DIR/"
LFTP_PASSWORD=$MEDIA_FTP_PASSWORD lftp <<EOF
set cmd:fail-exit true
$ftp_tls
set net:timeout 30
set net:max-retries 3
open --env-password -u "$MEDIA_FTP_USER" "$MEDIA_FTP_HOST"
mkdir -fp $MEDIA_FTP_DIR
mirror --reverse --only-newer --no-perms --no-symlinks --include-glob '*.webp' --verbose=1 $work/media $MEDIA_FTP_DIR
EOF

echo "3/3 vérification sur $MEDIA_BASE_URL"
bad=0
for f in "${files[@]}"; do
  read -r code type < <(curl -s -o /dev/null -m 15 -w '%{http_code} %{content_type}\n' "$MEDIA_BASE_URL/$f")
  if [[ $code != 200 || $type != image/webp* ]]; then
    echo "    ✗ $f → $code $type"
    bad=$((bad + 1))
  fi
done
if ((bad > 0)); then
  echo "ÉCHEC : $bad image(s) inaccessible(s). Ne pas encore activer MEDIA_FTP_* dans .env."
  exit 1
fi
echo "OK : les ${#files[@]} image(s) sont servies par $MEDIA_BASE_URL."
echo "Étape suivante : ajouter MEDIA_FTP_* à .env puis ./deploy.sh (ou docker compose up -d app)."
