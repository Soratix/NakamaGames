# Sauvegardes de la base

## Principe

```text
VPS, chaque nuit vers 4 h 15 (heure de Paris), cron de soratix : /opt/nakamagames/backup.sh
  pg_dump -Fc ──► age (clé PUBLIQUE) ──► FTP ──► OVH Perso : backups/nakamagames-AAAAMMJJ-HHMMSS.dump.age
```

- **Chiffrement** avec [age](https://age-encryption.org) : le VPS ne connaît que la clé publique.
  Une sauvegarde volée (sur le VPS ou chez OVH) est illisible sans la clé privée, gardée sur le PC.
- **Rien en clair sur le disque** : le dump passe directement de `pg_dump` à `age` par un tube.
- **Transport** : OVH Perso **ne propose pas FTPS** (`AUTH TLS` refusé) ni SFTP (offre Pro).
  En production `BACKUP_FTP_SECURE=false` : FTP en clair avec le compte FTP principal (choix
  assumé : les sauvegardes sont chiffrées par age, seul le mot de passe FTP circule en clair).
  Avec `true` (défaut), FTPS est exigé avec certificat vérifié. Le mot de passe n'apparaît jamais
  dans la liste des processus.
- **Rotation** : on garde les **7 derniers jours** (`BACKUP_RETENTION_DAYS`). Les anciennes ne sont
  supprimées qu'après l'envoi réussi de la nouvelle.
- **Échec** : message sur un webhook Discord (`BACKUP_DISCORD_WEBHOOK`) et détail dans
  `/opt/nakamagames/backup.log` (1000 dernières lignes).
- Les images (volume `media`) ne sont **pas** sauvegardées : elles iront sur `media.soratix.fr`.

> ⚠️ **La clé privée est la seule façon de relire les sauvegardes.** Si le PC meurt sans copie de
> la clé, toutes les sauvegardes sont perdues. Garde-en une copie dans ton gestionnaire de mots
> de passe (c'est une seule ligne `AGE-SECRET-KEY-1…`).

## Installation (une fois)

### 1. Clé age (sur le PC)

```powershell
winget install FiloSottile.age
mkdir $HOME\.age
age-keygen -o $HOME\.age\nakamagames-backup.key
```

La commande affiche `Public key: age1…` : c'est la valeur de `BACKUP_AGE_RECIPIENT`. Copier tout
le contenu du fichier `.key` dans le gestionnaire de mots de passe.

### 2. Dossier sur OVH Perso (FTP)

À la **racine FTP** (à côté de `www/`, jamais dedans) : créer `backups/` et y déposer
`infra/ovh/backups/.htaccess`. Ce dossier n'est rattaché à aucun domaine (Multisite).

### 3. VPS

```bash
sudo apt install age lftp                                      # une fois
scp deploy/backup.sh vps:/opt/nakamagames/                     # depuis le PC
```

Ajouter au `.env` du VPS les lignes `BACKUP_*` de `deploy/.env.example` (mot de passe FTP entre
apostrophes s'il contient `#` ou `$`). Le webhook : salon Discord → Modifier → Intégrations →
Webhooks → Nouveau webhook → Copier l'URL.

Premier essai à la main, puis vérifier le fichier sur OVH :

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

Télécharger un fichier `.dump.age` depuis `backups/` (FileZilla…) dans `backups/` du dépôt
(ignoré par Git), puis :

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
