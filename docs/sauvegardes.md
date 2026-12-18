# Sauvegardes (base + images)

## Principe

```text
VPS, chaque nuit vers 4 h 15 (heure de Paris), cron de soratix : /opt/nakamagames/backup.sh
  base   : pg_dump -Fc ──► age (clé PUBLIQUE) ──► /opt/nakamagames/backups/ (7 jours)
                                              └──► Object Storage soratix-backups/db/  (30 jours)
  images : volume « media » ──► Object Storage soratix-backups/media/ (copie incrémentale)
```

- **Deux copies** : une sur le VPS pour revenir vite en arrière après une mauvaise manipulation,
  une **hors du VPS** (Scaleway Object Storage, Paris) qui survit à une panne ou à une
  compromission du VPS.
- **Chiffrement** de la base avec [age](https://age-encryption.org) : le VPS ne connaît que la clé
  publique. Une sauvegarde volée (sur le VPS ou dans le bucket) est illisible sans la clé privée,
  gardée sur le PC. Les images, elles, sont publiques sur le site : envoyées telles quelles.
- **Rien en clair sur le disque** : le dump passe directement de `pg_dump` à `age` par un tube.
- **Clé d'API sans droit de suppression** : l'application IAM `vps-backup` peut écrire et lire,
  pas effacer. Un attaquant qui prendrait le VPS ne pourrait pas détruire les sauvegardes déjà
  envoyées. Le bucket a le **versioning** activé : un fichier écrasé reste récupérable.
- **Rotation** : sur le VPS, `backup.sh` garde `BACKUP_LOCAL_RETENTION_DAYS` jours (7). Dans le
  bucket, c'est une **règle de cycle de vie** qui supprime les sauvegardes de la base après 30 jours.
  Les images ne sont jamais supprimées du bucket (copie, pas synchronisation).
- **Outil** : rclone, lancé dans un conteneur Docker jetable (`rclone/rclone`), avec les dossiers
  en lecture seule. Rien à installer sur le VPS à part `age`.
- **Échec** : message sur un webhook Discord (`BACKUP_DISCORD_WEBHOOK`) et détail dans
  `/opt/nakamagames/backup.log` (1000 dernières lignes).

> ⚠️ **La clé privée est la seule façon de relire les sauvegardes de la base.** Si le PC meurt sans
> copie de la clé, toutes les sauvegardes sont perdues. Garde-en une copie dans ton gestionnaire de
> mots de passe (c'est une seule ligne `AGE-SECRET-KEY-1…`).

## Installation (une fois)

### 1. Clé age (sur le PC)

Déjà faite si `BACKUP_AGE_RECIPIENT` est renseignée dans le `.env` du VPS. Sinon :

```powershell
winget install FiloSottile.age
mkdir $HOME\.age
age-keygen -o $HOME\.age\nakamagames-backup.key
```

La commande affiche `Public key: age1…` : c'est la valeur de `BACKUP_AGE_RECIPIENT`. Copier tout
le contenu du fichier `.key` dans le gestionnaire de mots de passe.

### 2. Scaleway Object Storage (console Scaleway, pas la console Dedibox)

1. **Bucket** `soratix-backups`, région Paris, **privé**, **versioning activé**.
2. **IAM → Applications** : application `vps-backup`.
3. **IAM → Politiques** : principal `vps-backup`, portée projet `Soratix.fr`, ensembles
   `ObjectStorageObjectsWrite`, `ObjectStorageObjectsRead`, `ObjectStorageBucketsRead`.
   **Jamais** `ObjectStorageObjectsDelete` ni `ObjectStorageFullAccess`.
4. **IAM → Clés d'API** : clé pour `vps-backup` → valeurs de `BACKUP_S3_ACCESS_KEY` et
   `BACKUP_S3_SECRET_KEY` (le secret n'est affiché qu'une fois : gestionnaire de mots de passe).
5. **Bucket → Règles de cycle de vie** : règle `db-30-jours`, filtre par préfixe `db/` :
   expiration des objets après **30 jours**, expiration des versions non courantes après
   **30 jours**. Ajouter aussi l'abandon des téléversements multipart incomplets après 1 jour.

### 3. VPS

```bash
sudo apt install age                                           # une fois
scp deploy/backup.sh vps:/opt/nakamagames/                     # depuis le PC
```

Ajouter au `.env` du VPS les lignes `BACKUP_*` de `deploy/.env.example` (secret entre
apostrophes s'il contient `#` ou `$`) et retirer les anciennes `BACKUP_FTP_*`. Le webhook :
salon Discord → Modifier → Intégrations → Webhooks → Nouveau webhook → Copier l'URL.

Premier essai à la main, puis vérifier dans la console Scaleway (`db/` et `media/`) :

```bash
/opt/nakamagames/backup.sh
```

Programmer la sauvegarde quotidienne (`crontab -e` de soratix, pas de sudo). Le VPS est à
l'heure **UTC+8** : 11 h 15 au VPS = 4 h 15 à Paris en hiver, 5 h 15 en été.

```cron
15 11 * * * /opt/nakamagames/backup.sh >/dev/null 2>&1
```

## Restaurer

### Vérifier une sauvegarde (sur le PC, base de dev) — à faire de temps en temps

Télécharger un fichier `.dump.age` depuis la console Scaleway (Object Storage → `soratix-backups`
→ `db/` → Télécharger), ou par `scp vps:/opt/nakamagames/backups/<fichier> backups/`, dans
`backups/` du dépôt (ignoré par Git), puis :

```powershell
age -d -i $HOME\.age\nakamagames-backup.key -o backups\restore.dump backups\nakamagames-XXXX.dump.age
```

```bash
docker compose -f docker-compose.dev.yml exec -T postgres sh -c 'dropdb -U "$POSTGRES_USER" --if-exists restore_test && createdb -U "$POSTGRES_USER" restore_test && pg_restore -U "$POSTGRES_USER" -d restore_test --no-owner' < backups/restore.dump
```

La base `restore_test` contient alors la copie : on peut l'inspecter, puis la supprimer
(`dropdb restore_test`).

### Restaurer la production

1. Déchiffrer sur le PC (commande ci-dessus), puis `scp backups/restore.dump vps:/tmp/`.
2. Sur le VPS :

   ```bash
   cd /opt/nakamagames
   docker compose stop app
   docker compose exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner' < /tmp/restore.dump
   docker compose start app
   rm /tmp/restore.dump
   ```

### Restaurer les images

Si le volume `media` est perdu : télécharger le dossier `media/` du bucket (console, ou rclone sur
le PC), puis le recopier dans le conteneur, comme le fait `import-media.sh` :

```bash
cd /opt/nakamagames
docker compose cp ./media-restaure/. app:/app/data/media/
docker compose exec -T -u root app chown -R node:node /app/data/media
```
