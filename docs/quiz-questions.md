# Questions du quiz

Les questions sont stockées en base de données et se gèrent depuis la page **Questions**
du site (`/admin/questions`), visible uniquement par les administrateurs.

## Devenir administrateur

Mettre son identifiant Discord dans la variable `ADMIN_DISCORD_IDS` du `.env` (plusieurs
identifiants séparés par des virgules), puis redémarrer le serveur.

> Discord → Paramètres → Avancés → **Mode développeur**, puis clic droit sur son profil →
> **Copier l'identifiant de l'utilisateur**.

## Créer une question

- **Thème** : libre, avec suggestions des thèmes existants (ex. `Manga`). Les hôtes filtrent
  les thèmes dans les réglages de partie.
- **Question** : l'intitulé (500 caractères max).
- **Image** (facultative) : cliquer, glisser-déposer ou coller (Ctrl+V). Elle est convertie en
  WebP (1280 px max, métadonnées retirées) et reçoit un nom aléatoire. Renseigner le **crédit**
  pour une image sous licence CC BY / CC BY-SA.
- **Réponses acceptées** : autant que nécessaire (ex. `My Hero Academia`, `MHA`,
  `Boku no Hero Academia`). La réponse marquée ★ est celle affichée à la révélation.
- **Tester une réponse** : tape ce qu'un joueur écrirait pour voir si elle serait acceptée.

Les modifications sont prises en compte immédiatement pour les parties suivantes.

## Fiches (onglet « Fiches »)

Une **fiche** = une image + les réponses aux questions types de sa **catégorie**. Chaque fiche
génère automatiquement une question par question type renseignée. Exemple, catégorie
**Personnage** :

| Question type                         | Réponses                                     |
| ------------------------------------- | -------------------------------------------- |
| Comment s'appelle ce personnage ?     | Izuku Midoriya, Deku                         |
| De quelle œuvre vient ce personnage ? | My Hero Academia, MHA, Boku no Hero Academia |

- Une fiche ne sert qu'**une fois par partie** (sinon la 2e question sur la même image serait
  évidente) ; le nombre de questions affiché dans les réglages en tient compte.
- À la révélation, toute la fiche s'affiche : « Izuku Midoriya — My Hero Academia ».
- Une question type laissée vide ne génère simplement pas de question.
- **Saisie en série** : « Enregistrer et en ajouter une autre » garde la catégorie et le thème.
- Une réponse tapée sans appuyer sur Entrée est conservée en quittant le champ.

### Catégories (onglet « Catégories »)

Créées au premier démarrage : Personnage, Lieu / monument, Affiche, Drapeau, Logo. On peut en
ajouter (jusqu'à 6 questions types chacune), reformuler une question type (les réponses déjà
saisies sont conservées) ou supprimer une catégorie vide.

## Comment les réponses sont comparées

Le joueur tape librement ; sa réponse est acceptée si elle correspond à l'une des réponses
listées, en ignorant :

- les majuscules, les accents, la ponctuation et les espaces (`saint exupery` = `Saint-Exupéry`) ;
- l'article de tête : le, la, les, l', un, une, des, du, de, d', the, a, an ;
- les fautes de frappe : aucune jusqu'à 3 lettres, 1 jusqu'à 5, 2 jusqu'à 10, 3 au-delà ;
- **sauf pour les nombres**, qui doivent être exacts (`1789` ≠ `1798`).

Inutile donc d'ajouter les variantes d'accents ou de majuscules : ajoute plutôt les surnoms,
sigles, titres alternatifs, et les nombres en lettres (`11|onze`).

## Import / export en masse

- **Exporter CSV** : toutes les questions dans un fichier ouvrable avec Excel / Google Sheets
  (pratique comme sauvegarde ou pour retoucher en masse).
- **Importer CSV / JSON** : ajoute les questions du fichier ; celles déjà présentes (même thème
  et même intitulé) sont ignorées, les lignes invalides sont listées avec la raison.

Format CSV (séparateur `;` ou `,`, encodage UTF-8) :

```csv
theme;question;reponses;image;credit
Géographie;Quelle est la capitale de l'Australie ?;Canberra;;
Manga;De quel anime est tiré ce personnage ?;My Hero Academia|MHA|Boku no Hero Academia;;
```

`reponses` : réponses séparées par `|`. `image` : chemin d'une image déjà envoyée
(`quiz/xxxx.webp`, tel qu'exporté) — pour une nouvelle image, utiliser le formulaire.

Format JSON :

```json
{ "theme": "Sciences", "questions": [{ "question": "Symbole de l'or ?", "answers": ["Au"] }] }
```

## Questions d'exemple

Au tout premier démarrage (base vide), les fichiers de `apps/server/content/quiz/` sont
importés automatiquement (10 questions « Exemples »). Supprime-les depuis la page quand tu as
les tiennes.
