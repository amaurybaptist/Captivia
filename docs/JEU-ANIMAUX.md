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

## Jeu « Qu'est-ce qui cloche ? » (habitats)

Page `/jeu/habitat`, ouverte sans compte, sur le site comme dans l'app. Un habitat de l'atelier 3D contient de une à quatre erreurs ; la personne les désigne dans la scène ou dans la liste, valide, lit pourquoi avec la source, puis « Réparer l'habitat » corrige la scène, une erreur après l'autre (d'un coup si la réduction des animations est active). Pas de chronomètre, pas de point de soin, pas de série, aucune requête réseau.

- **Habitat du jour** : un habitat, le même pour tout le monde à la même date (jour civil de l'appareil). Chaque espèce revient une fois par cycle de 27 jours.
- **Partie libre** : cinq habitats de une à quatre erreurs (1, 2, 2, 3, 4). Leur nombre est annoncé pour les trois premiers. La difficulté monte par la nature des erreurs (`FAULT_KIND`) : d'abord ce qui se voit, puis ce qui se lit sur un appareil, puis ce qu'il faut savoir de l'espèce. Un sujet déjà en faute dans la partie est repris en dernier, et une nouvelle partie évite les espèces de la précédente. Milieu au choix : tous, dans l'eau, au sec.

- **Observer** : un sujet qui se juge à l'œil n'est pas décrit dans la liste (« À observer dans l'image ») ; « Décrire ce qui se voit » donne le texte, que le lecteur d'écran reçoit toujours. Couvercle, sol, et abris quand il en faut plusieurs restent décrits : l'image ne suffit pas à en juger.
- **Relevés** : températures, humidité, pH et densité s'écrivent dans le repère numéroté de leur sujet.
- **Un indice** : deux lignes à comparer à ce que demande l'espèce, dont une seule ne va pas. Le bilan compte les indices.

### Ce qui a le droit d'être une erreur

`docs/HABITAT-JEU.json` liste, espèce par espèce, les seules erreurs permises. Chaque ligne porte un code d'erreur, l'explication à afficher et un passage exact d'une citation de `docs/HABITAT-SOURCES.json` ; sans `quote`, la citation est celle de l'avertissement nommé. `node scripts/build-habitat-data.mjs` retrouve la page de chaque citation, écrit `src/content/habitat/game.json`, et s'arrête si une citation est introuvable. Le fichier a trois parties :

- `species` : les erreurs. La source doit imposer, interdire, décrire un dommage ou publier une plage ou un minimum.
- `advice` : une préférence ou une suggestion (« prefer », « appreciate », « provide branches »). Jamais une erreur ; elle s'affiche après la réponse, sous « Bon à savoir ».
- `right` : valeurs choisies là où plusieurs plages publiées se rejoignent, et `unjudged` pour un sujet sur lequel les sources se contredisent (humidité du serpent des blés), que le jeu n'affiche pas. `contested` : les sources s'accordent sur l'erreur, pas sur la bonne valeur (point chaud du gecko léopard et du serpent des blés, humidité du gecko à crête) ; le sujet peut être une erreur, jamais une ligne donnée pour correcte. « La taille » ne l'est pas non plus quand il y a trop d'animaux.

Une erreur vraie « en général » mais absente des sources de l'espèce ne s'ajoute pas : hognose sans UVB (seulement conseillés), gecko diurne à deux (admis selon le sexe), rainette seule ne sont donc jamais comptés comme des erreurs.

Le reste de l'habitat vient des données de l'atelier (`rightState`) et doit être conforme. Les relevés fautifs sortent franchement de la plage : 4 °C, 15 points d'humidité ou 0,8 de pH au moins ; une cuve trop petite l'est d'au moins 20 %. Ce que la scène ne dessine pas (couche de drainage, garde d'aspiration, points d'accroche) n'est jamais jugé.

Une partie enregistrée porte l'empreinte de `game.json` : si les erreurs publiées changent, elle recommence au lieu d'être rejugée autrement.

### Carte du code

| Fichier | Rôle |
|---|---|
| `src/lib/habitat/game/state.ts` | habitat correct, effet de chaque erreur, scène, place des repères |
| `src/lib/habitat/game/scenario.ts` | tirage déterministe : une graine donne toujours la même partie |
| `src/lib/habitat/game/round.ts`, `storage.ts` | déroulé, reprise ; `captivia:habitat-game:{daily,free}:v1:<compte>` sur l'appareil |
| `src/components/habitat/game/` | écrans ; l’entrée du jeu est la liste « Trois autres jeux » de l’accueil (`quiz/OtherGames`) |

La scène et le plan sont ceux de l'atelier. Trois options de `StudioScene` ne servent qu'au jeu : des repères libres avec un état (`markers[].position`, `markers[].state`), le couvercle (`lid`) et un courant fort (`strongFlow`). Sans elles, l'atelier est inchangé. Sans WebGL, le plan coté remplace la scène, avec les mêmes repères à toucher ; la liste donne toutes les mesures dans les deux cas.

### Ajouter ou corriger une erreur

1. Vérifier la citation dans `docs/HABITAT-SOURCES.json` (l'ajouter d'abord, avec sa page, si elle manque).
2. Ajouter la ligne dans `docs/HABITAT-JEU.json`. `text` renvoie à `habitatStudio.warnings.<espèce>`, à `habitatStudio.items.<code>.why` ou à `habitatGame.reasons` (`habitatGame.advice` pour un conseil), dans les six langues.
3. `node scripts/build-habitat-data.mjs`, puis `npx jest src/lib/habitat src/components/habitat`.

Les tests relisent les données brutes sans passer par le code du jeu : ils échouent si une erreur n'en est pas une, si un habitat contient un défaut qui n'est pas annoncé, si un relevé fautif entre dans une plage écrite dans une citation, ou si un texte manque dans une langue.

## « Comprendre son animal » et « Qui suis-je ? »

Contenu et fonctions pures ; les écrans sont décrits plus bas (« Écrans »). Aucun appel réseau : tout est calculé sur l’appareil.

### Le thème « Comprendre son animal »

182 questions sur les animaux que l’on garde chez soi : besoins, comportement, alimentation, dangers de la maison, signes d’alerte, idées reçues. Faciles : 61, moyennes : 63, difficiles : 58. Aucune ne pose de diagnostic, ne donne de dose ni ne conseille un traitement ; toute urgence renvoie au vétérinaire ou au centre antipoison.

| Fichier (`frontend/src/lib/quiz/`) | Rôle |
|---|---|
| `data/companions.json` | Banque française, au format des autres banques, avec `species`, `group`, `scope`, `topic`, `page` et `photo` en plus. |
| `data/translations/<langue>/companions.json` | Cinq traductions, avec l’empreinte du français dont elles partent. |
| `companions/bank.ts` | `loadCompanionQuestions(locale)` : questions prêtes pour le moteur, photo créditée comprise. |
| `companions/daily.ts` | `dailyQuestion` (un animal), `dailyQuestionForAnimals` (tous mes animaux), `questionsForAnimal`. |
| `companions/links.ts` | `companionPath` : fiche, atelier d’habitat ou page des dangers à ouvrir après la réponse. |

`species` liste les espèces pour lesquelles la question est vraie. `scope` n’est rempli que si elle l’est pour tout un groupe (`parrot`, `rodent`, `freshwater-fish`…) : c’est le seul repli de la question du jour. Un animal sans question à lui et sans question de groupe reçoit `null`, jamais une question hors sujet.

La question du jour dépend de la date locale (`AAAA-MM-JJ`), de l’identifiant de l’animal et de son espèce. Elle ne revient pas avant que toutes les questions de l’animal soient passées. Ajouter des questions change l’ordre à la mise à jour de l’app : une question récente peut alors revenir plus tôt.

Les photos viennent de `src/content/photos.ts`. `photo` vaut `null` quand aucune ne montre bien l’animal.

### Les sources

`docs/QUIZ-SOURCES.json` donne, pour chaque question, les pages consultées, la citation exacte et ce qu’elle prouve (`for` : réponse, explication ou anecdote), puis la raison pour laquelle chaque autre choix est faux. `docs/QUI-SUIS-JE-SOURCES.json` fait de même pour chaque indice. `converted` détaille une conversion d’unités.

```sh
python3 frontend/scripts/check-companions.py            # hors ligne : traductions et empreintes
python3 frontend/scripts/check-companions.py --online   # rouvre chaque page, cherche chaque citation mot pour mot
python3 frontend/scripts/check-companions.py --stamp    # après reprise des traductions
```

Le contrôle en ligne n’inscrit sa date et son empreinte que si toutes les citations sont retrouvées. Les tests refusent ensuite une citation modifiée sans nouveau contrôle, une question sans source et une traduction plus ancienne que le français. Une citation retrouvée ne suffit pas : à chaque ajout, relire aussi si elle prouve la réponse et si les autres choix sont vraiment faux.

### Le jeu « Qui suis-je ? »

110 espèces, sept indices au plus, dans cet ordre : milieu, taille, longévité, comportement, signe particulier, début du nom latin, photo. L’indice de longévité est absent quand la fiche espèce donne un autre chiffre (néon bleu, caméléon casqué) : l’énigme compte alors six indices. Les fichiers sont dans `frontend/src/lib/quiz/who-am-i/`.

| Fonction | Rôle |
|---|---|
| `loadRiddles(locale)`, `loadWhoAmICopy(locale)` | Énigmes et mots du jeu dans la langue. |
| `dailyRiddle(riddles, date)` | Énigme du jour, la même pour tous, et son numéro. |
| `freeRiddles(riddles, n, { exclude })` | Partie libre. |
| `cluesOf(riddle, round.revealed)` | Indices visibles. |
| `startRound`, `guess`, `revealNext`, `giveUp`, `resultOf` | Déroulé et résultat : 7 points dès le premier indice, 1 devant la photo. |
| `shareText(result, copy, { number, url })` | Partage sans nom, indice ni réponse essayée. |

La comparaison des réponses ignore accents, majuscules, articles, pluriels et petites fautes, et accepte les synonymes et le nom latin. Un nom juste mais trop large (« hamster » pour le hamster russe, « poisson » pour le guppy) ou une espèce voisine absente du jeu (« cygne blanc ») donne `close` : ni erreur ni indice perdu. Une faute de frappe qui ressemble autant à une autre espèce du jeu est refusée.

Quelques espèces ont une voisine presque identique, que le nom courant ne distingue pas : *Brachypelma hamorii* pour la mygale à genoux rouges, *Amphiprion percula* pour le poisson-clown. Ne pas ajouter la voisine au jeu.

Pour ajouter des espèces : les placer À LA FIN de `riddles.json`, puis ajouter à `DAILY_EDITIONS` une édition qui commence quand la mise à jour est largement installée. Sans cela, deux versions de l’app n’auraient pas la même énigme du jour.

### Écrans

| Jeu | Page | Code | Clés sur l’appareil |
|---|---|---|---|
| Thème « Comprendre son animal » | `/jeu`, partie libre | `lib/quiz/companions/round.ts`, `components/quiz/` | `captivia:quiz:*` |
| Question du jour | « Aujourd’hui » (`/mes-animaux`) | `components/quiz/DailyPetQuestion.tsx` | `captivia:daily-question:v1:<compte>` |
| « Dangereux ou pas ? » | `/jeu/dangers` | `lib/dangers/game.ts`, `components/dangers/game/` | `captivia:danger-game:{round,seen}:v1:<compte>` |
| « Qui suis-je ? » | `/jeu/qui-suis-je` | `lib/quiz/who-am-i/`, `components/quiz/whoami/` | `captivia:who-am-i:{daily,free}:v1:<compte>` |

Les quatre jeux se rejoignent sur `/jeu` (`components/quiz/OtherGames.tsx`). Toutes les clés commencent par `captivia:` et sont effacées à la déconnexion ; aucun résultat n’est envoyé.

Le thème « Comprendre son animal » reste en partie libre : le serveur ne le connaît pas, l’interface ne le propose pas en partie classée. Pour l’y faire entrer, ajouter la catégorie au DTO et relancer `node scripts/generate-quiz-bank.cjs`.

« Dangereux ou pas ? » ne tire que des couples élément / groupe dont le niveau est établi dans les données de la page Dangers (`settledDangers`), sans le niveau « sans danger connu ». Dans `lib/dangers/game.ts` :

- « À éviter ou limiter » ne concerne que les aliments et les plantes. Un médicament ou un produit de la maison n’y entre pas : « limiter » le paracétamol d’un furet ou la vitamine D d’un reptile serait un mauvais conseil ;
- `SET_ASIDE` écarte, avec la raison, les cas que les sources se disputent, ceux dont la preuve ne vise pas exactement la fiche et ceux dont le nom donne la réponse ;
- la limite entre « dangereux » et « à éviter ou limiter » est notre lecture : répondre « dangereux » à une carte « à éviter ou limiter » compte comme juste ;
- un groupe n’est jouable qu’avec au moins dix cartes réparties sur deux niveaux : chien, chat, lapin, cheval, oiseau. Les autres voient l’explication et le lien vers la page Dangers.

À chaque révision des données, relire `SET_ASIDE` : `src/lib/dangers/__tests__/game.test.ts` relit les citations brutes et échoue si une carte contredit l’une d’elles, si une carte « à limiter » a des signes graves ou si son nom donne la réponse.
