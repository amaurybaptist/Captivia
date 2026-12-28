# Atelier d'habitat 3D

`/habitat` montre, à l'échelle, l'habitat d'une espèce : aquarium, bassin, terrarium, cage, volière ou enclos,
avec son décor et son matériel numérotés, les réglages à viser, un verdict sur la taille et la liste de ce qu'il faut.
Tout se recalcule quand une dimension change. Les anciennes adresses `/guide` et `/guide?animal=…` y mènent.

## Ce qui est ouvert, ce qui est Premium

| Pour tout le monde, sans compte | Premium |
| --- | --- |
| Vue 3D et plan coté, 225 espèces, toutes les tailles | Déplacer, tourner, agrandir, ajouter, retirer un élément |
| Verdict de taille, quantités, réglages, avertissements sourcés | Annuler / rétablir, retour à la disposition d'origine |
| Liste à cocher, impression, image, lien à partager | Jusqu'à 50 projets gardés dans le compte |

Pourquoi : dimensionner correctement une cuve est une question de bien-être, elle ne se paie pas. Premium
apporte le confort de composer et de garder ses projets. Le droit Premium vient de l'API (`PremiumGuard`),
jamais du navigateur. Un abonnement terminé ne supprime aucun projet.

La commande de personnalisation est près des autres commandes de la scène. Un membre Premium
peut partir du modèle ou retirer les décors non verrouillés pour composer sa disposition, sélectionner
un élément en 3D ou dans la liste, le placer sur les trois axes, le tourner ou redimensionner,
puis sauvegarder explicitement. Les modèles et les équipements verrouillés restent présents dans
le modèle d'origine. Les décors ajoutés utilisent les types de géométrie déjà acceptés par la
validation du projet version 3 ; aucun nouvel abonnement ni schéma de stockage.
Les oiseaux et reptiles ont également des mouvements visuels légers, interrompus à la pause
ou en mouvement réduit. Ces animations ne constituent pas une simulation de comportement animal.


## D'où viennent les chiffres

L'atelier réunit deux jeux de données :

- 27 espèces détaillées ([`HABITAT-SOURCES.json`](HABITAT-SOURCES.json)) : réglages complets, avertissements, jeu ;
- 198 espèces au catalogue ([`HABITAT-CATALOGUE.json`](HABITAT-CATALOGUE.json)) : habitat, taille minimale,
  température, humidité, UVB et aménagements, chacun seulement si une page citée le donne. 179 ont une taille citée ;
  les 19 autres s'ouvrent sur un exemple, avec le verdict « pas de repère de taille ».

Dans [`HABITAT-SOURCES.json`](HABITAT-SOURCES.json), chaque valeur (taille, température,
humidité, UVB, pH, substrat, matériel, avertissement, règle de calcul) porte la citation exacte et l'adresse de
la page consultée. Une valeur sans citation vaut `null` et ne s'affiche pas.

```sh
cd frontend
node scripts/build-habitat-data.mjs           # régénère src/content/habitat/*.json
node scripts/build-habitat-data.mjs --check   # échoue si le contenu publié n'est plus à jour (lancé par Jest)
```

`readings.json` porte les seules plages comparées aux relevés d'un animal (page « Paramètres de vie »,
`src/lib/habitat/readings/`) : chaque borne y est écrite en toutes lettres par une page citée.
Quand deux pages citées donnent des plages différentes, l'écran retient leur réunion (`ALSO_PUBLISHED` dans le
script). Une limite de survie, plus large que l'idéal, donne « toléré » et non « dans la plage » (`TOLERATED`).
Quand la même page sépare l'idéal de ce qu'elle admet, l'idéal seul est la plage (`RECOMMENDED`) ; une plage écrite
pour tout un groupe (« les mygales ») est annoncée comme telle (`BROAD`). Une seule borne écrite ne donne jamais
« dans la plage » pour une humidité ou un point chaud.
Un maximum de nuit n'est retenu que si la page parle de la nuit ; entre la plage de jour et celle de nuit, le
soir et de 8 h à 10 h, aucune appréciation n'est donnée. Un °F n'est converti que si la citation ne donne pas de °C.

