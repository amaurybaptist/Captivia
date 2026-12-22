# Lot « dangers » : dossier de passage (temporaire, retiré à la fusion)

## Cahier des charges
« EST-CE DANGEREUX POUR LUI ? » ET GUIDES (frontend surtout ; contenu statique, lisible hors ligne et sans compte).
Données sourcées et relues, chaque affirmation avec citation et adresse : /tmp/claude-0/s/846822313995/scratchpad/lots/toxic-foods.json (102 aliments, médicaments, produits de la maison), /tmp/claude-0/s/846822313995/scratchpad/lots/toxic-plants.json (152 plantes), /tmp/claude-0/s/846822313995/scratchpad/lots/emergency.json (numéros par pays). La relecture des plantes finit en ce moment : le fichier peut être remplacé, donc tout passe par un script rejouable, sur le modèle de docs/HABITAT-SOURCES.json et frontend/scripts/build-habitat-data.mjs (`docs/DANGERS-SOURCES.json` → contenu publié compact, option --check testée par Jest).
1) Page /dangers, dans la rubrique Espèces (LearnNav : ajoutez l'entrée ; le lot « coquille » a prévu la place) et depuis la fiche d'une espèce et d'un animal (composant autonome <DangersLink group=… />).
   - En haut, toujours visible sans défiler : « En cas d'ingestion, appelez » avec le numéro du pays (pays choisi d'après la langue et la région, modifiable et mémorisé), horaires et coût tels que sourcés, bouton d'appel ; à défaut de centre animalier ou en dehors des horaires, la consigne vétérinaire du fichier. Ne jamais conseiller de faire vomir ni donner de traitement maison.
   - Choix de l'animal (mes animaux présélectionnent leur groupe), recherche tolérante (accents, synonymes, pluriels, six langues), filtres Aliments / Plantes / Médicaments / Maison / Autres.
   - Chaque résultat : niveau pour CE groupe (danger, prudence, petite quantité admise, sans danger selon la source), signes possibles, délai s'il est sourcé, source en lien. Quand rien n'est sourcé pour ce groupe : le dire et appeler à la prudence ; l'absence d'information n'est jamais présentée comme une absence de danger. Statut jamais porté par la couleur seule.
   - Adresse partageable par élément (?q= ou ancre stable), page lisible par les moteurs, imprimable (liste courte pour le frigo, par groupe).
   - Signes, niveaux, délais et notes traduits dans les six langues avec un vrai soin : c'est un sujet de sécurité. Les noms de plantes ambigus d'une langue à l'autre portent le nom latin.
2) Guides d'aménagement (/guides, constats ESPECES-16, ESPECES-18, PARCOURS-16, PARCOURS-23) : une seule source de vérité. Espèce connue de l'atelier d'habitat → mêmes tailles et mêmes réglages que /habitat et lien vers l'atelier ; sinon le guide de groupe. Catégorie déduite correctement (reptiles, crustacés), choix de l'eau explicite pour les poissons, animal unique présélectionné, résultat amené à l'écran, tailles traduites, liste à cocher conservée, zones de vie plutôt qu'un plan coté pour chiens et chats, aucun bouton vers une boutique vide, titre d'onglet propre (layout serveur), numérotation et espacements soignés. Les composants partagés de species/[id] sont au lot « especes » : si vous devez y corriger quelque chose, au minimum.

## Bilan du premier passage (à ne pas croire sur parole)
Les deux parties du lot « dangers » sont livrées sur la branche lot/dangers, en cinq commits, sans rien laisser non commité. La page /dangers répond par animal, avec sources et numéro d'urgence du pays. Les guides reprennent les mêmes tailles, réglages et liste que l'atelier d'habitat pour les 27 espèces qu'il connaît, et le guide de groupe pour les autres. Aucun fichier backend n'est touché. Notes de relecture : /tmp/claude-0/s/846822313995/scratchpad/lots/dangers.notes.md

