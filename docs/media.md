# Médias (images des mini-jeux)

Les images ne sont **pas** dans Git : elles sont stockées **sur le VPS**, dans le volume Docker
`media` (`/app/data/media/<jeu>/…` dans le conteneur `app`), et servies par le serveur Node sur
`https://nakamagames.soratix.fr/api/media/…` (cache d'un an, noms immuables).

Elles sont sauvegardées chaque nuit sur Scaleway Object Storage par `backup.sh`
(voir [sauvegardes](sauvegardes.md)).

> Historique : jusqu'en janvier 2027, les images étaient envoyées par FTP sur l'hébergement OVH
> Perso et servies par `media.soratix.fr`. Le code FTP (`FtpMediaStore`, variables `MEDIA_FTP_*`)
> existe encore dans le serveur mais n'est plus utilisé : sans `MEDIA_FTP_HOST`, le serveur garde
> les images localement. Il pourra être retiré.

## Rapatriement depuis OVH (une fois, avant l'expiration de l'hébergement)

La base ne contient que des chemins relatifs (`quiz/xxxx.webp`) : l'URL complète est calculée au
démarrage du serveur selon le stockage actif. Changer de stockage ne touche donc pas la base.

Sur le VPS, dans `/opt/nakamagames`, **avec l'ancien `compose.yml` encore en place** (les lignes
`MEDIA_FTP_*` sont toujours dans `.env`) :

1. `./import-media.sh` : télécharge les images depuis OVH dans `media-import/`, vérifie leurs
   noms, puis les copie dans le volume `media`. Le serveur continue de servir les images d'OVH
   pendant ce temps : aucune coupure. N'ajouter aucune image depuis l'administration entre cette
   étape et la suivante (ou relancer le script juste avant : il est sans risque).
2. Mettre en place le nouveau `compose.yml` (il ne transmet plus `MEDIA_FTP_*` au serveur) : voir
   « Migration » dans [déploiement](deploiement.md). Au démarrage, le journal de `app` indique
   `images : locales (data/media)`.
3. `./import-media.sh --verify` : chaque image doit répondre `200 image/webp` sur `/api/media/…`.
4. Retirer de `.env` les lignes `MEDIA_FTP_*` et `MEDIA_BASE_URL`, devenues inutiles.

Le dossier `media-import/` peut être gardé comme copie supplémentaire (quelques centaines de Ko).

## Règles

- **Format** : WebP uniquement, 1280 px maximum sur le plus grand côté, environ 200 Ko maximum,
  métadonnées (EXIF, GPS…) supprimées.
- **Noms de fichiers aléatoires** (128 bits, base64url) : l'URL ne révèle jamais la réponse.
- **Pas de listing** du dossier (le serveur ne sert que des chemins exacts) et pas d'indexation par
  les moteurs de recherche (en-tête `X-Robots-Tag: noindex`).
- Le serveur n'envoie l'URL d'une image aux joueurs **qu'au moment où la question s'affiche**.
- Pas d'effet (flou, zoom…) sur les images du quiz : l'image est affichée telle quelle.
- **Droits** : uniquement des images libres ou dont on détient les droits. La source, l'auteur
  et la licence de chaque image sont enregistrés avec la question (obligatoire pour CC BY / CC BY-SA).

## Ajout d'une image

Depuis la page d'administration (formulaire de question, fiche ou tri) : le serveur convertit
l'image en WebP (1280 px max, métadonnées retirées), lui donne un nom aléatoire et l'enregistre dans
`/app/data/media/<jeu>/` (volume `media`). La base ne garde que le chemin relatif (`quiz/xxxx.webp`) : changer de stockage
ne demande aucune modification de la base.
