# Questions du quiz : format et ajout

Les questions sont des fichiers dans [`apps/server/content/quiz/`](../apps/server/content/quiz/),
au format **CSV** (Excel, Google Sheets, LibreOffice) ou **JSON**. Tous les fichiers `.csv` et
`.json` du dossier sont chargés au démarrage du serveur.

Le fichier `exemples.csv` contient 10 questions de démonstration : remplace-le ou supprime-le
quand tu as tes propres questions.

## Format CSV (le plus simple)

Une ligne d'en-tête, puis une question par ligne. Séparateur `;` (Excel en français) ou `,`.

| Colonne    | Obligatoire | Contenu                                                                          |
| ---------- | ----------- | -------------------------------------------------------------------------------- |
| `theme`    | oui         | Nom du thème, tel qu'affiché (ex. `Géographie`). Les thèmes se créent seuls.     |
| `question` | oui         | L'intitulé (500 caractères max).                                                 |
| `reponses` | oui         | Réponses acceptées, séparées par `\|` (ex. `Victor Hugo\|Hugo`).                 |
| `image`    | non         | Image de la question : `quiz/nom-aleatoire.webp` (voir [médias](media.md)).      |
| `credit`   | non         | Auteur / source / licence de l'image (obligatoire si licence CC BY ou CC BY-SA). |
| `id`       | non         | Identifiant stable (lettres, chiffres, `-`, `_`). Généré sinon.                  |

Exemple :

```csv
theme;question;reponses;image;credit
Géographie;Quelle est la capitale de l'Australie ?;Canberra;;
Littérature;Qui a écrit « Les Misérables » ?;Victor Hugo|Hugo;;
Monuments;Quel est ce monument ?;Tour Eiffel;quiz/k3J9xQ2mP8vL.webp;Photo : J. Dupont, CC BY 4.0
```

Depuis un tableur : **Fichier → Télécharger / Enregistrer sous → CSV**, en UTF-8.

## Format JSON

```json
{
  "theme": "Sciences",
  "questions": [
    { "question": "Symbole chimique de l'or ?", "answers": ["Au"] },
    { "question": "Planète rouge ?", "answers": "Mars", "theme": "Astronomie" }
  ]
}
```

`theme` peut être donné pour tout le fichier et/ou par question ; `answers` est une liste ou
une chaîne séparée par `|`. Champs facultatifs : `id`, `image`, `credit`.

## Comment les réponses sont comparées

Le joueur tape librement ; la réponse est acceptée si elle correspond à l'une des réponses
listées, en ignorant :

- les majuscules, les accents, la ponctuation et les espaces (`saint exupery` = `Saint-Exupéry`) ;
- l'article de tête : le, la, les, l', un, une, des, du, de, d', the, a, an (`miserables` = `Les Misérables`) ;
- les fautes de frappe : aucune jusqu'à 3 lettres, 1 jusqu'à 5, 2 jusqu'à 10, 3 au-delà ;
- **sauf pour les nombres**, qui doivent être exacts (`1789` ≠ `1798`).

Conseils :

- Ajoute les variantes courantes : nom complet et nom court (`Victor Hugo|Hugo`), nombre en
  chiffres et en lettres (`11|onze`), sigles (`CO2|Dioxyde de carbone`).
- Évite les réponses très courtes et ambiguës (2–3 lettres) : aucune faute n'y est tolérée.
- La **première** réponse listée est celle affichée à la révélation.
- Les images doivent être libres de droits ou t'appartenir : renseigne `credit`.

## Ajouter des questions

1. Modifier ou ajouter un fichier dans `apps/server/content/quiz/`.
2. Tester en local : `pnpm dev` — le serveur affiche au démarrage le nombre de questions
   chargées et **chaque ligne ignorée avec la raison** (ex. `geo.csv:12 ignorée — au moins une
réponse attendue`).
3. `git commit` + `git push` : la CI vérifie que tous les fichiers sont valides, puis publie
   l'image ; déployer avec `deploy.sh`.