### Fait
- Page /dangers « Est-ce dangereux pour lui ? » : 252 fiches, 306 liens sources, numéros d'urgence pour 14 pays. Le bloc d'appel est dans le premier écran, le pays choisi est retenu, avec la consigne « Ne le faites pas vomir, ne lui donnez rien ».
- Recherche tolérante dans les six langues, animaux du compte présélectionnés, niveau par groupe écrit en toutes lettres avec une forme (jamais la couleur seule), signes, délai et sources. Sans donnée, l'écran le dit et ne laisse jamais croire à une absence de danger. À nom égal (« lirio » : lis ou iris), la plante la plus grave sort en premier.
- Adresse partageable, page lisible par les moteurs de recherche, liste imprimable pour le frigo.
- Entrée dans LearnNav et bouton autonome DangersLink sur la fiche espèce, la fiche animal et les guides.
- Script de données rejouable, avec contrôle --check lancé par Jest. Les données reprennent la dernière version relue (aliments et urgences 14:28, plantes 14:40).
- ESPECES-16 : bonne catégorie de guide pour lézards, serpents, tortues, crocodiles, crevettes et crustacés. Le choix de l'eau n'est demandé que si l'espèce ne permet pas de trancher.
- ESPECES-18 : tailles traduites, titre d'onglet propre à la page guides, coches conservées, conseil d'essayer le nom scientifique dans l'aide de recherche.
- PARCOURS-16 : pour les 27 espèces de l'atelier, le guide lit les mêmes tailles, réglages et liste que /habitat, et les coches sont communes aux deux écrans. L'égalité des deux écrans est testée sur 5 espèces ; les 27 sont testées pour la reconnaissance, la catégorie et les tailles.
- PARCOURS-23 : l'animal unique du compte est présélectionné, le guide choisi vient à l'écran avec le focus, zones de vie pour chien et chat, étapes numérotées, espacement revu, bouton vers le magasin vide retiré.
- Défaut trouvé par le test navigateur et corrigé : sur un téléphone lent, l'animal ou le pays choisi avant la fin du chargement était remis à zéro sans rien dire.

### Non fait
- Filtre « Autres » de /dangers : Aucune fiche de ce type dans les données relues ; un filtre vide n'est pas affiché.
- Amphibiens sur /dangers : Aucune source retenue pour ce groupe ; l'écran indique l'absence de donnée.
- Phrases de fiche affichées comme matériel sur la fiche espèce : Corrigé dans les guides seulement. L'origine est backend/src/equipment/equipment-defaults.ts, à traiter par le lot « especes ».
- Lecture hors ligne de /dangers : Le fichier public/sw.js appartient au lot « coquille » : il faut y ajouter « dangers » à KEPT_PAGES à la fusion.

### Risques
- Les niveaux « dangereux » et « prudence » sont une lecture éditoriale des sources, annoncée comme telle à l'écran. Une relecture vétérinaire est souhaitable avant de mettre la page en avant.
- Les noms communs n'ont pas été relus par des locuteurs natifs, surtout en portugais du Portugal.
- Les jours fériés belges ne sont pas pris en compte dans les horaires du centre d'appel.
- La bande qui garde le numéro à l'écran dépend du overflow-x: clip du lot « coquille ». Je l'ai vue fonctionner en injectant cette règle, pas avec sa vraie feuille de style.
- Fusion avec « coquille » : retirer ready: false de l'entrée /dangers dans LearnNav et adapter son test ; garder la version de ce lot pour guides/page.tsx, son test et les textes seo.guides*.
- HabitatStudio.tsx et species/[id]/_components/sections.tsx ont été modifiés au minimum : à surveiller si d'autres lots y touchent.
- D'autres listes déroulantes rendues par le serveur ailleurs dans l'app pourraient perdre un choix fait avant la fin du chargement ; je ne l'ai pas vérifié.
- nest build échouait sur cette branche (TS2783 dans care-agenda.service.ts, client Prisma régénéré par un autre lot). L'app a été lancée avec le build backend déjà présent ; les lots « avis » et « coquille » portent le correctif.

