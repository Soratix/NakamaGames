# Questions du quiz

Les questions sont stockées en base de données et se gèrent depuis la page **Questions**
du site (`/admin/questions`), visible uniquement par les administrateurs.

## Devenir administrateur

Mettre son identifiant Discord dans la variable `ADMIN_DISCORD_IDS` du `.env` (plusieurs
identifiants séparés par des virgules), puis redémarrer le serveur.

> Discord → Paramètres → Avancés → **Mode développeur**, puis clic droit sur son profil →
> **Copier l'identifiant de l'utilisateur**.

## Créer une question

- **Tag** : un seul, choisi dans la liste (onglet **Tags**) ; « + nouveau tag » en crée un sans
  quitter le formulaire.
- **Question** : l'intitulé (500 caractères max).
- **Image** (facultative) : cliquer, glisser-déposer ou coller (Ctrl+V). Elle est convertie en
  WebP (1280 px max, métadonnées retirées) et reçoit un nom aléatoire. Renseigner le **crédit**
  pour une image sous licence CC BY / CC BY-SA.
- **Réponses acceptées** : autant que nécessaire (ex. `My Hero Academia`, `MHA`,
  `Boku no Hero Academia`). La réponse marquée ★ est celle affichée à la révélation.
- **Tester une réponse** : tape ce qu'un joueur écrirait pour voir si elle serait acceptée.

Les modifications sont prises en compte immédiatement pour les parties suivantes.

## Tags (onglet « Tags »)

Liste de départ : Manga, Anime, Film, Série, Jeu vidéo, Dessin animé, BD / Comics, Géographie,
Histoire, Sciences, Littérature, Art, Musique, Sport, Cuisine, Animaux, Marques. On peut en
ajouter, en renommer, en supprimer (le tag est alors retiré des questions et fiches qui le
portent ; elles restent jouables).

**En partie**, l'hôte clique sur chaque tag : indifférent → ✓ inclus → ✕ exclu.

- Aucun tag inclus : toutes les questions sortent, sauf celles qui portent un tag exclu.
- Des tags inclus : seules les questions portant au moins un tag inclus sortent, toujours sauf
  celles qui portent un tag exclu (ex. inclure Manga + Anime, exclure Sport).
- Le nombre de questions disponibles s'affiche en direct ; seuls les tags utilisés sont proposés.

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
- **Saisie en série** : « Enregistrer et en ajouter une autre » garde la catégorie et les tags.
- Une réponse tapée sans appuyer sur Entrée est conservée en quittant le champ.

### Fiches texte : citations et paroles

Les catégories **Citation** et **Paroles de musique** montrent un **texte** (affiché en citation)
à la place de l'image :

- Citation : « Qui a dit cette citation ? » · « De quelle œuvre vient cette citation ? »
- Paroles de musique : « De quelle chanson viennent ces paroles ? » · « Qui interprète cette chanson ? »

### Catégories (onglet « Catégories »)

Par défaut : Personnage, Lieu / monument, Affiche, Drapeau, Logo (fiches image), Citation et
Paroles de musique (fiches texte). On peut en ajouter (image ou texte, jusqu'à 6 questions types
chacune), reformuler une question type (les réponses déjà
saisies sont conservées) ou supprimer une catégorie vide.

## Questions de tri (onglet « Tri »)

Une consigne (« Classe ces films du plus ancien au plus récent ») et **3 à 6 éléments**, chacun
un **texte** et/ou une **image**, saisis **dans le bon ordre**. Un **détail** facultatif par
élément (« 1977 ») n'apparaît qu'à la révélation.

En partie :

- les éléments sont mélangés (même ordre de départ pour tous) ; chacun les range par
  glisser-déposer ou avec ▲▼ ;
- **pas de validation** : l'ordre affiché à la fin du chrono est celui qui compte (pas de fin
  anticipée) ;
- **points** = 100 × éléments bien placés ÷ nombre d'éléments (ex. 2 sur 4 = 50), sans
  rapidité ;
- à la révélation : le bon ordre, les détails, et ✓ / ✗ sur chacun de tes emplacements.

## Questions d'estimation (onglet « Estimation »)

La réponse est un **nombre** (« Combien de marches compte la tour Eiffel ? », « En quelle année
est sorti Pokémon Rouge ? ») et c'est le plus proche qui marque. Pour chaque question :

