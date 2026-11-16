#!/usr/bin/env bash
# Sauvegarde quotidienne de la base de production (cron de l'utilisateur soratix sur le VPS).
#
#   pg_dump (format custom) ──► chiffré avec age (clé PUBLIQUE seulement) ──► FTPS vers OVH Perso
#
# - La clé privée n'est jamais sur le VPS : une sauvegarde volée est illisible.
# - Aucun fichier en clair n'est écrit sur le disque (tout passe par un tube).
# - Rotation : les sauvegardes de plus de BACKUP_RETENTION_DAYS jours sont supprimées d'OVH,
#   uniquement après l'envoi réussi de la nouvelle.
# - En cas d'échec : message sur le webhook Discord (BACKUP_DISCORD_WEBHOOK, facultatif).
#
# Réglages lus dans /opt/nakamagames/.env (seules les lignes BACKUP_* sont chargées) :
#   BACKUP_AGE_RECIPIENT    clé publique age (age1…)
#   BACKUP_FTP_HOST         ex. ftp.clusterXXX.hosting.ovh.net
#   BACKUP_FTP_USER / BACKUP_FTP_PASSWORD
#   BACKUP_FTP_DIR          dossier distant (défaut : backups)
#   BACKUP_FTP_SECURE       true (FTPS exigé, défaut) ou false (FTP en clair : OVH Perso)
#   BACKUP_RETENTION_DAYS   défaut : 7
#   BACKUP_DISCORD_WEBHOOK  facultatif
set -Eeuo pipefail
umask 077
cd "$(dirname "$(readlink -f "$0")")"

LOG_FILE=backup.log
PREFIX=nakamagames

# Noms de fichiers expirés : lit des noms sur l'entrée, écrit ceux dont la date est antérieure à
# la date limite (AAAAMMJJ). Les fichiers qui ne suivent pas le format ne sont jamais touchés.
expired_backups() {
  local cutoff=$1 name base
  while IFS= read -r name; do
    base=${name##*/}
    if [[ $base =~ ^${PREFIX}-([0-9]{8})-[0-9]{6}\.dump\.age$ ]] && ((BASH_REMATCH[1] < cutoff)); then
      printf '%s\n' "$base"
    fi
  done
}

# Permet de tester la rotation sans rien exécuter : ./backup.sh --expired AAAAMMJJ < liste
if [[ ${1:-} == --expired ]]; then
  expired_backups "$2"
  exit 0
fi

# --- Journal : on garde les 1000 dernières lignes, tout ce qui suit y est ajouté (et affiché). ---
if [[ -f $LOG_FILE ]]; then
  tail -n 1000 "$LOG_FILE" >"$LOG_FILE.tmp" && mv "$LOG_FILE.tmp" "$LOG_FILE"
fi
exec > >(tee -a "$LOG_FILE") 2>&1

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }

step="démarrage"
on_exit() {
  local status=$?
  if ((status != 0)); then
    log "ÉCHEC (étape : $step, code $status)"
    if [[ -n ${BACKUP_DISCORD_WEBHOOK:-} ]]; then
      curl -fsS -m 15 -H 'Content-Type: application/json' \
        -d "{\"content\":\"❌ Sauvegarde NakamaGames échouée sur $(hostname) — étape : $step (code $status). Voir /opt/nakamagames/$LOG_FILE.\"}" \
        "$BACKUP_DISCORD_WEBHOOK" >/dev/null || log "webhook Discord injoignable"
    fi
  fi
  [[ -n ${tmp_file:-} ]] && rm -f "$tmp_file"
  return "$status"
}
trap on_exit EXIT

# Une seule sauvegarde à la fois.
exec 9>backup.lock
flock -n 9 || { log "une sauvegarde est déjà en cours"; exit 1; }

step="lecture de la configuration"
set -a
# shellcheck disable=SC1091
source <(grep -E '^BACKUP_[A-Z_]+=' .env)
set +a
: "${BACKUP_AGE_RECIPIENT:?manquant dans .env}"
: "${BACKUP_FTP_HOST:?manquant dans .env}"
: "${BACKUP_FTP_USER:?manquant dans .env}"
: "${BACKUP_FTP_PASSWORD:?manquant dans .env}"
BACKUP_FTP_DIR=${BACKUP_FTP_DIR:-backups}
BACKUP_RETENTION_DAYS=${BACKUP_RETENTION_DAYS:-7}
# OVH Perso ne propose pas FTPS : le mot de passe FTP circule alors en clair (les sauvegardes,
# elles, restent chiffrées par age).
if [[ ${BACKUP_FTP_SECURE:-true} == false ]]; then
  ftp_tls="set ftp:ssl-allow false"
else
  ftp_tls="set ftp:ssl-force true; set ftp:ssl-protect-data true; set ssl:verify-certificate true"
fi

# FTPS avec certificat vérifié (sauf BACKUP_FTP_SECURE=false) ; mot de passe passé par
# l'environnement (invisible dans la liste des processus).
# Les commandes passent par l'entrée standard ; « cmd:fail-exit » arrête lftp (code ≠ 0) à la
# première commande en échec.
ftp() {
  LFTP_PASSWORD=$BACKUP_FTP_PASSWORD lftp <<EOF
set cmd:fail-exit true
$ftp_tls
set net:timeout 30
set net:max-retries 3
set net:reconnect-interval-base 10
open --env-password -u "$BACKUP_FTP_USER" "$BACKUP_FTP_HOST"
$1
EOF
}

name="$PREFIX-$(date -u +%Y%m%d-%H%M%S).dump.age"
tmp_file=$(mktemp --suffix=.dump.age)

step="dump et chiffrement"
log "dump de la base → $name"
docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' |
  age -r "$BACKUP_AGE_RECIPIENT" -o "$tmp_file"
size=$(stat -c %s "$tmp_file")
((size > 1024)) || { log "fichier trop petit ($size octets)"; exit 1; }
log "chiffré : $size octets"

step="envoi FTP"
# Envoi sous un nom temporaire puis renommage : jamais de sauvegarde à moitié envoyée sous un
# nom valide.
ftp "mkdir -fp $BACKUP_FTP_DIR; cd $BACKUP_FTP_DIR; put $tmp_file -o $name.part; mv $name.part $name"

step="vérification de l'envoi"
listing=$(ftp "cls -1 $BACKUP_FTP_DIR/")
grep -qxF "$name" < <(sed 's|.*/||' <<<"$listing") || { log "fichier absent après l'envoi"; exit 1; }
log "envoyé sur $BACKUP_FTP_HOST:$BACKUP_FTP_DIR/"

step="rotation"
# 7 jours = aujourd'hui + les 6 jours précédents.
cutoff=$(date -u -d "$((BACKUP_RETENTION_DAYS - 1)) days ago" +%Y%m%d)
mapfile -t expired < <(expired_backups "$cutoff" <<<"$listing")
if ((${#expired[@]} > 0)); then
  ftp "cd $BACKUP_FTP_DIR; rm ${expired[*]}"
  log "supprimées (avant $cutoff) : ${expired[*]}"
fi

step="fin"
log "OK"
