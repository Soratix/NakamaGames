#!/usr/bin/env bash
# Sauvegarde quotidienne de NakamaGames (cron de l'utilisateur soratix sur le VPS).
#
#   base   : pg_dump -Fc ──► age (clé PUBLIQUE) ──► backups/ sur le VPS ──► Object Storage db/
#   images : volume « media » ──► Object Storage media/ (copie incrémentale : seules les nouvelles)
#
# - La clé privée age n'est jamais sur le VPS : une sauvegarde volée est illisible.
# - Aucun dump en clair sur le disque (pg_dump → age par un tube).
# - Hors du VPS : bucket Scaleway Object Storage, avec une clé d'API SANS droit de suppression.
#   Même si le VPS est compromis, les sauvegardes déjà envoyées ne peuvent pas être effacées.
#   Le ménage des anciennes sauvegardes du bucket est fait par une règle de cycle de vie
#   (console Scaleway), pas par ce script.
# - Sur le VPS : les BACKUP_LOCAL_RETENTION_DAYS derniers jours sont gardés dans backups/
#   (restauration rapide), les plus anciens supprimés après l'envoi réussi.
# - rclone tourne dans un conteneur Docker (rien à installer, lecture seule des données).
# - En cas d'échec : message sur le webhook Discord (BACKUP_DISCORD_WEBHOOK, facultatif).
#
# Réglages lus dans /opt/nakamagames/.env (seules les lignes BACKUP_* sont chargées) :
#   BACKUP_AGE_RECIPIENT          clé publique age (age1…)
#   BACKUP_S3_BUCKET              nom du bucket (ex. soratix-backups)
#   BACKUP_S3_REGION              défaut : fr-par
#   BACKUP_S3_ACCESS_KEY / BACKUP_S3_SECRET_KEY   clé d'API de l'application IAM vps-backup
#   BACKUP_LOCAL_RETENTION_DAYS   défaut : 7
#   BACKUP_MEDIA_VOLUME           défaut : nakamagames_media
#   BACKUP_RCLONE_IMAGE           défaut : rclone/rclone:latest
#   BACKUP_DISCORD_WEBHOOK        facultatif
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
source <(grep -E '^BACKUP_[A-Z0-9_]+=' .env)
set +a
: "${BACKUP_AGE_RECIPIENT:?manquant dans .env}"
: "${BACKUP_S3_BUCKET:?manquant dans .env}"
: "${BACKUP_S3_ACCESS_KEY:?manquant dans .env}"
: "${BACKUP_S3_SECRET_KEY:?manquant dans .env}"
BACKUP_S3_REGION=${BACKUP_S3_REGION:-fr-par}
BACKUP_LOCAL_RETENTION_DAYS=${BACKUP_LOCAL_RETENTION_DAYS:-7}
[[ $BACKUP_LOCAL_RETENTION_DAYS =~ ^[1-9][0-9]*$ ]] ||
  { log "BACKUP_LOCAL_RETENTION_DAYS doit être un nombre de jours (lu : « $BACKUP_LOCAL_RETENTION_DAYS »)"; exit 1; }
BACKUP_MEDIA_VOLUME=${BACKUP_MEDIA_VOLUME:-nakamagames_media}
BACKUP_RCLONE_IMAGE=${BACKUP_RCLONE_IMAGE:-rclone/rclone:latest}

# Configuration rclone par variables d'environnement (aucun fichier de config). Les secrets sont
# transmis au conteneur par leur NOM (-e VAR) : leur valeur n'apparaît jamais dans la liste des
# processus.
export RCLONE_CONFIG_SCW_TYPE=s3
export RCLONE_CONFIG_SCW_PROVIDER=Scaleway
export RCLONE_CONFIG_SCW_ENV_AUTH=false
export RCLONE_CONFIG_SCW_REGION=$BACKUP_S3_REGION
export RCLONE_CONFIG_SCW_ENDPOINT=s3.$BACKUP_S3_REGION.scw.cloud
export RCLONE_CONFIG_SCW_ACCESS_KEY_ID=$BACKUP_S3_ACCESS_KEY
export RCLONE_CONFIG_SCW_SECRET_ACCESS_KEY=$BACKUP_S3_SECRET_KEY
# La clé n'a pas le droit de créer de bucket : on dit à rclone de ne pas essayer.
export RCLONE_CONFIG_SCW_NO_CHECK_BUCKET=true