Pour ajouter une espèce ou corriger une valeur : modifier `HABITAT-SOURCES.json` avec sa citation, relancer le
script, ajouter les textes `habitatStudio.warnings.<espèce>` dans les six langues, puis lancer
`npx jest src/lib/habitat`. Les tests refusent un code sans traduction, un élément hors de la cuve ou une
taille de départ inférieure au minimum publié.

Pour le catalogue, `minimum.evidence.quote` porte la phrase exacte et son adresse ; le script refuse une taille sans
phrase. Quelques champs demandent de l'attention :

- `forCount` : nombre d'animaux que la source loge dans cette taille ; `0` quand elle ne le dit pas, et l'écran
  n'annonce alors aucun effectif ;
- `perAnimal` : surface par animal ; elle borne le nombre d'animaux annoncé ;
- `scope: "housing"` : la source parle de l'abri et de son aire de sortie, l'écran précise que la pâture s'y ajoute ;
- `drawnLengthCm` et `drawnCount` servent au dessin, jamais à un conseil ;
- `euInvasive` : règlement de l'Union européenne, affiché en tête de page.

Règles de prudence :

- le verdict ne dit « Taille conseillée atteinte » que si une source publie une taille conseillée ; sinon il dit
  seulement que le minimum est atteint ;
- une lampe chauffante n'est proposée qu'aux espèces qui ont un point chaud (`heatSource`), jamais à un hamster ;
  en eau tempérée ou fraîche, le chauffage est un appoint facultatif ;
- les cuves ne se mélangent pas : « Qui d'autre peut vivre dans cet habitat ? » propose une espèce à la place
  d'une autre, pas une cohabitation ;
- les quantités sont des ordres de grandeur : la notice du matériel et la charge du meuble priment.

## Carte du code

| Fichier | Rôle |
| --- | --- |
| `src/lib/habitat/studio/catalog.ts` | espèces du catalogue, dépliées au format de l'atelier ; `STUDIO_SPECIES` réunit tout |
| `src/lib/habitat/studio/sizing.ts` | volumes, masses, puissances, population, verdict (fonctions pures) |
| `src/lib/habitat/studio/layout.ts` | disposition du décor : même espèce + taille + variante = même scène |
| `src/lib/habitat/studio/checklist.ts` | liste de ce qu'il faut, déduite de la scène et des règles |
| `src/lib/habitat/studio/snapshot.ts` | format enregistré (v3), lecture des projets v1 et v2, lien partagé |
| `src/lib/habitat/studio/match.ts` | nom scientifique → espèce de l'atelier (petit, utilisé par les fiches) : `habitatSpeciesId` pour les 27 détaillées, `studioSpeciesId` pour toutes |
| `src/components/habitat/studio/` | scène Three.js, plan SVG, réglages, éditeur, projets, liste |
| `backend/src/habitats/` | projets du compte : appartenance, Premium, révision, validation stricte |

## Rendu

- Three.js, React Three Fiber et Drei, chargés à l'ouverture de la page seulement. Le décor et les animaux sont
  construits par le code (`geometry.ts`, `creatures.ts`) : aucun modèle à télécharger. Trois textures de sol
  ambientCG (CC0, provenance dans `public/textures/habitat/`).
- Cages, volières, enclos et bassins : `StudioStructures.tsx`, en mètres réels. Barreaux et grillage s'espacent sur les
  grandes tailles pour rester lisibles : leur écart à l'écran n'est pas un conseil d'achat.
- Les silhouettes (`creatures-catalog.ts`) donnent l'échelle et l'allure, ce ne sont pas des planches d'identification.
- Un enclos où l'animal ne serait qu'un point s'ouvre cadré sur lui ; éloigner montre l'ensemble.
- Les couleurs d'un animal restent entre 0 et 1 : un mélange poussé au-delà change de teinte (le brun du python
  royal devenait rouge). `creatures.test.ts` le contrôle pour chaque espèce.
