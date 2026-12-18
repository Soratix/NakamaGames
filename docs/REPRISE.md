# Prompt de reprise (nouvelle conversation)

Copier tout le bloc ci-dessous comme premier message d'une nouvelle conversation, ouverte dans le
dossier du projet.

```markdown
Salut ! On reprend **NakamaGames**, mon site de mini-jeux multijoueurs entre amis, que tu as
construit avec moi dans une conversation précédente. Le code est dans ce dossier (dépôt GitHub
`Soratix/NakamaGames`, branche `main`), en ligne sur https://nakamagames.soratix.fr.
Commence par lire `README.md`, `docs/deploiement.md`, `docs/media.md` et `docs/quiz-questions.md`,
puis `git log --oneline -15`, pour te remettre dans le contexte.

## Où on en est

- **Stack** : monorepo pnpm (Node 26, TypeScript 6) — `apps/web` (React + Vite + Tailwind,
  React Router), `apps/server` (Fastify + Socket.IO, Drizzle + PostgreSQL 18), `packages/shared`
  (types, comparaison des réponses, règles du quiz). Tests vitest (100), CI GitHub Actions qui
  vérifie puis publie les images Docker sur GHCR.
- **Fait** : connexion Discord (scope identify, sessions hachées), salons (code, lien, invités,
  chat, hôte/transfert, public/privé, reconnexion 30 s), **quiz** (réponse libre tolérante, barème
  100→50 après la 1re bonne réponse, propositions visibles en option, anti-spoiler, arrivée en
  cours de partie, hôte invité ne peut pas lancer), **administration** (onglets Questions, Fiches,
  Tri, Catégories, Tags ; réservée à `ADMIN_DISCORD_IDS`).
- **Contenu du quiz** : questions rédigées ; **fiches** (image OU texte en citation + réponses par
  question type de leur catégorie → questions générées, une par fiche et par partie) ; catégories
  Personnage, Lieu / monument, Affiche, Drapeau, Logo (image), Citation, Paroles de musique
  (texte) ; **questions de tri** (3 à 6 éléments texte/image, ordre retenu à la fin du chrono,
  points = part d'éléments bien placés, sans rapidité) ; **questions d'estimation** (réponse
  chiffrée, une proposition verrouillée et cachée, points = 100 × (1 − (écart / tolérance)²) avec
  tolérance en % ou en unités par question, sans rapidité) ; **un seul tag** par élément, l'hôte inclut
  / exclut des tags en partie.
- **Prod** : VPS Debian 13 (`ssh vps`, utilisateur soratix, 2 vCPU / 2 Go), Docker Compose dans
  `/opt/nakamagames` derrière le **Caddy frontal** du VPS (HTTPS pour tous mes sites, dépôt
  `Sites/vps-infra`) ; le caddy de NakamaGames sert le front sur 127.0.0.1:8080, app et postgres
  sur 127.0.0.1. ufw : 22/80/443 tcp seulement. Déploiement **automatique** après CI
  verte sur `main` (sauvegarde, puis `deploy.sh`, puis contrôle). Migrations Drizzle appliquées au démarrage du serveur. Images des questions :
  sur le VPS (volume `media`, servies par `/api/media/…`). Sauvegardes chaque nuit : base chiffrée
  (age) + images, sur le VPS (7 jours) et sur Scaleway Object Storage (bucket `soratix-backups`).
  Plus rien chez OVH (hébergement expiré fin janvier 2027).

## Règles de travail (importantes)

- **Demande-moi confirmation avant toute commande exécutée sur le VPS** (même en lecture seule).
  `sudo` demande un mot de passe : donne-moi la commande, je la tape moi-même.
- Avant un déploiement qui modifie le schéma de la base : `pg_dump` de la prod rapatrié dans
  `backups/` (ignoré par Git), avec mon accord.
- Secrets uniquement dans `.env` (jamais versionnés, jamais affichés : vérifie-les par longueur).
  Valeurs contenant `#` ou `$` : entre apostrophes.
- Sur ce PC (Windows), les clés SSH sont chargées dans l'agent **Git Bash** : pour `git push` et
  `ssh vps`, utilise Bash avec `source ~/.ssh/agent.env`.
- Arrêter `pnpm dev` en tâche de fond laisse des processus node orphelins (ports 5173/3000) : les
  tuer par ligne de commande contenant `NakamaGames\(apps|node_modules)`.
- Tester l'admin en local : compte de test (discord_id `2`) + session insérés en base, dev lancé
  avec `ADMIN_DISCORD_IDS="<mon id>,2" pnpm dev`, puis supprimer le compte de test.
- Commits réguliers et clairs en français, `pnpm check` vert avant chaque commit, puis attendre la
  CI. Réponds-moi en français, explique brièvement les choix techniques, et pose-moi la question
  plutôt que de supposer dès qu'un choix touche au gameplay.

## Prochaines étapes possibles

1. **Nettoyage** : retirer le code FTP du serveur (`FtpMediaStore`, `MEDIA_FTP_*`,
   `MEDIA_BASE_URL`, dépendance `basic-ftp`) et le dossier `infra/ovh/`, devenus inutiles.
2. **Clé de sauvegarde limitée à l'IP du VPS** (condition IAM Scaleway), une fois les sauvegardes
   vérifiées.
3. **Système d'amis** (demandes, présence, invitation dans un salon depuis la liste).
4. Ensuite : statistiques / historique, son, deuxième mini-jeu.

On commence par : <écris ici ce que tu veux faire>
```
