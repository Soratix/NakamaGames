# Déploiement sur le VPS

## Principe

```text
git push main ──► GitHub Actions : vérifications, puis build des images
                   ghcr.io/soratix/nakamagames-server  (Node : API + temps réel)
                   ghcr.io/soratix/nakamagames-web     (Caddy : front + relais de l'API)
              ──► job « Déploiement sur le VPS » : ssh ──► auto-deploy.sh
                   sauvegarde (backup.sh) ──► deploy.sh (pull + up -d) ──► contrôle /api/health
```

Sur le VPS, tout vit dans `/opt/nakamagames` :

| Fichier          | Origine                          | Rôle                                                              |
| ---------------- | -------------------------------- | ----------------------------------------------------------------- |
| `compose.yml`    | copie de `deploy/compose.yml`    | les 3 conteneurs (caddy, app, postgres)                           |
| `deploy.sh`      | copie de `deploy/deploy.sh`      | mise à jour                                                       |
| `auto-deploy.sh` | copie de `deploy/auto-deploy.sh` | lancé par la CI : sauvegarde, `deploy.sh`, contrôle               |
| `backup.sh`      | copie de `deploy/backup.sh`      | sauvegarde quotidienne (cron, voir [sauvegardes](sauvegardes.md)) |
| `.env`           | créé à la main (droits **600**)  | secrets de production (jamais dans Git)                           |
| `backups/`       | créé par `backup.sh`             | sauvegardes chiffrées de la base des 7 derniers jours             |

## Réseau et sécurité

```text
Internet ──► Caddy FRONTAL du VPS (80/443, HTTPS pour tous les sites — dépôt Sites/vps-infra)
               └─ nakamagames.soratix.fr ──► 127.0.0.1:8080 : conteneur caddy (front + relais)
                                                 └─ /api/*, /socket.io/* ──► app:3000 ──► postgres
```

- Le **Caddy frontal** (installé sur le VPS, hors Docker) gère les certificats et HTTPS pour
  nakamagames.soratix.fr, soratix.fr et soraxiv.soratix.fr. Seuls `80/tcp` et `443/tcp` sont
  ouverts dans **ufw**.
- Le conteneur **caddy** de NakamaGames sert le front en HTTP simple sur `127.0.0.1:8080` et relaie
  l'API vers `app`. Il fait confiance au frontal pour l'IP réelle des visiteurs
  (`trusted_proxies`) : les limites de requêtes restent par visiteur.
- **app** (3000) et **postgres** (5432) sont publiés sur `127.0.0.1` uniquement.
- Logs Docker limités à 3 × 10 Mo par conteneur ; `deploy.sh` supprime les anciennes images.

## Première installation (une fois)

Prérequis : le Caddy frontal (voir `Sites/vps-infra/README.md`).

1. Créer le dossier : `sudo install -d -o soratix -g soratix -m 750 /opt/nakamagames`.
2. Depuis le PC : `scp deploy/compose.yml deploy/deploy.sh deploy/backup.sh vps:/opt/nakamagames/`.
3. Sur le VPS : créer `/opt/nakamagames/.env` à partir de `deploy/.env.example`,
   puis `chmod 600 /opt/nakamagames/.env`.
4. Se connecter au registre d'images (token GitHub classique `read:packages`) :
   `docker login ghcr.io -u Soratix` (coller le token quand il est demandé).
5. Lancer : `/opt/nakamagames/deploy.sh`.
6. Sauvegardes : voir [sauvegardes](sauvegardes.md).

## Migration depuis OVH (janvier 2027, une fois)

Avant : NakamaGames avait son propre Caddy sur 80/443, les images sur OVH (`media.soratix.fr`) et
les sauvegardes envoyées sur OVH par FTP. Après : tout est sur le VPS, derrière le Caddy frontal.
Coupure attendue : quelques secondes (le temps que le frontal prenne les ports 80/443).

1. **Pousser sur `main`** les modifications et attendre la CI verte (nouvelle image `web`).
   Tant que l'ancien `compose.yml` est sur le VPS, la nouvelle image fonctionne comme avant.
   Vérifier sa configuration Caddy sur le VPS (doit finir par `Valid configuration`) :

   ```bash
   docker run --rm -e SITE_ADDRESS=:8080 -e API_UPSTREAM=app:3000 \
     ghcr.io/soratix/nakamagames-web:latest caddy validate --config /etc/caddy/Caddyfile
   ```

2. **Frontal installé mais arrêté** : `Sites/vps-infra/README.md`, étapes 1 à 3
   (`sudo systemctl stop caddy` : il ne doit pas encore prendre 80/443).
