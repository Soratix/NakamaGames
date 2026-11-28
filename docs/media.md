# Médias (images des mini-jeux)

Les images ne sont **pas** dans Git : elles sont hébergées sur l'offre OVH Perso et servies par
`https://media.soratix.fr`. Le serveur les y envoie par FTP au moment de l'ajout (page
d'administration). Sans `MEDIA_FTP_*`, il les garde sur le VPS (volume `media`, servies par
`/api/media/…`) : c'est le mode de repli et celui du développement local.

## Organisation sur OVH Perso (accès FTP)

```text
/                    racine FTP
├── www/             sites existants (ne pas toucher)
├── media/           servi par media.soratix.fr (Multisite + SSL)
│   ├── .htaccess    copie de infra/ovh/media/.htaccess
│   └── quiz/        un sous-dossier par mini-jeu
│       └── 3Hq9…Xw.webp
└── backups/         sauvegardes chiffrées de la base, rattaché à AUCUN domaine
    └── .htaccess    copie de infra/ovh/backups/.htaccess
```

## Mise en place sur OVH (une fois)

1. **Dossier** : à la racine FTP (à côté de `www/`), créer `media/` et y déposer
   `infra/ovh/media/.htaccess`.
2. **Sous-domaine** : espace client OVH → Hébergements → onglet **Multisite** → Ajouter un domaine
   → `media.soratix.fr`, dossier racine `media`, **SSL** coché (laisser OVH créer l'entrée DNS).
   Attendre que le certificat soit actif : `https://media.soratix.fr/` doit répondre (403 attendu,
   le listing est interdit).
3. **VPS** : ajouter à `/opt/nakamagames/.env` (mêmes identifiants FTP que les sauvegardes) :

   ```bash
   MEDIA_FTP_HOST=ftp.clusterXXX.hosting.ovh.net
   MEDIA_FTP_USER=…
   MEDIA_FTP_PASSWORD='…'
   MEDIA_FTP_DIR=media
   MEDIA_FTP_SECURE=false   # le FTP d'OVH Perso refuse TLS
   ```

   puis, **avant** de redémarrer le serveur, migrer les images déjà envoyées :
   `/opt/nakamagames/migrate-media.sh` (copie, envoi, puis vérification de chaque URL publique ;
   ne supprime rien). Si tout est OK : `docker compose up -d app`.

> Tant que le serveur n'a pas redémarré, il ignore les nouvelles variables : la migration se fait
> donc sans coupure, et en cas d'échec il suffit de retirer les lignes `MEDIA_FTP_*`.

## Règles

- **Format** : WebP uniquement, 1280 px maximum sur le plus grand côté, environ 200 Ko maximum,
  métadonnées (EXIF, GPS…) supprimées.
- **Noms de fichiers aléatoires** (128 bits, base64url) : l'URL ne révèle jamais la réponse.
- **Pas de listing** du dossier, pas d'indexation par les moteurs de recherche (`.htaccess`).
- Le serveur n'envoie l'URL d'une image aux joueurs **qu'au moment où la question s'affiche**.
- Pas d'effet (flou, zoom…) sur les images du quiz : l'image est affichée telle quelle.
- **Droits** : uniquement des images libres ou dont on détient les droits. La source, l'auteur
  et la licence de chaque image sont enregistrés avec la question (obligatoire pour CC BY / CC BY-SA).

## Ajout d'une image

Depuis la page d'administration (formulaire de question, fiche ou tri) : le serveur convertit
l'image en WebP (1280 px max, métadonnées retirées), lui donne un nom aléatoire et l'envoie dans
`media/<jeu>/`. La base ne garde que le chemin relatif (`quiz/xxxx.webp`) : changer de stockage
ne demande aucune modification de la base.