- **Bonne réponse** (nombre, décimales permises) et **unité** facultative (« marches », « km »),
  affichée sous la question et à la révélation ; vide pour une année.
- **Tolérance** : l'écart à partir duquel on ne marque plus rien, **en %** pour les quantités
  (±50 % par défaut) ou **en unités** pour les années (ex. ±20 ans) — sinon 1990 pour 1996
  ne ferait que 0,3 % d'écart.
- **Précision** facultative montrée à la révélation, **image** facultative.
- **Tester une proposition** : montre l'écart et les points qu'elle rapporterait.

En partie :

- chaque joueur fait **une seule proposition**, verrouillée dès qu'elle est envoyée ; la question
  se termine quand tout le monde a répondu (ou à la fin du chrono) ;
- les propositions restent **cachées** jusqu'à la révélation (le classement montre seulement
  « ✓ répondu ») ;
- **points** = 100 × (1 − (écart / tolérance)²), arrondis, 0 au-delà de la tolérance, **sans
  rapidité**. Ex. tolérance ±50 % : 10 % d'écart → 96, 25 % → 75, 40 % → 36 ;
- à la révélation : la bonne valeur, puis toutes les propositions de la plus proche à la plus
  éloignée, avec l'écart et les points de chacun.

Formats acceptés à la saisie : `1 700 000`, `1'700'000`, `1.700.000`, `42,195`, `3.14`,
`1,5 k`, `2 M`, `3 millions`, `1,2 milliard`, et une unité en fin est ignorée (`330 m`,
`1665 marches` ; le « m » minuscule veut dire mètres, pas millions). Un aperçu « = 1 700 000 »
s'affiche avant de valider.

25 questions de départ sont créées par la migration (tags Histoire, Géographie, Sciences, Jeu
vidéo, Manga, Film, Musique, Sport, Marques).

## Comment les réponses sont comparées

Le joueur tape librement ; sa réponse est acceptée si elle correspond à l'une des réponses
listées, en ignorant :

- les majuscules, les accents, la ponctuation et les espaces (`saint exupery` = `Saint-Exupéry`) ;
- l'article de tête : le, la, les, l', un, une, des, du, de, d', the, a, an ;
- le **s ou x final** des mots de 4 lettres ou plus (`miserable` = `Les Misérables`) ;
- les fautes de frappe (lettres comptées sans les espaces) : **aucune en dessous de 8 lettres**,
  1 de 8 à 15 lettres, 2 à partir de 16 (`Deku` et `Pikachu` doivent être exacts,
  `Midorya Izuku` est accepté pour `Midoriya Izuku`) ;
- **sauf pour les nombres**, qui doivent être exacts (`1789` ≠ `1798`).

Inutile donc d'ajouter les variantes d'accents ou de majuscules : ajoute plutôt les surnoms,
sigles, titres alternatifs, et les nombres en lettres (`11|onze`).

## Import / export en masse

- **Exporter CSV** : toutes les questions dans un fichier ouvrable avec Excel / Google Sheets
  (pratique comme sauvegarde ou pour retoucher en masse).
- **Importer CSV / JSON** : ajoute les questions du fichier ; celles déjà présentes (même intitulé) sont ignorées, les lignes invalides sont listées avec la raison.

Format CSV (séparateur `;` ou `,`, encodage UTF-8) :

```csv
tags;question;reponses;image;credit
Géographie;Quelle est la capitale de l'Australie ?;Canberra;;
Manga;De quel anime est tiré ce personnage ?;My Hero Academia|MHA|Boku no Hero Academia;;
```

`tags` : noms des tags séparés par `|` (créés automatiquement s'ils n'existent pas ; l'ancien en-tête `theme` est accepté). `reponses` : réponses séparées par `|`. `image` : chemin d'une image déjà envoyée
(`quiz/xxxx.webp`, tel qu'exporté) — pour une nouvelle image, utiliser le formulaire.

Format JSON :

```json
{ "tags": "Sciences", "questions": [{ "question": "Symbole de l'or ?", "answers": ["Au"] }] }
```

## Questions d'exemple

Au tout premier démarrage (base vide), les fichiers de `apps/server/content/quiz/` sont
importés automatiquement (10 questions « Exemples »). Supprime-les depuis la page quand tu as
les tiennes.