### Contrôles annoncés
Jest sur les zones touchées : 361 tests réussis sur 361, parité des six langues comprise (suite complète non lancée). Playwright smoke dangers, guides et a11y : 112 sur 112, ordinateur et téléphone, sur le build final ; les autres fichiers smoke n'ont pas été lancés. tsc et eslint sans erreur, garde-fou de style vide, npm run build et build:mobile réussis. Écrans regardés en 390 et 1280 px, clair et sombre, sans compte, avec un animal et avec trois. Serveurs arrêtés, fichiers temporaires retirés du dépôt.

## Notes
# Lot « dangers » — notes de relecture

Commits : `0d1fccd` (données), `c807abe` (page), `0dd0b71` et `77d5735` (guides), `596ef38` (saisie avant chargement). Branche `lot/dangers`.

## Ce qui change pour l'utilisateur

### `/dangers` : « Est-ce dangereux pour lui ? »
- Page publique, dans la rubrique Espèces. Le numéro d'urgence du pays est en haut, dans le premier écran, avec « Ne le faites pas vomir, ne lui donnez rien ». Le pays est deviné puis retenu ; un centre fermé cède la place à la consigne « appelez un vétérinaire de garde ». Une fine bande garde le numéro à l'écran au défilement.
- Recherche tolérante (accents, fautes, pluriels, noms des six langues), choix de l'animal, filtres Aliments / Plantes / Médicaments / Maison. L'animal du compte est choisi d'office.
- Pour chaque réponse : niveau par animal (mot + forme, jamais la couleur seule), signes, délai, conduite, sources datées. Sans donnée, l'écran dit « pas de donnée », jamais « sans danger ».
- Adresse partageable (`?q=lys&groupe=cat`), lisible par les moteurs, et liste à imprimer pour le frigo.
- Bouton « Aliments et plantes à éviter » sur la fiche espèce, la fiche animal et les guides.

### `/guides`
- 27 espèces de l'atelier : tailles publiées, réglages et liste viennent des mêmes fichiers et des mêmes calculs que `/habitat`, avec un bouton vers l'atelier. Les coches sont communes aux deux écrans.
- Le seul animal du compte ouvre son guide. Une fois un guide choisi, le choix se replie et le guide passe en tête avec le focus.
- Bonne catégorie pour les lézards, serpents, tortues, crocodiles, crevettes, crustacés. Eau demandée seulement quand l'espèce ne la dit pas.
- Chien et chat : cinq zones de vie à la place du plan coté. Étapes numérotées, coches gardées, tailles traduites, titre d'onglet propre, plus de bouton vers le magasin vide.

## Défaut trouvé et corrigé en route
Sur un téléphone lent, un animal ou un pays choisi avant la fin du chargement était remis à zéro sans rien dire : la réponse portait alors sur « Tous les animaux ». Les choix et le mot saisis sont maintenant repris (`components/dangers/early.ts`). D'autres listes rendues côté serveur ont pu garder ce défaut ailleurs dans l'app : non vérifié.

## Constats traités
ESPECES-16, ESPECES-18, PARCOURS-16, PARCOURS-23.

## Décisions
- Niveaux présentés comme « notre lecture » des sources : la frontière dangereux / prudence est éditoriale. Signes annoncés comme « décrits parfois chez une autre espèce », car les données les donnent par produit.
- Règle générale de la RWAF affichée pour les plantes et le lapin. Service néerlandais réservé aux vétérinaires : jamais montré. CNITV : « appelez d'abord votre vétérinaire ». Suisse : le bouton compose le 145.
- Guide d'une espèce de l'atelier : l'habitat de l'API n'est pas montré, il pouvait contredire l'atelier. Une taille publiée sans hauteur reste sans hauteur.
- Lignes de matériel `habitat-…` renvoyées par l'API (phrases de la fiche, « peu activité jour ») écartées du guide. Elles restent visibles sur la fiche espèce : à corriger dans `backend/src/equipment/equipment-defaults.ts` (lot « especes »).

