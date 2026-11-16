# Déploiement sur le VPS

## Principe

```text
git push main ──► GitHub Actions : vérifications, puis build des images
                   ghcr.io/soratix/nakamagames-server  (Node : API + temps réel)
                   ghcr.io/soratix/nakamagames-web     (Caddy : HTTPS + front)
VPS ──► deploy.sh : docker compose pull + up -d   (le VPS ne build jamais rien)
```

Sur le VPS, tout vit dans `/opt/nakamagames` :

| Fichier       | Origine                         | Rôle                                                              |
| ------------- | ------------------------------- | ----------------------------------------------------------------- |
| `compose.yml` | copie de `deploy/compose.yml`   | les 3 conteneurs (caddy, app, postgres)                           |
| `deploy.sh`   | copie de `deploy/deploy.sh`     | mise à jour                                                       |
| `backup.sh`   | copie de `deploy/backup.sh`     | sauvegarde quotidienne (cron, voir [sauvegardes](sauvegardes.md)) |
| `.env`        | créé à la main (droits **600**) | secrets de production (jamais dans Git)                           |

## Réseau et sécurité

- **Caddy** utilise le réseau de l'hôte : il écoute sur 80/443 en IPv4 et IPv6, et **ufw**
  s'applique normalement. Seuls `80/tcp` et `443/tcp` sont ouverts (HTTP/3 désactivé).
- **app** (3000) et **postgres** (5432) sont publiés sur `127.0.0.1` uniquement.
- Logs Docker limités à 3 × 10 Mo par conteneur ; `deploy.sh` supprime les anciennes images.

## Première installation (une fois)

1. Ouvrir 80 et 443 dans le pare-feu : `sudo ufw allow 80/tcp` et `sudo ufw allow 443/tcp`.
2. Créer le dossier : `sudo install -d -o soratix -g soratix -m 750 /opt/nakamagames`.
3. Depuis le PC : `scp deploy/compose.yml deploy/deploy.sh vps:/opt/nakamagames/`.
4. Sur le VPS : créer `/opt/nakamagames/.env` à partir de `deploy/.env.example`,
   puis `chmod 600 /opt/nakamagames/.env`.
5. Se connecter au registre d'images (token GitHub classique `read:packages`) :
   `docker login ghcr.io -u Soratix` (coller le token quand il est demandé).
6. Lancer : `/opt/nakamagames/deploy.sh`.

## Mise à jour

Après un push sur `main` et une CI verte :

```bash
ssh vps /opt/nakamagames/deploy.sh
```

Revenir à une version précédente : mettre `IMAGE_TAG=sha-xxxxxxx` dans `.env`, puis relancer
`deploy.sh`.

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
