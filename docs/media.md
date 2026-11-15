# Médias (images des mini-jeux)

Les images ne sont **pas** dans Git ni sur le VPS : elles sont hébergées sur l'offre OVH Perso
et servies par `https://media.soratix.fr`.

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

## Règles

- **Format** : WebP uniquement, 1280 px maximum sur le plus grand côté, environ 200 Ko maximum,
  métadonnées (EXIF, GPS…) supprimées.
- **Noms de fichiers aléatoires** (128 bits, base64url) : l'URL ne révèle jamais la réponse.
- **Pas de listing** du dossier, pas d'indexation par les moteurs de recherche (`.htaccess`).
- Le serveur n'envoie l'URL d'une image aux joueurs **qu'au moment où la question s'affiche**.
- Pas d'effet (flou, zoom…) sur les images du quiz : l'image est affichée telle quelle.
- **Droits** : uniquement des images libres ou dont on détient les droits. La source, l'auteur
  et la licence de chaque image sont enregistrés avec la question (obligatoire pour CC BY / CC BY-SA).

## Workflow d'ajout (à venir)

Un script local `pnpm media:add` :

1. prend les images sources (dossier `media/source/`, ignoré par Git) ;
2. les convertit en WebP aux bonnes dimensions et retire les métadonnées ;
3. leur donne un nom aléatoire ;
4. envoie les fichiers par FTP dans `media/<jeu>/` ;
5. produit les entrées (URL relative, crédit, licence) à rattacher aux questions.

Le mot de passe FTP reste dans le `.env` local (`OVH_FTP_*`), jamais dans Git.