LOCAL_DIR=backups
mkdir -p "$LOCAL_DIR"
chmod 700 "$LOCAL_DIR"

# rclone dans un conteneur jetable : sauvegardes locales et volume des images en lecture seule.
rclone() {
  docker run --rm \
    -e RCLONE_CONFIG_SCW_TYPE -e RCLONE_CONFIG_SCW_PROVIDER -e RCLONE_CONFIG_SCW_ENV_AUTH \
    -e RCLONE_CONFIG_SCW_REGION -e RCLONE_CONFIG_SCW_ENDPOINT \
    -e RCLONE_CONFIG_SCW_ACCESS_KEY_ID -e RCLONE_CONFIG_SCW_SECRET_ACCESS_KEY \
    -e RCLONE_CONFIG_SCW_NO_CHECK_BUCKET \
    -v "$PWD/$LOCAL_DIR:/backups:ro" \
    -v "$BACKUP_MEDIA_VOLUME:/media:ro" \
    "$BACKUP_RCLONE_IMAGE" -q --stats=0 --retries 3 "$@"
}

name="$PREFIX-$(date -u +%Y%m%d-%H%M%S).dump.age"
tmp_file="$LOCAL_DIR/$name.part"

step="dump et chiffrement"
log "dump de la base → $LOCAL_DIR/$name"
docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' |
  age -r "$BACKUP_AGE_RECIPIENT" -o "$tmp_file"
size=$(stat -c %s "$tmp_file")
((size > 1024)) || { log "fichier trop petit ($size octets)"; exit 1; }
# Nom définitif seulement une fois le fichier complet : jamais de sauvegarde tronquée sous un nom valide.
mv "$tmp_file" "$LOCAL_DIR/$name"
tmp_file=""
log "chiffré : $size octets"

step="envoi de la base"
rclone copyto "/backups/$name" "scw:$BACKUP_S3_BUCKET/db/$name"

step="vérification de l'envoi"
rclone lsf --files-only "scw:$BACKUP_S3_BUCKET/db/" | grep -qxF "$name" ||
  { log "fichier absent du bucket après l'envoi"; exit 1; }
log "envoyé : $BACKUP_S3_BUCKET/db/$name"

step="envoi des images"
# Copie (jamais de synchronisation) : une image supprimée du site reste dans la sauvegarde.
if docker run --rm -v "$BACKUP_MEDIA_VOLUME:/media:ro" "$BACKUP_RCLONE_IMAGE" lsf /media/media >/dev/null 2>&1; then
  rclone copy /media/media "scw:$BACKUP_S3_BUCKET/media" --include '*.webp'
  count=$(rclone lsf -R --files-only --include '*.webp' "scw:$BACKUP_S3_BUCKET/media" | wc -l)
  log "images : $count dans le bucket"
else
  log "images : aucun dossier media dans le volume $BACKUP_MEDIA_VOLUME (rien à envoyer)"
fi

step="rotation locale"
# 7 jours = aujourd'hui + les 6 jours précédents. Seul backups/ du VPS est concerné.
cutoff=$(date -u -d "$((BACKUP_LOCAL_RETENTION_DAYS - 1)) days ago" +%Y%m%d)
mapfile -t expired < <(ls -1 "$LOCAL_DIR" | expired_backups "$cutoff")
if ((${#expired[@]} > 0)); then
  (cd "$LOCAL_DIR" && rm -f -- "${expired[@]}")
  log "supprimées du VPS (avant $cutoff) : ${expired[*]}"
fi

step="fin"
log "OK"