- Repères, cotes et étiquettes sont du HTML posé sur la scène : lisibles, atteignables au clavier, traduits.
- Sans WebGL, après une perte de contexte ou une erreur de rendu, le plan coté montre la même disposition.
- L'eau et les animaux ne bougent que si le système l'autorise (`prefers-reduced-motion`), avec un bouton pause ;
  sinon la scène ne se redessine qu'à la demande.
- Le lien partagé ne contient que l'espèce, les dimensions et la variante : ni animal, ni note.

## Commandes de la scène

| Geste | Effet |
| --- | --- |
| Souris qui glisse, un doigt vers le côté | tourner autour de la cuve, y compris en partant d'un repère |
| Molette, pincement (écran ou pavé tactile) | se rapprocher de ce qu'on vise ; en s'éloignant, la cuve revient entière et centrée |
| Deux doigts qui montent ou descendent | incliner la vue |
| Un doigt vers le haut ou le bas | faire défiler la page |
| Boutons « Rapprocher » et « Éloigner » | même effet que la molette, pour le clavier ou un seul doigt (WCAG 2.5.1) |

- La page garde la molette quand le geste a commencé hors de la scène, ou quand la cuve est déjà entière.
- Sous 1 024 px, « Dimensions », en haut à droite de la scène, attache Longueur, Profondeur et Hauteur sous la
  cuve, avec l'avis sur la taille : tout tient à l'écran. Au bureau, ces réglages sont à côté de la scène.
- Le jeu « Qu'est-ce qui cloche ? » a les mêmes gestes : ils sont dans `StudioScene.tsx`.

## Choix de l’espèce

Les familles Terrarium, Aquarium, Cage, Volière et Autres installations filtrent le sélecteur
sans modifier l'espèce ni le projet en cours. Au départ, le type d'habitat de l'espèce affichée est sélectionné ; « Tous les habitats » affiche toute la liste. Les sous-groupes distinguent notamment l’eau douce
et marine, les terrariums au sol, arboricoles ou à sol profond, les cages à sol profond, les
paludariums/aquaterrariums, les enclos et bassins. Au sol, les catégories sec/humide s'appuient
uniquement sur une plage d’humidité publiée (maximum ≤ 50 % / minimum ≥ 60 %) ; les cas
intermédiaires ou non renseignés restent au sol. La recherche par nom courant ou scientifique
porte sur l’intégralité du catalogue, même quand un filtre est actif. Les liens, les animaux
suivis et les projets enregistrés retrouvent leur espèce sans dépendre de ces filtres.

## Projets enregistrés

| Méthode | Route | Rôle |
| --- | --- | --- |
| GET | `/users/me/habitats` | jusqu'à 50 projets |
| POST | `/users/me/habitats` | créer `{ name, snapshot }` |
| PATCH | `/users/me/habitats/:uuid` | remplacer `{ name, snapshot, revision }`, 409 si modifié ailleurs |
| DELETE | `/users/me/habitats/:uuid?revision=N` | supprimer la révision attendue |

Un `snapshot` v3 ne contient aucun texte affiché : codes, positions en mètres, rotation, cases cochées, notes
(3 000 caractères), 80 éléments et 80 000 octets au plus. L'API accepte encore la v2 ; l'atelier en reprend
l'espèce, la taille et les notes. Le brouillon en cours reste dans le navigateur
(`captivia:habitat:draft:v3`). Les exports GLB et JSON de l'ancien concepteur n'existent plus : ils
servaient à sauvegarder sans compte, ce que font le brouillon et le lien partagé.

## Vérifier

```sh
cd frontend && npx jest src/lib/habitat src/components/habitat
cd backend && npx jest src/habitats            # et, sur une base isolée, test/habitats.e2e-spec.ts
```

`test/habitats.e2e-spec.ts` refuse toute base autre que `captivia_habitats_test` sur le port 55434, ou
`captivia_ci_test` quand `CI=true`.