## Fichiers d'autres lots touchés, au minimum
- `LearnNav.tsx` (entrée), `[locale]/layout.tsx` (une ligne : `dangersData` retiré des textes envoyés au navigateur), `deep-links.ts`, `sitemap.ts`.
- `species/[id]/page.tsx`, `mes-animaux/[id]/page.tsx` : bouton `DangersLink`. `species/[id]/_components/sections.tsx` : taille traduite.
- `HabitatStudio.tsx` : réglages sortis dans `conditions.ts`, coches partagées par `lib/guide-checks.ts`.

## À la fusion
- « coquille » : retirer `ready: false` de l'entrée `/dangers` (`LearnNav.tsx`) et adapter `LearnNav.test.tsx` ; ajouter `dangers` à `KEPT_PAGES` dans `public/sw.js`, c'est la page la plus utile sans réseau.
- « coquille » : `guides/layout.tsx` est identique ; `guides/page.tsx`, son test et les textes `seo.guides*` : garder la version de ce lot. Clés retirées : `guides.shopForAnimal`, `guides.planShopHint`.
- La bande du numéro d'urgence dépend du `overflow-x: clip` de « coquille » dans `globals.css` : sans lui, elle ne reste pas à l'écran.
- `messages/*.json` : clés neuves dans `dangers`, `dangersData`, `learnNav.dangers`, `guides`, `species.values.size`, `seo`.

## Rejouer les données
- `cd frontend && node scripts/build-dangers-data.mjs --check` (testé par Jest) ; `--import <dossier>` reprend `toxic-foods.json`, `toxic-plants.json`, `emergency.json`. Version utilisée : foods et emergency 14:28, plants 14:40.

## Ce qui reste, et pourquoi
- Filtre « Autres » absent : aucune donnée de ce type. Aucun amphibien : pas de source retenue, l'écran le dit.
- Noms communs non relus par des locuteurs natifs, surtout pt-PT. En espagnol, `lirio` nomme le lis et l'iris : les deux fiches sortent, la plus grave d'abord (testé).
- Horaires : les jours fériés belges ne sont pas calculés. Portugal, Irlande, Autriche, Luxembourg : couverture vérifiée sur les pages officielles seulement.
- Tox-help (Allemagne) annonce un service pour les propriétaires en 2027 : à revoir.
- Plan coté : le fichier téléchargé est un JSON, peu utile à une personne. Non demandé, laissé tel quel.

## Documents à mettre à jour (hors de ce lot)
- `docs/PLAN-PRODUCTION.md` : page Dangers, constats guides clos.
- `docs/legal/` : trois réglages gardés sur l'appareil seulement (pays d'urgence, coches des guides, plan coté), sans envoi.
- `AGENTS.md` § 3 : `src/components/dangers`, `src/lib/dangers`, `scripts/build-dangers-data.mjs`.

## Vérifications
- Smoke Playwright `dangers`, `guides`, `a11y` : 112 sur 112, ordinateur et téléphone, avec le Chromium installé (`PW_CHROMIUM_PATH`). Les autres fichiers smoke n'ont pas été lancés.
- `npm run build` et `npm run build:mobile` réussis ; `tsc`, `eslint` et garde-fou de style sans rien à signaler.
- `nest build` échoue sur cette branche (TS2783, `care-agenda.service.ts`, client Prisma régénéré par un autre lot) : correctif déjà présent chez « avis » et « coquille ». Aucun fichier backend touché ici.
- Bande du numéro d'urgence : vue fonctionner en injectant `overflow-x: clip`, pas encore avec la vraie feuille de « coquille ».

## Variables d'environnement
Aucune.

## À regarder de près
- Relecture vétérinaire des niveaux avant mise en avant de la page.
- `lib/dangers/emergency.ts` (ouvert ou fermé selon le fuseau du centre) et `lib/dangers/search.ts` (seuils de tolérance).
- `guides/page.tsx` : calcul de la catégorie et focus au changement de guide.

