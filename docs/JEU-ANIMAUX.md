# Quiz des animaux

Page `/jeu`, ouverte sans compte, dans les six langues. Deux façons de jouer :

- **partie libre** : dix questions, ou autant que le chronomètre le permet, sans compte. Les questions et
  les photos se téléchargent avec le site ; réponses et scores ne quittent pas l'appareil ;
- **partie classée** : vingt questions choisies et corrigées par le serveur, réservée aux comptes.

## Règles

### Partie libre

- Deux jeux : des **questions** (six thèmes ou tous mélangés) ou des **photos à reconnaître**
  (tous les animaux mélangés). Trois niveaux. Sans limite de temps, ou 30, 60 ou 90 secondes au
  départ, plus cinq secondes par bonne réponse.
- Une partie chronométrée attend « Prêt ? » ; le temps s'arrête pendant la lecture de
  l'explication ou dès que la page passe à l'arrière-plan. Le décompte suit une échéance, pas le
  nombre de rafraîchissements de l'écran.
- Les questions déjà vues passent en dernier : la banque d'un niveau se parcourt avant de se répéter.
- Chaque réponse est suivie de son explication, du nom de l'animal et de pages à lire : la fiche
  Captivia quand elle existe, Wikipédia dans la langue, Animal Diversity Web quand l'animal y a un compte rendu.
- La fin de partie liste les animaux à relire et propose de rejouer les questions manquées.
- La partie en cours est gardée sur l'appareil (`localStorage`) et l'adresse porte `?partie=libre` :
  un rechargement reprend à la même question, ou retrouve le résultat d'une partie finie. Le
  chronomètre redémarre en pause.

### Partie classée

- Vingt questions, les six thèmes à tour de rôle, un classement par niveau.
- Les questions viennent d'une **banque réservée** (`backend/src/quiz/data/ranked.json`), jamais
  livrée au navigateur. Le serveur envoie une question à la fois, mélange les réponses par partie, et
  ne donne la bonne réponse, l'explication et le nom de l'animal qu'après avoir enregistré celle du
  joueur. Le score n'est jamais lu dans une requête.
- Deux secondes au moins entre deux réponses (`MIN_ANSWER_MS`), dix parties par vingt-quatre heures
  (`RUNS_PER_DAY`), deux heures pour finir (`RUN_LIFETIME_MS`). Commencer une partie abandonne la
  précédente.
- Une réponse partie sans confirmation (réseau coupé) reste affichée et ne peut être que renvoyée.
- Une réponse enregistrée ne change plus ; renvoyer la même est sans effet, deux envois simultanés ne
  comptent qu'une fois (verrou de ligne).
- La partie se joue sur plusieurs écrans : si elle a avancé ailleurs, le site relit son état et montre
  la question en cours ; si elle est terminée ou remplacée, il le dit.
- Le classement garde le meilleur score de chaque joueur sur douze mois. Les cinquante premiers sont
  publics ; un joueur connecté voit aussi son rang.

### Noms des joueurs

`playerCode` = HMAC-SHA-256 de l'identifiant du compte. L'API ne publie que ce code ; le site en tire
un nom d'animal dans la langue du lecteur et quatre caractères (`playerName`,
`src/lib/quiz/ranked.ts`). Le secret est `QUIZ_ALIAS_SECRET`, à défaut `JWT_SECRET` : **changer le
secret utilisé renomme tous les joueurs**.

## API

| Route | Accès | Rôle |
| --- | --- | --- |
| `POST /quiz/runs` | compte | commence une partie (`difficulty`, `locale`) |
| `GET /quiz/runs/current` | compte | `run` : partie encore ouverte, réponses données comprises ; à défaut `finished` : partie terminée depuis moins de deux heures |
| `POST /quiz/runs/:id/answers` | compte | enregistre une réponse, renvoie la correction et la suite |
| `GET /quiz/leaderboard?difficulty=` | public | cinquante premiers, nombre de joueurs |
| `GET /quiz/leaderboard/me?difficulty=` | compte | code public et rang du joueur |