3. **Images** : copier `deploy/import-media.sh` sur le VPS, puis `./import-media.sh`
   (voir [médias](media.md)). Le site sert toujours les images d'OVH.
4. **Sauvegarde de sécurité** avec l'ancien script : `./backup.sh`.
5. **Nouveaux fichiers** (depuis le PC) :

   ```bash
   ssh vps 'cp /opt/nakamagames/compose.yml /opt/nakamagames/compose.yml.avant-migration'
   scp deploy/compose.yml deploy/backup.sh deploy/import-media.sh vps:/opt/nakamagames/
   ```

6. **Bascule** (sur le VPS) :

   ```bash
   cd /opt/nakamagames && ./deploy.sh      # caddy de NakamaGames passe sur 127.0.0.1:8080
   sudo systemctl enable --now caddy       # le frontal prend 80/443 et obtient les certificats
   ```

7. **Vérifications** :
   - `curl -sI https://nakamagames.soratix.fr | head -3` → `HTTP/2 200` ;
   - `./import-media.sh --verify` → toutes les images en 200 ;
   - jeu, connexion Discord et page d'administration depuis le navigateur ;
   - `docker compose logs app | tail` : les IP des visiteurs sont des IP publiques (pas `172.…`).
8. **Sauvegardes** : renseigner les lignes `BACKUP_S3_*` dans `.env` ([sauvegardes](sauvegardes.md)),
   lancer `./backup.sh` à la main et vérifier le bucket.
9. **Nettoyage** : retirer de `.env` les lignes `MEDIA_*` et `BACKUP_FTP_*` ; l'ancien volume des
   certificats peut être supprimé : `docker volume rm nakamagames_caddy_data nakamagames_caddy_config`.

**Retour arrière** (avant l'expiration d'OVH, le 28/01/2027) :

```bash
sudo systemctl disable --now caddy
cd /opt/nakamagames && cp compose.yml.avant-migration compose.yml && docker compose up -d --remove-orphans
```

## Mise à jour

**Automatique** : un push sur `main` → CI verte → le job « Déploiement sur le VPS » lance
`auto-deploy.sh` (sauvegarde de la base, `deploy.sh`, contrôle de `/api/health`). Si le contrôle
échoue, le job passe au rouge et affiche les derniers logs du serveur.

À la main, si besoin : `ssh vps /opt/nakamagames/deploy.sh`.

Revenir à une version précédente : mettre `IMAGE_TAG=sha-xxxxxxx` dans `.env`, puis relancer
`deploy.sh`.

Les fichiers de `deploy/` copiés sur le VPS (`compose.yml`, scripts) ne sont **pas** mis à jour
par la CI : après les avoir modifiés, les recopier avec `scp`.

### Déploiement automatique : mise en place (une fois)

1. Copier le script sur le VPS : `scp deploy/auto-deploy.sh vps:/opt/nakamagames/`, puis
   `ssh vps chmod +x /opt/nakamagames/auto-deploy.sh`.
2. Clé SSH dédiée (Git Bash) :
   `ssh-keygen -t ed25519 -N "" -C "github-actions nakamagames" -f ~/.ssh/nakamagames-deploy`.
3. L'autoriser sur le VPS, **limitée au seul script** (le `sed` garantit qu'elle arrive sur sa
   propre ligne) :

   ```bash
   echo "command=\"/opt/nakamagames/auto-deploy.sh\",restrict $(cat ~/.ssh/nakamagames-deploy.pub)" |
     ssh vps 'sed -i -e "\$a\\" ~/.ssh/authorized_keys && cat >> ~/.ssh/authorized_keys'
   ```

4. Secrets du dépôt NakamaGames (Settings → Secrets and variables → Actions) : `VPS_HOST`
   (`155.94.134.253`), `VPS_USER` (`soratix`), `VPS_KNOWN_HOSTS`
   (`ssh-keygen -F 155.94.134.253 | grep -v '^#'`) et `VPS_SSH_KEY` (contenu de
   `~/.ssh/nakamagames-deploy`).

## Accès à la base depuis le PC

```bash
ssh -L 5433:127.0.0.1:5432 vps
```

Puis se connecter à `localhost:5433` (5433 pour ne pas entrer en conflit avec la base de dev).

## Commandes utiles (sur le VPS)

```bash
cd /opt/nakamagames
docker compose ps                 # état des conteneurs
docker compose logs -f app        # logs du serveur
docker compose restart app        # redémarrer un service
```