`locale` est facultative (français par défaut) ; une langue inconnue est refusée. Une partie inconnue
ou d'un autre joueur reçoit `404`.

Un compte invité reçoit `403` (`quiz_ranking`). Codes à traduire : `QUIZ_DAILY_LIMIT`,
`QUIZ_TOO_FAST`, `QUIZ_RUN_EXPIRED`.

## Conservation

Tâche de maintenance quotidienne (`backend/src/maintenance/`) :

- partie non terminée : supprimée sept jours après son expiration ;
- partie terminée : supprimée après trente jours, sauf la meilleure de chaque joueur à chaque niveau,
  gardée tant qu'elle compte dans le classement (douze mois).

Les parties sont supprimées avec le compte et figurent dans l'export des données (version 5).

## Contenu

432 questions (six thèmes × trois niveaux : seize libres et huit classées) et 200 photos à reconnaître.

| Fichier (`frontend/src/lib/quiz/`) | Contenu |
| --- | --- |
| `data/<thème>.json` | identifiant, niveau, animal illustré |
| `data/<langue>/<thème>.json` | question, quatre réponses, explication ; **la première réponse est la bonne** |
| `data/photo.json`, `data/<langue>/photo.json` | animal, trois autres propositions ; indice de lecture |
| `data/<langue>/taxa.json` | nom courant de chaque animal |
| `data/sources.json` | fiche Captivia, compte rendu Animal Diversity Web |
| `image-assets.json` | photo de chaque animal : auteur, licence, page source, empreintes |
| `images/<thème>.json` | extrait du précédent chargé par le jeu, généré |

Règles vérifiées par `src/lib/quiz/__tests__/content.test.ts` et `backend/src/quiz/quiz.bank.spec.ts` :

- les six langues portent les mêmes questions ;
- quatre réponses distinctes ;
- la bonne réponse n'est la plus longue ni plus souvent ni moins souvent que le hasard ne le veut ;
- une question classée n'existe pas dans la banque libre.

Règles à relire à la main :

- une seule réponse juste, sans « toutes ces réponses », et des réponses fausses plausibles ;
- au jeu photo, les autres propositions ressemblent à l'animal : une au moins en facile, deux en moyen
  et en difficile, sans deux espèces que la photo ne départage pas ;
- portugais du Portugal ; ni point d'exclamation, ni superlatif de réclame.

Ces tests ne disent rien de l'exactitude. Avant d'ajouter une question : vérifier le fait dans deux
sources, écarter ce qui se discute (« le plus intelligent », un record contesté), écrire l'explication
dans les six langues, puis lancer `node scripts/build-quiz-catalogs.mjs`.

## Photos

Elles viennent de Wikimedia Commons et d'iNaturalist, sous CC0, CC BY, CC BY-SA ou dans le domaine public. Elles sont
servies par le site en WebP, 800 px au plus sur le grand côté, 120 Ko au plus. L'auteur et la licence
s'affichent sous chaque photo ; la liste complète est sur `/sources-et-licences/photos-du-quiz`.

```bash
cd frontend
node scripts/add-quiz-photo.mjs "Lynx lynx" "File:<fichier Commons>.jpg"
node scripts/add-quiz-photo.mjs "Lynx lynx" https://www.inaturalist.org/observations/<numéro> --photo 2
node scripts/build-quiz-catalogs.mjs --prune   # catalogues refaits, photos inutilisées retirées
```

`add-quiz-photo.mjs` lit la licence à la source et refuse les autres. `build-quiz-catalogs.mjs` refuse une photo sans auteur ni licence, absente du disque ou dont
l'empreinte a changé. Il ne sait pas reconnaître un animal : regardez la photo.

Le manifeste complet n'est jamais importé par un composant client.

## Vérifier

```bash
cd frontend && npx jest src/lib/quiz src/components/quiz
cd backend && npx jest src/quiz test/quiz.e2e-spec.ts test/maintenance.e2e-spec.ts
```
