# Crédits des images

Toute image servie depuis `public/images/` figure ici **avant** d'être utilisée dans une page.
Règles complètes : `frontend/docs/DESIGN.md`, section « Imagerie ».

- Licences acceptées : **CC0**, **domaine public**, **CC BY** et **CC BY-SA** (attribution obligatoire,
  y compris dans la légende `Figure` : auteur + licence liés à la source).
- Sources : Wikimedia Commons, ou une observation iNaturalist dont l'espèce est confirmée par la communauté
  (« Research Grade ») ou un animal captif identifié. La licence est lue sur la page d'origine, pas sur un site miroir.
- Interdit : images générées par IA, banques d'images sans licence libre, captures d'autres sites,
  licences NC/ND (incompatibles avec la redistribution et le recadrage).
- Fichiers : `public/images/<animals|nature|guides|categories|textures>/<slug>-<largeur>.<avif|webp>`, plusieurs largeurs, plus
  grande variante ≤ 150 Ko, métadonnées (EXIF, XMP, ICC, localisation) retirées.

Le registre utilisé par le code est `src/content/photos.ts`, complété par `src/content/animal-photos.ts` (même liste) : `Figure` affiche le
crédit sous chaque photo (ou en cartouche sur la photo du haut de la landing) et la page
« Sources et licences » reprend ce tableau.

## Vérification

Licence, auteur et attribution relus le 2026-10-02 via l'API de Wikimedia Commons
(`action=query&prop=imageinfo&iiprop=url|extmetadata`, champs `LicenseShortName`, `LicenseUrl`,
`Artist`, `Attribution`, `AttributionRequired`). Téléchargement de la vignette 1920 px fournie par
Commons (ou du fichier original s'il est plus petit), puis traitement avec `sharp`.

**Modifications** (toutes les photos) : recadrage au ratio d'affichage, redimensionnement,
conversion AVIF + WebP, retrait des métadonnées. *Textures de fond* (`moss-forest`, `lemon-balm`) :
léger flou en plus, pour alléger les fichiers. Les adaptations des photos CC BY-SA sont diffusées
sous la même licence.

Les 40 photographies supplémentaires du catalogue ont été vérifiées le **2026-10-03** avec
la même API : licence libre, auteur/attribution et identification taxonomique dans la description
et les catégories de Commons, puis contrôle visuel. Les images sans attribution exploitable,
sous licence non admise ou montrant un autre taxon ont été remplacées. Les variantes ne sont
pas agrandies au-delà de la largeur originale.

Les deux schémas des guides ont été vérifiés le **2026-10-03** dans les métadonnées de la même API.
Ils sont conservés en entier sur fond blanc, redimensionnés et convertis en AVIF + WebP ; la
source vectorielle permet de produire chaque largeur sans recadrage.

Les photographies de `src/content/animal-photos.ts` ont été choisies le **2026-12-22** : espèce relue dans les
identifications d'iNaturalist ou la description de Commons, licence de la photo lue par l'API du site, puis
regard sur chaque image (bonne espèce, vivante, entière). Original d'au moins 1600 px de large quand il existe,
jamais agrandi ; la largeur 1200 n'est servie qu'en AVIF.

## Photographies

| Fichier(s) | Sujet | Titre du fichier ou observation | Auteur | Licence | Source |
| --- | --- | --- | --- | --- | --- |
| `animals/dog-golden-retriever-{480,800,1200}` | Golden retriever, en forêt (Dülmen, Allemagne) | Dülmen, Hausdülmen, Golden Retriever -- 2022 -- 5945.jpg | Dietmar Rabich | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:D%C3%BClmen,_Hausd%C3%BClmen,_Golden_Retriever_--_2022_--_5945.jpg |
| `animals/dog-river-{640,960,1280,1600}` | Chien dans l'eau, lumière du soir (Laos) | Liver yellow dog in the water looking at viewer at golden hour in Don Det Laos.jpg | Basile Morin | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Liver_yellow_dog_in_the_water_looking_at_viewer_at_golden_hour_in_Don_Det_Laos.jpg |
| `animals/cat-straw-{480,800,1200}` | Chat roux et blanc couché sur la paille | Felis silvestris catus lying on rice straw.jpg | Basile Morin | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Felis_silvestris_catus_lying_on_rice_straw.jpg |
| `animals/cat-tabby-{480,800}` | Jeune chat tigré assis (Portugal) | Cat November 2010-1a.jpg | Alvesgaspar | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Cat_November_2010-1a.jpg |
| `animals/rabbit-straw-{480,800,1200}` | Lapin noir et blanc buvant dans une gamelle | Conejo común (Oryctolagus cuniculus), Tierpark Hellabrunn, Múnich, Alemania, 2012-06-17, DD 02.JPG | Diego Delso | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Conejo_com%C3%BAn_(Oryctolagus_cuniculus),_Tierpark_Hellabrunn,_M%C3%BAnich,_Alemania,_2012-06-17,_DD_02.JPG |
| `animals/cockatiels-{480,800,1200}` | Trois calopsittes sur une branche | Nymphicus hollandicus - Forst 01.jpg | H. Zell | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Nymphicus_hollandicus_-_Forst_01.jpg |
| `animals/budgerigars-{480,800,1200}` | Deux perruches ondulées | Melopsittacus undulatus - Vogelpark Steinen 02.jpg | H. Zell | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Melopsittacus_undulatus_-_Vogelpark_Steinen_02.jpg |
| `animals/leopard-gecko-{480,800}` | Gecko léopard sur le sable | Eublepharis macularius 2009 G6.jpg | George Chernilevsky | Domaine public | https://commons.wikimedia.org/wiki/File:Eublepharis_macularius_2009_G6.jpg |
| `animals/bearded-dragon-{480,800}` | Tête de pogona (agame barbu) | 383 - Head of central bearded dragon (Pogona vitticeps).jpg | Virtual-Pano | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:383_-_Head_of_central_bearded_dragon_(Pogona_vitticeps).jpg |
| `animals/neon-tetra-{480,800,1200}` | Néon (tétra) en aquarium | Neonsalmler Paracheirodon innesi.jpg | Holger Krisp | CC BY 3.0 | https://commons.wikimedia.org/wiki/File:Neonsalmler_Paracheirodon_innesi.jpg |
| `animals/horse-{480,800}` | Portrait d'un cheval lusitanien | Horse December 2014-1.jpg | Alvesgaspar | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Horse_December_2014-1.jpg |
| `animals/hen-{480,800,1200}` | Poule rousse | Hen chicken.jpg | Thegreenj | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Hen_chicken.jpg |
| `nature/moss-forest-{640,960,1280}` | Sous-bois moussu (Lierneux, Belgique) | Mossy forest in Lierneux (DSC01260).jpg | Trougnouf (Benoit Brummer) | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Mossy_forest_in_Lierneux_(DSC01260).jpg |
| `nature/grass-droplets-{800,1200,1600}` | Brins d'herbe et gouttes de rosée (Lisbonne) | Grass blades with water droplets, Parque Florestal de Monsanto, Lisbon, Portugal (approx. GPS location) julesvernex2.jpg | Jules Verne Times Two | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Grass_blades_with_water_droplets,_Parque_Florestal_de_Monsanto,_Lisbon,_Portugal_(approx._GPS_location)_julesvernex2.jpg |
| `nature/lemon-balm-{640,960,1280}` | Feuilles de mélisse | Mélisse Feuilles FR 2013b.jpg | JLPC / Wikimedia Commons | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:M%C3%A9lisse_Feuilles_FR_2013b.jpg |
| `animals/guinea-pig-{480,800}` | Cochon d'Inde (Cavia porcellus) | Yoyocochondinde.JPG | Variraptor | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Yoyocochondinde.JPG |
| `animals/syrian-hamster-{480,800}` | Hamster doré (Mesocricetus auratus) | Golden hamster front 1.jpg | Adamjennison111 at English Wikipedia | CC BY 2.5 | https://commons.wikimedia.org/wiki/File:Golden_hamster_front_1.jpg |
| `animals/ferret-{480,800}` | Furet (Mustela putorius furo) | Ferret 2008.png | Alfredo Gutiérrez | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Ferret_2008.png |
| `animals/chinchilla-{480,800}` | Chinchilla (Chinchilla lanigera) | Chinchilla lanigera1.jpg | Trurl66 | Domaine public | https://commons.wikimedia.org/wiki/File:Chinchilla_lanigera1.jpg |
| `animals/domestic-mouse-{480,800}` | Souris blanche domestique (Mus musculus domesticus) | Farbmaeuse.jpg | Whitesky | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Farbmaeuse.jpg |
| `animals/domestic-rat-{480,800}` | Rat domestique (Rattus norvegicus domesticus) | Rats-domestique.jpg | Alexalouest | CC0 | https://commons.wikimedia.org/wiki/File:Rats-domestique.jpg |
| `animals/canary-{480,800}` | Canari (Serinus canaria domesticus) | GelbA.JPG | NEWSchr | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:GelbA.JPG |
| `animals/african-grey-{480,800}` | Perroquet Gris d'Afrique (Psittacus erithacus) | Psittacus_erithacus_qtl1.jpg | Quartl | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Psittacus_erithacus_qtl1.jpg |
| `animals/boa-constrictor-{480,800}` | Boa Constricteur (Boa constrictor) | Boa_constrictor_Gallion_Guyane.jpg | Arnaud Aury | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Boa_constrictor_Gallion_Guyane.jpg |
| `animals/ball-python-{480,800}` | Python Royal (Python regius) | Ball_python_lucy.JPG | Mokele at English Wikipedia | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Ball_python_lucy.JPG |
| `animals/veiled-chameleon-{480,800}` | Caméléon Casqué (Chamaeleo calyptratus) | 2017-05-13_AT_Wien_22_Donaustadt,_Palmenhaus_Hirschstetten,_Chamaeleo_calyptratus_(51099601593).jpg | Paul Korecky | CC BY-SA 2.0 | https://commons.wikimedia.org/wiki/File:2017-05-13_AT_Wien_22_Donaustadt,_Palmenhaus_Hirschstetten,_Chamaeleo_calyptratus_(51099601593).jpg |
| `animals/axolotl-{480,800}` | Axolotl (Ambystoma mexicanum) | Ambystoma_mexicanum_-_Aksolotli,_Mexican_axolotl_C_IMG_3700.JPG | Anneli Salo | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Ambystoma_mexicanum_-_Aksolotli,_Mexican_axolotl_C_IMG_3700.JPG |
| `animals/goldfish-{480,800}` | Poisson Rouge (Carassius auratus) | Gold fish1.jpg | לינה אבוגוש | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Gold_fish1.jpg |
| `animals/guppy-{320,378}` | Guppy (Poecilia reticulata) | Guppy_coppia_gialla.jpg | Marrabbio2 | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Guppy_coppia_gialla.jpg |
| `animals/stick-insect-{320,734}` | Phasme Bâton (Carausius morosus) | Carausius morosus-adult1.JPG | Dinosaur918 | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Carausius_morosus-adult1.JPG |
| `animals/hissing-cockroach-{480,800}` | Blatte de Madagascar (Gromphadorhina portentosa) | Female_Madagascar_hissing_cockroach.JPG | Almabes at English Wikipedia | Domaine public | https://commons.wikimedia.org/wiki/File:Female_Madagascar_hissing_cockroach.JPG |
| `animals/emperor-scorpion-{480,800}` | Scorpion Empereur (Pandinus imperator) | Pandinus-imperator-6609.jpg | Danny Steaven | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Pandinus-imperator-6609.jpg |
| `animals/bullfrog-{480,800}` | Grenouille Taureau (Lithobates catesbeianus) | North-American-bullfrog1.jpg | Carl D. Howe | CC BY-SA 2.5 | https://commons.wikimedia.org/wiki/File:North-American-bullfrog1.jpg |
| `animals/campbell-hamster-{320,360}` | Hamster de Campbell (Phodopus campbelli) | Campbell_hamster_blue_fawn.jpg | Allen Huang | Domaine public | https://commons.wikimedia.org/wiki/File:Campbell_hamster_blue_fawn.jpg |
| `animals/hermann-tortoise-{480,800}` | Tortue Hermann (Testudo hermanni) | Testudo_hermanni_hermanni_Mallorca_02.jpg | Orchi | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Testudo_hermanni_hermanni_Mallorca_02.jpg |
| `animals/fischer-lovebird-{480,800}` | Inséparable Fischer (Agapornis fischeri) | Inséparables.JPG | Ghislain38 | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Ins%C3%A9parables.JPG |
| `animals/angelfish-{480,800}` | Scalaire (Pterophyllum scalare) | Angelfish 2.jpg | Gannu03 | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Angelfish_2.jpg |
| `animals/ramirezi-{320,444}` | Cichlidé de Ramirezi (Mikrogeophagus ramirezi) | Mikrogeophagus_ramirezi_2.jpg | Grommash | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Mikrogeophagus_ramirezi_2.jpg |
| `animals/red-eyed-tree-frog-{480,800}` | Rainette aux yeux rouges (Agalychnis callidryas) | Agalychnis_callidryas.jpg | Christian R. Linder | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Agalychnis_callidryas.jpg |
| `animals/cherry-shrimp-{480,800}` | Crevette Red Cherry (Neocaridina davidi) | RedCherryShrimp.jpg | Atulbhats | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:RedCherryShrimp.jpg |
| `animals/amano-shrimp-{480,800}` | Crevette Amano (Caridina multidentata) | Caridina_multidentata(Hamamatsu,Shizuoka,Japan,2007).jpg | Seotaro | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Caridina_multidentata(Hamamatsu,Shizuoka,Japan,2007).jpg |
| `animals/sheep-{480,800}` | Mouton (Ovis aries) | Flock_of_sheep.jpg | Keith Weller | Domaine public | https://commons.wikimedia.org/wiki/File:Flock_of_sheep.jpg |
| `animals/donkey-{320,714}` | Âne (Equus asinus) | Donkey_in_Clovelly,_North_Devon,_England.jpg | Adrian Pingstone | Domaine public | https://commons.wikimedia.org/wiki/File:Donkey_in_Clovelly,_North_Devon,_England.jpg |
| `animals/african-hedgehog-{480,800}` | Hérisson africain (Atelerix albiventris) | Atelerix albiventris in Spain.jpg | Nacaru | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Atelerix_albiventris_in_Spain.jpg |
| `guides/aquarium-filter-{480,800,1200}` | Schéma de filtre extérieur d'aquarium | Aquarium-Au enfilter.svg | Fred the Oyster | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Aquarium-Au_enfilter.svg |
| `guides/nitrogen-cycle-{480,800,1200}` | Cycle de l'azote dans un aquarium | Aquarium Nitrogen Cycle.svg | Ilmari Karonen | Domaine public | https://commons.wikimedia.org/wiki/File:Aquarium_Nitrogen_Cycle.svg |

Chaque fichier existe en `.avif` et en `.webp`. Licences : CC BY-SA 4.0
(https://creativecommons.org/licenses/by-sa/4.0/), CC BY-SA 3.0
(https://creativecommons.org/licenses/by-sa/3.0/), CC BY 4.0
(https://creativecommons.org/licenses/by/4.0/), CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/), CC BY 2.0
(https://creativecommons.org/licenses/by/2.0/), CC BY 2.5
(https://creativecommons.org/licenses/by/2.5/), CC BY-SA 2.0
(https://creativecommons.org/licenses/by-sa/2.0/), CC BY-SA 2.5
(https://creativecommons.org/licenses/by-sa/2.5/) et CC0
(https://creativecommons.org/publicdomain/zero/1.0/).

## Hors de `public/images/`

| Fichier | Usage | Origine |
| --- | --- | --- |
| `src/assets/og-golden-retriever.jpg` | Fond de l'image de partage du site (1200×630), composée par `src/app/[locale]/og.jpg/route.tsx` | `dog-golden-retriever` ci-dessus (Dietmar Rabich, CC BY-SA 4.0), recadrée ; le crédit est écrit sur l'image |

| `src/assets/fonts/*.ttf` | Textes des images de partage | Fraunces et IBM Plex Sans, licence SIL Open Font 1.1 (`src/assets/fonts/OFL.txt`) |
| `/og/especes/<espèce>.jpg` (au build) | Image de partage d'une fiche | photo du catalogue ci-dessus, recadrée ; auteur et licence écrits sur l'image |

## Vues de l'atelier d'habitat

`habitat/{leopard,neon}-{480,960}.{avif,webp}` : captures de la scène 3D de Captivia (`/habitat`), dont
les formes sont dessinées par le code du dépôt et les sols couverts de textures ambientCG (CC0, provenance
dans `public/textures/habitat/`). Aucune image générée. Pour les refaire :
`node scripts/capture-habitat.mjs <adresse du site>` depuis `frontend/`.

## Décors des écrans d'animaux

`places/{dog,cat,desert,water,garden,aviary}-day-{800,1560}.webp` et leurs vues de nuit (`home-night` sert au chien
et au chat) : rendus 3D composés pour Captivia sous Blender, sans photo ni image générée ; aucun crédit dû.
`src/lib/place.ts` associe chaque animal à son décor, `PlaceScene` l'affiche tant qu'aucune photo n'est choisie.

`places/moka-{morning,day,evening}-{800,1600}.webp` (accueil) : les mêmes décors, et le chien de `dog-river`
ci-dessus (**Basile Morin, CC BY-SA 4.0**), détouré, recadré et éclairé. Adaptation diffusée sous la même licence ;
l'auteur et la licence sont écrits sous l'image.

## Photos HD des catégories — vérifiées le 2026-10-04

Originaux Wikimedia Commons, recadrés en 16:9 puis exportés en 640, 1200 et 1600 pixels, sans agrandissement, en AVIF et WebP sans métadonnées. Les dérivés conservent la licence de leur source.

| Fichier | Auteur | Licence | Source |
|---|---|---|---|
| `categories/mammals-{640,1200,1600}.{avif,webp}` | Dietmar Rabich | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:D%C3%BClmen,_Hausd%C3%BClmen,_Golden_Retriever_--_2022_--_5945.jpg |
| `categories/birds-{640,1200,1600}.{avif,webp}` | Quartl | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Ara_ararauna_qtl3.jpg |
| `categories/fish-{640,1200,1600}.{avif,webp}` | Denise Chan | CC BY-SA 2.0 | https://commons.wikimedia.org/wiki/File:Betta-splendens-male.jpg |
| `categories/reptiles-{640,1200,1600}.{avif,webp}` | Charles J. Sharp | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Panther_chameleon_(Furcifer_pardalis)_male_Montagne_d%E2%80%99Ambre_2.jpg |
| `categories/amphibians-{640,1200,1600}.{avif,webp}` | Pavel Kirillov | CC BY-SA 2.0 | https://commons.wikimedia.org/wiki/File:Red-eyed_Leaf_Frog_(Agalychnis_callidryas)_(9362143274).jpg |
| `categories/insects-{640,1200,1600}.{avif,webp}` | Rhododendrites | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Monarch_butterfly_in_BBG_(84685).jpg |

## Textures photographiques des catégories — vérifiées le 2026-10-04

Photographies réelles de matières animales, recadrées sans agrandissement à 800 × 550 pixels, AVIF/WebP sans métadonnées ; répétition par réflexion dans l’interface. Les dérivés conservent la licence de leur source.

| Fichier | Matière | Auteur | Licence | Source |
|---|---|---|---|---|
| `textures/mammals-800.{avif,webp}` | Mammals | Scott Robinson from Rockville, MD, USA | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:Greyhound_fur_brindle.jpg |
| `textures/birds-800.{avif,webp}` | Birds | Marc-Julien-Photography | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Flamingo-feathers-layered-texture-pink-minimal.jpg |
| `textures/fish-800.{avif,webp}` | Fish | Ryan Hagerty/USFWS | Domaine public | https://commons.wikimedia.org/wiki/File:Erwin_NFH_rainbow_trout_scales_7_March_2022.png |
| `textures/reptiles-800.{avif,webp}` | Reptiles | Willie Luker from USA | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Eye_of_Lizard_(55203172463).jpg |
| `textures/amphibians-800.{avif,webp}` | Amphibians | H. Zell | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Dendrobates_tinctorius_-_Wilhelma.jpg |
| `textures/insects-800.{avif,webp}` | Insects | Franz van Duns | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:2021-08-16_-_Peacock_butterfly_(Aglais_io)_-_eyespot_on_forewing_-_colourful_scales_-_DSG3404-1_(magnif._ratio_2.2x,_HiRes_focus_stack).jpg |

## Fiches d'espèces — photos ajoutées le 2026-10-04

Les douze fichiers ci-dessous ont été vérifiés sur la page Commons et visuellement avant recadrage au format 4:3, redimensionnement, conversion AVIF/WebP et suppression des métadonnées. Les fichiers dérivés gardent la licence de leur source.

| Fichier(s) | Espèce représentée | Titre Commons | Auteur | Licence | Source |
| --- | --- | --- | --- | --- | --- |
| `animals/tarantula-mexican-red-knee-{480,800}.{avif,webp}` | Brachypelma smithi, tarentule mexicaine à genoux rouges | Brachypelma smithi 2009 G02.jpg | George Chernilevsky | Domaine public | https://commons.wikimedia.org/wiki/File:Brachypelma_smithi_2009_G02.jpg |
| `animals/greek-tortoise-{480,800}.{avif,webp}` | Testudo graeca, tortue grecque | Testudo graeca at Dibbeen2.JPG | عباد ديرانية | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Testudo_graeca_at_Dibbeen2.JPG |
| `animals/marginated-tortoise-{480,800}.{avif,webp}` | Testudo marginata, tortue bordée | Klokschildpad - Marginated tortoise - Testudo marginata 02.jpg | Bouke ten Cate | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Klokschildpad_-_Marginated_tortoise_-_Testudo_marginata_02.jpg |
| `animals/corn-snake-{480,800}.{avif,webp}` | Pantherophis guttatus, serpent des blés | Kornnatter (Pantherophis guttatus), Seitenansicht.jpg | Peter Paplanus | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:Kornnatter_(Pantherophis_guttatus),_Seitenansicht.jpg |
| `animals/savannah-monitor-{480,800}.{avif,webp}` | Varanus exanthematicus, varan des steppes | Varanus exanthematicus in the wild.jpg | Daniel Bennett | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Varanus_exanthematicus_in_the_wild.jpg |
| `animals/panda-corydoras-{480,800}.{avif,webp}` | Corydoras panda | Corydoras panda. (46592394085).jpg | Harry Kramer from Winterswijk, The Netherlands | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:Corydoras_panda._(46592394085).jpg |
| `animals/bronze-corydoras-{480,800}.{avif,webp}` | Corydoras aeneus, corydoras bronze | Female Bronze Corydoras (Corydoras aeneus).jpg | Andrew Keller | CC0 | https://commons.wikimedia.org/wiki/File:Female_Bronze_Corydoras_(Corydoras_aeneus).jpg |

## Fiches d'espèces — photos ajoutées le 2026-10-04, lot 2

Ces dix images Commons ont été contrôlées sur leur fiche de fichier et visuellement, puis recadrées au format 4:3, redimensionnées sans agrandissement, converties en AVIF/WebP et privées de leurs métadonnées.

| Fichier(s) | Espèce représentée | Titre Commons | Auteur | Licence | Source |
| --- | --- | --- | --- | --- | --- |
| `animals/curly-hair-tarantula-{480,700}.{avif,webp}` | Brachypelma albopilosum, tarentule du Curacao | Brachypelma.albopilosum.female.jpg | Sarefo | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Brachypelma.albopilosum.female.jpg |
| `animals/rosy-faced-lovebird-{480,800}.{avif,webp}` | Agapornis roseicollis, inséparable rosâtre | Rosy-faced lovebird (Agapornis roseicollis roseicollis).jpg | Charles J. Sharp | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Rosy-faced_lovebird_(Agapornis_roseicollis_roseicollis).jpg |
| `animals/zebra-finch-{480,800}.{avif,webp}` | Taeniopygia guttata, diamant mandarin | 2014-08-19 Zebra Finch, Sumba, Nusa Tenggara Timur, Indonesia 1.jpg | christoph_moning | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:2014-08-19_Zebra_Finch,_Sumba,_Nusa_Tenggara_Timur,_Indonesia_1.jpg |
| `animals/green-treefrog-{480,800}.{avif,webp}` | Hyla cinerea, rainette arboricole verte | Green treefrog.jpg | Brian Gratwicke | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:Green_treefrog.jpg |
| `animals/mongolian-gerbil-{480,800}.{avif,webp}` | Meriones unguiculatus, gerbille | Meriones unguiculatus (wild).jpg | Alastair Rae from London, United Kingdom | Domaine public | https://commons.wikimedia.org/wiki/File:Meriones_unguiculatus_(wild).jpg |
| `animals/chilean-degu-{480,720}.{avif,webp}` | Octodon degus, dègue du Chili | Octodon Degus fr.jpg | Jacek555 | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Octodon_Degus_fr.jpg |
| `animals/white-fronted-amazon-{480,800}.{avif,webp}` | Amazona albifrons, amazone à front blanc | Amazona-albifrons.jpg | Penkinvaltaaja | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Amazona-albifrons.jpg |
| `animals/white-cockatoo-{480,800}.{avif,webp}` | Cacatua alba, cacatoès blanc | Burung Kakatua Putih Di THKMS.jpg | Muhamad Izzul Fiqih | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Burung_Kakatua_Putih_Di_THKMS.jpg |

## Fiches d'espèces — photos ajoutées le 2026-10-04, lot 3

Ces cinq photos ont été vérifiées sur Commons et visuellement, puis recadrées au format 4:3 et optimisées localement en AVIF/WebP. Les deux autres espèces du lot de recherche ne figurent pas dans le catalogue actuel.

| Fichier(s) | Espèce représentée | Titre Commons | Auteur | Licence | Source |
| --- | --- | --- | --- | --- | --- |
| `animals/madagascar-giant-day-gecko-{480,800}.{avif,webp}` | Phelsuma grandis, gecko géant de Madagascar | Madagascar giant day gecko (Phelsuma grandis) Nosy Komba.jpg | Charles J. Sharp | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Madagascar_giant_day_gecko_(Phelsuma_grandis)_Nosy_Komba.jpg |
| `animals/whites-tree-frog-{480,800}.{avif,webp}` | Litoria caerulea, rainette de White | Australia green tree frog (Litoria caerulea) crop.jpg | LiquidGhoul | Domaine public | https://commons.wikimedia.org/wiki/File:Australia_green_tree_frog_(Litoria_caerulea)_crop.jpg |
| `animals/capybara-{480,800}.{avif,webp}` | Hydrochoerus hydrochaeris, capybara | Capivara (Hydrochoerus hydrochaeris).jpg | Clodomiro Esteves Junior | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Capivara(Hydrochoerus_hydrochaeris).jpg |
| `animals/meerkat-{480,800}.{avif,webp}` | Suricata suricatta, suricate | Meerkat (Suricata suricatta) Tswalu.jpg | Charles J. Sharp | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Meerkat_(Suricata_suricatta)_Tswalu.jpg |

## Fiches d'espèces — photos ajoutées le 2026-10-04, lot 4

Les quatorze photos suivantes ont été vérifiées sur Commons et visuellement, recadrées au format 4:3 et optimisées localement en AVIF/WebP.

| Fichier(s) | Espèce représentée | Titre Commons | Auteur | Licence | Source |
| --- | --- | --- | --- | --- | --- |
| `animals/eclectus-{480,800}.{avif,webp}` | Eclectus roratus, éclectus | Eclectus roratus -National Zoo, Washington, USA -female-8a.jpg | angela n. | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:Eclectus_roratus_-National_Zoo,_Washington,_USA_-female-8a.jpg |
| `animals/emu-{480,800}.{avif,webp}` | Dromaius novaehollandiae, émeu | Emu 1 - Tidbinbilla.jpg | JJ Harrison | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Emu_1_-_Tidbinbilla.jpg |
| `animals/blue-peafowl-{480,800}.{avif,webp}` | Pavo cristatus, paon bleu | Pfau imponierend.jpg | BS Thurner Hof | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Pfau_imponierend.jpg |
| `animals/golden-pheasant-{480,800}.{avif,webp}` | Chrysolophus pictus, faisan doré | Golden Pheasant, Tangjiahe Nature Reserve.jpg | Jmhullot | CC BY 3.0 | https://commons.wikimedia.org/wiki/File:Golden_Pheasant,_Tangjiahe_Nature_Reserve.jpg |
| `animals/gouldian-finch-{480,800}.{avif,webp}` | Chloebia gouldiae, gouldien | Chloebia gouldiae, Elsey, Northern Territory, Australia 1.jpg | Kym Nicolson | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Chloebia_gouldiae,_Elsey,_Northern_Territory,_Australia_1.jpg |
| `animals/ornate-horned-frog-{480,800}.{avif,webp}` | Ceratophrys ornata, grenouille cornue | Argentine Horned Frog (Ceratophrys ornata)1.JPG | Max | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Argentine_Horned_Frog_(Ceratophrys_ornata)1.JPG |
| `animals/japanese-giant-salamander-{480,800}.{avif,webp}` | Andrias japonicus, salamandre géante du Japon | Japanese giant salamander in Tottori Prefecture, Japan.jpg | Salamandra2021 | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Japanese_giant_salamander_in_Tottori_Prefecture,_Japan.jpg |
| `animals/leaf-insect-{480,800}.{avif,webp}` | Phyllium philippinicum, phasme feuille | Phyllium Philippinicum.jpg | Ebe.wiki | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Phyllium_Philippinicum.jpg |
| `animals/giant-african-snail-{480,800}.{avif,webp}` | Achatina fulica, escargot géant africain | Giant African land snail (Achatina fulica) Ranomafana.jpg | Charles J. Sharp | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Giant_African_land_snail_(Achatina_fulica)_Ranomafana.jpg |
| `animals/giant-millipede-{480,800}.{avif,webp}` | Archispirostreptus gigas, mille-pattes géant | Archispirostreptus-Gigas-Amphitheatre.jpg | Bjørn Christian Tørrissen | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Archispirostreptus-Gigas-Amphitheatre.jpg |
| `animals/fire-salamander-{480,800}.{avif,webp}` | Salamandra salamandra, salamandre tachetée | A fire salamander (Salamandra salamandra).jpg | Vasyl Krasnoshtan | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:A_fire_salamander_(Salamandra_salamandra).jpg |
| `animals/tomato-frog-{480,800}.{avif,webp}` | Dyscophus antongilii, grenouille tomate | Dyscophus antongilii 186311549.jpg | Marius Burger | CC0 | https://commons.wikimedia.org/wiki/File:Dyscophus_antongilii_186311549.jpg |
| `animals/bumblebee-poison-frog-{480,800}.{avif,webp}` | Dendrobates leucomelas, dendrobate lépreux | Bumblebee Poison Frog Dendrobates leucomelas.jpg | Holger Krisp | CC BY 3.0 | https://commons.wikimedia.org/wiki/File:Bumblebee_Poison_Frog_Dendrobates_leucomelas.jpg |

## Fiches d'espèces — photos ajoutées le 2026-10-04, lot 5

Ces quinze photos ont été vérifiées sur Commons et visuellement, puis recadrées au format 4:3 et optimisées localement en AVIF/WebP.

| Fichier(s) | Espèce représentée | Titre Commons | Auteur | Licence | Source |
| --- | --- | --- | --- | --- | --- |
| `animals/phelsuma-madagascar-{480,800}.{avif,webp}` | Phelsuma madagascariensis, gecko diurne de Madagascar | Phelsuma madagascariensis vivarium Lausanne.jpg | Gzzz | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Phelsuma_madagascariensis_vivarium_Lausanne.jpg |
| `animals/satanic-leaf-tailed-gecko-{480,800}.{avif,webp}` | Uroplatus phantasticus, gecko satanique | Satanic leaf-tailed gecko (Uroplatus phantasticus) Ranomafana 2.jpg | Charles J. Sharp | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Satanic_leaf-tailed_gecko_(Uroplatus_phantasticus)_Ranomafana_2.jpg |
| `animals/knight-anole-{480,800}.{avif,webp}` | Anolis equestris, anole de Cuba | Knight Anole hunting.jpg | James Powers | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Knight_Anole_hunting.jpg |
| `animals/green-basilisk-{480,800}.{avif,webp}` | Basiliscus plumifrons, basilic vert | Plumedbasiliskcele4.jpg | Marcel Burkhard / Cele4 | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Plumedbasiliskcele4.jpg |
| `animals/jacksons-chameleon-{480,800}.{avif,webp}` | Trioceros jacksonii, caméléon de Jackson | Male Jackson's Chameleon - Big Island Hawaii June 12 2025.jpg | AMMuench | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Male_Jackson%27s_Chameleon_-_Big_Island_Hawaii_June_12_2025.jpg |
| `animals/parsons-chameleon-{480,800}.{avif,webp}` | Calumma parsonii, caméléon de Parson | Parson's chameleon (Calumma parsonii cristifer) female Andasibe 2.jpg | Charles J. Sharp | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Parson%27s_chameleon_(Calumma_parsonii_cristifer)_female_Andasibe_2.jpg |
| `animals/ocellated-lizard-{480,800}.{avif,webp}` | Timon lepidus, lézard ocellé | Jewelled Lizard (Timon lepidus) female (found by Jean NICOLAS) - Flickr - berniedup (1).jpg | Bernard DUPONT | CC BY-SA 2.0 | https://commons.wikimedia.org/wiki/File:Jewelled_Lizard_(Timon_lepidus)_female_(found_by_Jean_NICOLAS)_-_Flickr_-_berniedup_(1).jpg |
| `animals/emerald-tree-boa-{480,800}.{avif,webp}` | Corallus caninus, boa émeraude | Emerald Tree Boa 003.jpg | Ltshears | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Emerald_Tree_Boa_003.jpg |
| `animals/milk-snake-{480,800}.{avif,webp}` | Lampropeltis triangulum, couleuvre faux-corail | Eastern Milksnake (Lampropeltis triangulum) - Flickr - 2ndPeter (2).jpg | Peter Paplanus | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:Eastern_Milksnake_(Lampropeltis_triangulum)_-_Flickr_-_2ndPeter_(2).jpg |
| `animals/hognose-snake-{480,800}.{avif,webp}` | Heterodon nasicus, couleuvre à nez plat | Plains Hognose Snake (Heterodon nasicus) (29833441881).jpg | Peter Paplanus | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:Plains_Hognose_Snake_(Heterodon_nasicus)_(29833441881).jpg |

## Fiches d'espèces — photos ajoutées le 2026-10-04, lot 6

Treize photos de poissons ont été vérifiées sur Commons et visuellement, puis recadrées au format 4:3 et optimisées localement. Le poisson-clown et le cichlidé convict recherchés ne sont pas associés : le premier n'existe pas dans le catalogue actuel et la notice photo du second comporte une contradiction sur le sexe.

| Fichier(s) | Espèce représentée | Titre Commons | Auteur | Licence | Source |
| --- | --- | --- | --- | --- | --- |
| `animals/black-neon-tetra-{480,800}.{avif,webp}` | Hyphessobrycon herbertaxelrodi, néon noir | Hyphessobrycon herbertaxelrodi Gratwicke.jpg | Brian Gratwicke | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:Hyphessobrycon_herbertaxelrodi_Gratwicke.jpg |
| `animals/lemon-tetra-{480,800}.{avif,webp}` | Hyphessobrycon pulchripinnis, tétra citron | Hyphessobrycon pulchripinnis.jpg | Waugsberg | CC BY 2.5 | https://commons.wikimedia.org/wiki/File:Hyphessobrycon_pulchripinnis.jpg |
| `animals/emperor-tetra-{480,800}.{avif,webp}` | Nematobrycon palmeri, tétra empereur | Nematobrycon palmeri lateral view.jpg | AggieFish | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Nematobrycon_palmeri_lateral_view.jpg |
| `animals/congo-tetra-{480,800}.{avif,webp}` | Phenacogrammus interruptus, tétra du Congo | Phenacogrammus interruptus 1.jpg | 7TP (Krzysztof Bartosik) | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Phenacogrammus_interruptus_1.jpg |
| `animals/black-phantom-tetra-{480,800}.{avif,webp}` | Hyphessobrycon megalopterus, tétra fantôme noir | Hyphessobrycon megalopterus (31473-B).png | D. Bork, A. Zarske, H.J. Richter | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Hyphessobrycon_megalopterus_(31473-B).png |
| `animals/oscar-cichlid-{480,800}.{avif,webp}` | Astronotus ocellatus, Oscar | Astronotus ocellatus 2015 G1.jpg | George Chernilevsky | Domaine public | https://commons.wikimedia.org/wiki/File:Astronotus_ocellatus_2015_G1.jpg |
| `animals/jack-dempsey-cichlid-{480,800}.{avif,webp}` | Rocio octofasciata, cichlidé de Jack Dempsey | Jack Dempsey (Rocio octofasciata) - Carwash Cenote QR.jpg | Bernard DUPONT | CC BY-SA 2.0 | https://commons.wikimedia.org/wiki/File:Jack_Dempsey_(Rocio_octofasciata)_-_Carwash_Cenote_QR.jpg |
| `animals/parrot-cichlid-{480,800}.{avif,webp}` | Amphilophus citrinellus, cichlidé perroquet | Amphilophus citrinellus 2015 G5.jpg | George Chernilevsky | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Amphilophus_citrinellus_2015_G5.jpg |
| `animals/frontosa-cichlid-{480,800}.{avif,webp}` | Cyphotilapia frontosa, cichlidé frontosa | Cyphotilapia frontosa - Karlsruhe Zoo 01.jpg | H. Zell | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Cyphotilapia_frontosa_-_Karlsruhe_Zoo_01.jpg |
| `animals/zebra-cichlid-{480,800}.{avif,webp}` | Metriaclima zebra, cichlidé zèbre | Maylandia zebra 61728832.jpg | Kai Squires | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Maylandia_zebra_61728832.jpg |
| `animals/yellow-lab-cichlid-{480,800}.{avif,webp}` | Labidochromis caeruleus, cichlidé jaune | Female Labidochromis caeruleus light.jpg | BRKOSLAV SEVERNÍ | CC0 | https://commons.wikimedia.org/wiki/File:Female_Labidochromis_caeruleus_light.jpg |
| `animals/cherry-barb-{480,800}.{avif,webp}` | Puntius titteya, barbu cerise | Cherry barb, Puntius titteya.jpg | Brian Gratwicke | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:Cherry_barb,_Puntius_titteya.jpg |
| `animals/tiger-barb-{480,800}.{avif,webp}` | Puntigrus tetrazona, barbu de Sumatra | Tiger barb fish.jpg | Editor General of Wiki | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Tiger_barb_fish.jpg |

## Fiches d'espèces — photos ajoutées le 2026-10-04, lot 7

Quinze photos vérifiées sur Commons et visuellement, recadrées au format 4:3, converties en AVIF/WebP et optimisées localement.

| Fichier(s) | Espèce représentée | Titre Commons | Auteur | Licence | Source |
| --- | --- | --- | --- | --- | --- |
| `animals/red-squirrel-{480,800}.{avif,webp}` | Sciurus vulgaris, écureuil roux européen | Red squirrel (21808).jpg | Rhododendrites | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Red_squirrel_(21808).jpg |
| `animals/raccoon-{480,800}.{avif,webp}` | Procyon lotor, raton laveur | Raccoon in Central Park (35264).jpg | Rhododendrites | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Raccoon_in_Central_Park_(35264).jpg |
| `animals/coati-{480,800}.{avif,webp}` | Nasua nasua, coati | Coati2.jpg | Luna04 | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Coati2.jpg |
| `animals/serval-{480,800}.{avif,webp}` | Leptailurus serval, serval | Leptailurus serval 61666728.jpg | datadan | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Leptailurus_serval_61666728.jpg |
| `animals/genet-{480,800}.{avif,webp}` | Genetta genetta, genette | Genetta genetta felina (Wroclaw zoo).JPG | Guérin Nicolas | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Genetta_genetta_felina_(Wroclaw_zoo).JPG |
| `animals/european-otter-{480,800}.{avif,webp}` | Lutra lutra, loutre | European otter 01.jpg | Alexander Leisser | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:European_otter_01.jpg |
| `animals/sugar-glider-{480,800}.{avif,webp}` | Petaurus breviceps, phalanger volant | Petaurus breviceps 119464446.jpg | Greg Tasney | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Petaurus_breviceps_119464446.jpg |
| `animals/flying-squirrel-{480,800}.{avif,webp}` | Pteromys volans, écureuil volant | Pteromys volans 292232567.jpg | Andrew Bazdyrev | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Pteromys_volans_292232567.jpg |
| `animals/chinese-pangolin-{480,800}.{avif,webp}` | Manis pentadactyla, pangolin asiatique | Manis pentadactyla pentadactyla 462300623.jpg | Yung-Lun Lin | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Manis_pentadactyla_pentadactyla_462300623.jpg |
| `animals/alpaca-{480,800}.{avif,webp}` | Vicugna pacos, alpaga | Dülmen, Börnste, Alpakas -- 2020 -- 5462.jpg | Dietmar Rabich | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:D%C3%BClmen,_B%C3%B6rnste,_Alpakas_--_2020_--_5462.jpg |
| `animals/scarlet-macaw-{480,800}.{avif,webp}` | Ara macao, ara rouge | Scarlet macaw (Ara macao cyanopterus) Copan.jpg | Charles J. Sharp | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Scarlet_macaw_(Ara_macao_cyanopterus)_Copan.jpg |
| `animals/sulphur-crested-cockatoo-{480,800}.{avif,webp}` | Cacatua galerita, cacatoès à huppe jaune | Sulphur-crested Cockatoo - AndrewMercer - DSC20087.jpg | Andrew Mercer | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Sulphur-crested_Cockatoo_-_AndrewMercer_-_DSC20087.jpg |
| `animals/senegal-parrot-{480,800}.{avif,webp}` | Poicephalus senegalus, perroquet youyou | Poicephalus senegalus, Fulladu West, Gambia 1.jpg | christoph_moning | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Poicephalus_senegalus,_Fulladu_West,_Gambia_1.jpg |
| `animals/european-eagle-owl-{480,800}.{avif,webp}` | Bubo bubo, grand-duc d'Europe | Eurasian eagle-owl (44034).jpg | Rhododendrites | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Eurasian_eagle-owl_(44034).jpg |
| `animals/cardinal-tetra-{480,800}.{avif,webp}` | Paracheirodon axelrodi, néon cardinalis | Cardinal Paracheirodon axelrodi (2).jpg | CHUCAO | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Cardinal_Paracheirodon_axelrodi_(2).jpg |
| `animals/discus-{480,800}.{avif,webp}` | Symphysodon discus, discus | Red discus (Symphysodon discus).jpg | MichalPL | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Red_discus_(Symphysodon_discus).jpg |
| `animals/convict-cichlid-{480,800}.{avif,webp}` | Amatitlania nigrofasciata, cichlidé convict | Convicts Cichlids.jpg | Deanpemberton | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Convicts_Cichlids.jpg |
| `animals/rosy-barb-{480,800}.{avif,webp}` | Pethia conchonius, barbu rosé | Rosy Barbs.jpg | Kkonstan | CC BY 3.0 | https://commons.wikimedia.org/wiki/File:Rosy_Barbs.jpg |
| `animals/giant-danio-{480,800}.{avif,webp}` | Devario aequipinnatus, danio géant | Devario aequipinnatus.JPG | Faucon | CC BY-SA 2.5 | https://commons.wikimedia.org/wiki/File:Devario_aequipinnatus.JPG |
| `animals/sterbai-corydoras-{480,800}.{avif,webp}` | Corydoras sterbai | Corydoras Sterbai.jpg | Matthew Mannell | Domaine public | https://commons.wikimedia.org/wiki/File:Corydoras_Sterbai.jpg |
| `animals/otocinclus-{480,800}.{avif,webp}` | Otocinclus affinis (nom actuellement accepté : Macrotocinclus affinis) | Macrotocinclus affinis looking for algae.jpg | Cisamarc | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Macrotocinclus_affinis_looking_for_algae.jpg |
| `animals/butterflyfish-{480,800}.{avif,webp}` | Pantodon buchholzi, poisson-papillon | Pantodon buchholzi 53146715.jpg | John P Friel | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Pantodon_buchholzi_53146715.jpg |
| `animals/archerfish-{480,800}.{avif,webp}` | Toxotes jaculatrix, poisson-archer | Toxotes jaculatrix - 9313.jpg | Amada44 | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Toxotes_jaculatrix_-_9313.jpg |


## Fiches d'espèces — photos ajoutées le 2026-10-04, lot 9

Quinze photos de mammifères et d'oiseaux, chacune vérifiée sur sa page de fichier Commons (HTTP 200), avec auteur et licence libres contrôlés dans les métadonnées. Les sujets et cadrages ont été inspectés sur une planche-contact. Les aperçus 1280 px Commons (HTTP 200) ont été recadrés au format 4:3 et exportés en AVIF/WebP 480/800, chaque fichier restant sous 150 Ko.

| Fichier(s) | Espèce représentée | Titre Commons | Auteur | Licence | Source |
| --- | --- | --- | --- | --- | --- |
| `animals/small-clawed-otter-{480,800}.{avif,webp}` | Aonyx cinereus, loutre naine asiatique | Asian small-clawed otter (Aonyx cinereus) in Zooparc de Trégomeur, 2025.jpg | Animalculum | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Asian_small-clawed_otter_(Aonyx_cinereus)_in_Zooparc_de_Tr%C3%A9gomeur,_2025.jpg |
| `animals/american-mink-{480,800}.{avif,webp}` | Neovison vison, vison américain | Mink (Neovison vison).jpg | Marton Berntsen | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Mink_(Neovison_vison).jpg |
| `animals/vizcacha-{480,800}.{avif,webp}` | Lagidium viscacia, viscache des Andes | Bolivian vizcacha.jpg | Alexandre Buisse ( Nattfodd ) | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Bolivian_vizcacha.jpg |
| `animals/harvest-mouse-{480,800}.{avif,webp}` | Micromys minutus, souris des moissons | Harvest mouse and blossom.jpg | Charlie Marshall | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:Harvest_mouse_and_blossom.jpg |
| `animals/common-marmoset-{480,800}.{avif,webp}` | Callithrix jacchus, ouistiti | Callithrix jacchus in Parque Bondinho Pão de Açúcar, Rio de Janeiro.jpg | Wilfredor | CC0 | https://commons.wikimedia.org/wiki/File:Callithrix_jacchus_in_Parque_Bondinho_P%C3%A3o_de_A%C3%A7%C3%BAcar,_Rio_de_Janeiro.jpg |
| `animals/agouti-{480,800}.{avif,webp}` | Dasyprocta leporina, agouti | Dasyprocta leporina 46671643.jpg | Paul Prior | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Dasyprocta_leporina_46671643.jpg |
| `animals/mara-{480,800}.{avif,webp}` | Dolichotis patagonum, mara | Dolichotis patagonum 99386074.jpg | Hugo Hulsberg | CC0 | https://commons.wikimedia.org/wiki/File:Dolichotis_patagonum_99386074.jpg |
| `animals/green-cheeked-conure-{480,800}.{avif,webp}` | Pyrrhura molinae, conure à joues vertes | Green-cheeked Parakeet (Pyrrhura molinae molinae), Narciso Campero, Bolivia 1.jpg | sandykeller | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Green-cheeked_Parakeet_(Pyrrhura_molinae_molinae),_Narciso_Campero,_Bolivia_1.jpg |
| `animals/galah-{480,800}.{avif,webp}` | Eolophus roseicapilla, cacatoès rosalbin | Galah (Eolophus roseicapilla) female in flight Mount Pleasant.jpg | Charles J. Sharp | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Galah_(Eolophus_roseicapilla)_female_in_flight_Mount_Pleasant.jpg |
| `animals/mandarin-duck-{480,800}.{avif,webp}` | Aix galericulata, canard mandarin | Aix galericulata (Male), Richmond Park, UK - May 2013.jpg | Diliff | CC BY 3.0 | https://commons.wikimedia.org/wiki/File:Aix_galericulata_(Male),_Richmond_Park,_UK_-_May_2013.jpg |

## Fiches d'espèces — photos ajoutées le 2026-10-04, lot 8

Treize photos de mammifères et d'oiseaux vérifiées sur leur page de fichier Commons et visuellement. Les téléchargements originaux renvoyaient temporairement HTTP 429; les variantes officielles Commons de 1280 px ont répondu HTTP 200. Les images locales ont été recadrées au format 4:3, redimensionnées aux largeurs indiquées et converties en AVIF/WebP.

| Fichier(s) | Espèce représentée | Titre Commons | Auteur | Licence | Source |
| --- | --- | --- | --- | --- | --- |
| `animals/aardvark-{480,800}.{avif,webp}` | Orycteropus afer, oryctérope du Cap | Aardvark (Orycteropus afer).jpg | Theo Kruse / Burgers' Zoo | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Aardvark_(Orycteropus_afer).jpg |
| `animals/kinkajou-{480,800}.{avif,webp}` | Potos flavus, kinkajou | Potos flavus 181925589.jpg | desertnaturalist | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Potos_flavus_181925589.jpg |
| `animals/grey-squirrel-{480,800}.{avif,webp}` | Sciurus carolinensis, écureuil gris | Grey Squirrel Sciurus Carolinensis Autumn Stowe Gardens 2025 01.jpg | Julian Herzog (Website) | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Grey_Squirrel_Sciurus_Carolinensis_Autumn_Stowe_Gardens_2025_01.jpg |
| `animals/caracal-{480,800}.{avif,webp}` | Caracal caracal, caracal | Caracal caracal 289309438.jpg | Dirk Froebel | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Caracal_caracal_289309438.jpg |
| `animals/ocelot-{480,800}.{avif,webp}` | Leopardus pardalis, ocelot | 082 Ocelot in Encontro das Águas State Park Photo by Giles Laurent.jpg | Giles Laurent | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:082_Ocelot_in_Encontro_das_%C3%81guas_State_Park_Photo_by_Giles_Laurent.jpg |
| `animals/egyptian-mongoose-{480,800}.{avif,webp}` | Herpestes ichneumon, mangouste | Mongoose - Herpestes ichneumon.jpg | Artemy Voikhansky | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Mongoose_-_Herpestes_ichneumon.jpg |
| `animals/crested-porcupine-{480,800}.{avif,webp}` | Hystrix cristata, porc-épic | 0 Hystrix cristata - Porc-épics à crête (1).JPG | Jean-Pol GRANDMONT | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:0_Hystrix_cristata_-_Porc-%C3%A9pics_à_crête_(1).JPG |
| `animals/rainbow-lorikeet-{480,800}.{avif,webp}` | Trichoglossus moluccanus, lori de Swainson | Rainbow lorikeet (Trichoglossus moluccanus) sitting in a hole in a dead tree along the Swan River, October 2023 02.jpg | Calistemon | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Rainbow_lorikeet_(Trichoglossus_moluccanus)_sitting_in_a_hole_in_a_dead_tree_along_the_Swan_River,_October_2023_02.jpg |

## Fiches d'espèces — photos ajoutées le 2026-10-04, lot 9

Quinze photos de poissons, d'amphibiens et d'invertébrés vérifiées sur leurs pages de fichier Commons et par inspection visuelle. Les miniatures Commons de 1280 px ont été redimensionnées en 480 et 800 px et converties en AVIF/WebP localement.

| Fichier(s) | Espèce représentée | Titre Commons | Auteur | Licence | Source |
| --- | --- | --- | --- | --- | --- |
| `animals/orange-clownfish-{480,800}.{avif,webp}` | Amphiprion ocellaris, poisson-clown orange | Amphiprion ocellaris (Clown anemonefish) by Nick Hobgood.jpg | Nick Hobgood | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Amphiprion_ocellaris_(Clown_anemonefish)_by_Nick_Hobgood.jpg |
| `animals/dwarf-gourami-{480,800}.{avif,webp}` | Trichogaster lalius, gourami nain (Commons : synonyme Colisa lalia) | Colisa lalia - side (aka).jpg | André Karwath aka Aka | CC BY-SA 2.5 | https://commons.wikimedia.org/wiki/File:Colisa_lalia_-_side_(aka).jpg |
| `animals/australe-killifish-{480,800}.{avif,webp}` | Aphyosemion australe, killie | Aphyosemion australe gold.jpg | Alexander Prokoshev | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Aphyosemion_australe_gold.jpg |
| `animals/common-toad-{480,800}.{avif,webp}` | Bufo bufo, crapaud commun | Bufo-bufo-erdkroete-maennlich.jpg | Holger Krisp | CC BY 3.0 | https://commons.wikimedia.org/wiki/File:Bufo-bufo-erdkroete-maennlich.jpg |
| `animals/european-tree-frog-{480,800}.{avif,webp}` | Hyla arborea, rainette à doigts de cuivre | Hyla arborea, juv 2.jpg | Christian Fischer | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Hyla_arborea,_juv_2.jpg |
| `animals/strawberry-dart-frog-{480,800}.{avif,webp}` | Oophaga pumilio, grenouille de Dart | Oophaga pumilio 33426838.jpg | Lara Maleen Beckmann | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Oophaga_pumilio_33426838.jpg |
| `animals/praying-mantis-{480,800}.{avif,webp}` | Mantis religiosa, mante religieuse | European praying mantis (Mantis religiosa) green female Dobruja.jpg | Charles J. Sharp | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:European_praying_mantis_(Mantis_religiosa)_green_female_Dobruja.jpg |

## Fiches d'espèces — photos ajoutées le 2026-10-04, lot 10

Quinze photos de mammifères et d'oiseaux dont le taxon a été vérifié visuellement sur les pages de fichier Commons. Les variantes locales 480/800 px sont fournies en AVIF et WebP.

| Fichier(s) | Espèce représentée | Titre Commons | Auteur | Licence | Source |
| --- | --- | --- | --- | --- | --- |
| `animals/llama-{480,800}.{avif,webp}` | Lama glama, lama | Lama glama Laguna Colorada 2.jpg | kallerna | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Lama_glama_Laguna_Colorada_2.jpg |
| `animals/ring-tailed-lemur-{480,800}.{avif,webp}` | Lemur catta, maki catta | Lemur catta 001.jpg | Alex Dunkel ( Maky ) | CC BY 3.0 | https://commons.wikimedia.org/wiki/File:Lemur_catta_001.jpg |
| `animals/bennetts-wallaby-{480,800}.{avif,webp}` | Notamacropus rufogriseus, wallaby de Bennett | Macropus rufogriseus rufogriseus Juvenile 2.jpg | JJ Harrison | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Macropus_rufogriseus_rufogriseus_Juvenile_2.jpg |
| `animals/musk-ox-{480,800}.{avif,webp}` | Ovibos moschatus, bœuf musqué | Ovibos moschatus qtl3.jpg | Quartl | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Ovibos_moschatus_qtl3.jpg |
| `animals/bourkes-parakeet-{480,800}.{avif,webp}` | Neopsephotus bourkii, perruche de Bourke | Neophema bourkii 121274727.jpg | Kym Nicolson | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Neophema_bourkii_121274727.jpg |
| `animals/lavender-waxbill-{480,800}.{avif,webp}` | Estrilda caerulescens, astrild à pointe | Lavender Waxbill RWD.jpg | DickDaniels | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Lavender_Waxbill_RWD.jpg |
| `animals/japanese-bunting-{480,800}.{avif,webp}` | Emberiza cioides, bruant du Japon | Emberiza cioides male.JPG | Alpsdake | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Emberiza_cioides_male.JPG |
| `animals/diamond-dove-{480,800}.{avif,webp}` | Geopelia cuneata, colombe diamant | Geopelia cuneata -Pilbara, Western Australia, Australia-8 (1).jpg | Jim Bendon | CC BY-SA 2.0 | https://commons.wikimedia.org/wiki/File:Geopelia_cuneata_-Pilbara,_Western_Australia,_Australia-8_(1).jpg |
| `animals/mallard-{480,800}.{avif,webp}` | Anas platyrhynchos, canard colvert | Anas platyrhynchos (Male) on the ground.jpg | Commonists | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Anas_platyrhynchos_(Male)_on_the_ground.jpg |
| `animals/wood-duck-{480,800}.{avif,webp}` | Aix sponsa, canard carolin | Wood duck druid ridge cemetery 10.10.20 DSC 6035.jpg | lwolfartist | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:Wood_duck_druid_ridge_cemetery_10.10.20_DSC_6035.jpg |
| `animals/mute-swan-{480,800}.{avif,webp}` | Cygnus olor, cygne tuberculé | Mute Swan Emsworth2.JPG | Geni | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Mute_Swan_Emsworth2.JPG |
| `animals/toco-toucan-{480,800}.{avif,webp}` | Ramphastos toco, toucan toco | Toco Toucan (Ramphastos toco) - 48153967707.jpg | Bernard DUPONT | CC BY-SA 2.0 | https://commons.wikimedia.org/wiki/File:Toco_Toucan_(Ramphastos_toco)_-_48153967707.jpg |

## Fiches d'espèces — photos ajoutées le 2026-10-04, lot 11

Quinze photos supplémentaires d'espèces non illustrées jusqu'ici par une photo exacte. Les fichiers Commons, auteurs, licences et cadrages ont été contrôlés; les variantes locales 480/800 px sont disponibles en AVIF et WebP.

| Fichier(s) | Espèce représentée | Titre Commons | Auteur | Licence | Source |
| --- | --- | --- | --- | --- | --- |
| `animals/dendrobates-auratus-{480,800}.{avif,webp}` | Dendrobates auratus, dendrobate à ventre tacheté | Dendrobates auratus - Goldbaumsteiger 203695198.jpg | snail_hiker | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Dendrobates_auratus_-_Goldbaumsteiger_203695198.jpg |
| `animals/dendrobates-azureus-{480,800}.{avif,webp}` | Dendrobates azureus, dendrobate bleu | Dendrobates azureus qtl1.jpg | Quartl | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Dendrobates_azureus_qtl1.jpg |
| `animals/edible-frog-{480,800}.{avif,webp}` | Pelophylax kl. esculentus, grenouille verte | Edible frog (Pelophylax esculentus).jpg | Petar Milošević | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Edible_frog_(Pelophylax_esculentus).jpg |
| `animals/crested-newt-{480,800}.{avif,webp}` | Triturus cristatus, triton crêté | Kammmolchmaennchen.jpg | Rainer Theuer. | Domaine public | https://commons.wikimedia.org/wiki/File:Kammmolchmaennchen.jpg |
| `animals/alpine-newt-{480,800}.{avif,webp}` | Ichthyosaura alpestris, triton alpestre | Bergmolch Ichthyosaura alpestris.jpg | Holger Krisp | CC BY 3.0 | https://commons.wikimedia.org/wiki/File:Bergmolch_Ichthyosaura_alpestris.jpg |
| `animals/ameerega-trivittata-{480,800}.{avif,webp}` | Ameerega trivittata, grenouille venimeuse de l'Amazone | Ameerega trivittata 257603527.jpg | Kristof Zyskowski | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Ameerega_trivittata_257603527.jpg |
| `animals/sailfin-molly-{480,800}.{avif,webp}` | Poecilia latipinna, molly voile | Poecilia latipinna 170400954.jpg | Tia Offner | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Poecilia_latipinna_170400954.jpg |
| `animals/cockatoo-cichlid-{480,800}.{avif,webp}` | Apistogramma cacatuoides | Apistogramma cacatuoides.jpg | Redspider | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Apistogramma_cacatuoides.jpg |
| `animals/brown-snail-{480,800}.{avif,webp}` | Helix pomatia, escargot de Bourgogne | Helix pomatia 2026 G1.jpg | George Chernilevsky | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Helix_pomatia_2026_G1.jpg |
| `animals/agama-agama-{480,800}.{avif,webp}`, `agama-agama-1200.avif` | Agama agama, agame à tête rouge | Agama agama, observation 33809856 | Lennart Hudel | CC BY 4.0 | https://www.inaturalist.org/observations/33809856 |
| `animals/agapornis-personatus-{480,800}.{avif,webp}` | Agapornis personatus, inséparable masqué | Agapornis personatus, observation 134598892 | Brooke Smith | CC BY 4.0 | https://www.inaturalist.org/observations/134598892 |
| `animals/alligator-mississippiensis-{480,800}.{avif,webp}`, `alligator-mississippiensis-1200.avif` | Alligator mississippiensis, alligator d'Amérique | Alligator mississippiensis, observation 153748965 | Vicki Sanders | CC0 | https://www.inaturalist.org/observations/153748965 |
| `animals/amazona-aestiva-{480,800}.{avif,webp}`, `amazona-aestiva-1200.avif` | Amazona aestiva, amazone à front bleu | Amazona aestiva, observation 373889109 | Donald Davesne | CC BY 4.0 | https://www.inaturalist.org/observations/373889109 |
| `animals/anaxyrus-fowleri-{480,800}.{avif,webp}`, `anaxyrus-fowleri-1200.avif` | Anaxyrus fowleri, crapaud de Fowler | Anaxyrus fowleri, observation 11139507 | Dan Riley | CC BY 4.0 | https://www.inaturalist.org/observations/11139507 |
| `animals/ancistrus-cirrhosus-{480,800}.{avif,webp}`, `ancistrus-cirrhosus-1200.avif` | Ancistrus cirrhosus, ancistrus | Ancistrus cirrhosus, observation 79846093 | Federico Muñoz | CC0 | https://www.inaturalist.org/observations/79846093 |
| `animals/androctonus-australis-{480,800}.{avif,webp}`, `androctonus-australis-1200.avif` | Androctonus australis, scorpion à queue jaune | Androctonus australis, observation 344006349 | Slaven Kljucanin | CC BY 4.0 | https://www.inaturalist.org/observations/344006349 |
| `animals/anguis-fragilis-{480,800}.{avif,webp}`, `anguis-fragilis-1200.avif` | Anguis fragilis, orvet fragile | Anguis fragilis, observation 408957859 | Ewan Shilland | CC BY 4.0 | https://www.inaturalist.org/observations/408957859 |
| `animals/anolis-carolinensis-{480,800}.{avif,webp}`, `anolis-carolinensis-1200.avif` | Anolis carolinensis, anole vert | Anolis carolinensis, observation 4999519 | Leila Dasher | CC BY 4.0 | https://www.inaturalist.org/observations/4999519 |
| `animals/anser-anser-domesticus-{480,800}.{avif,webp}`, `anser-anser-domesticus-1200.avif` | Anser anser domesticus, oie domestique | Anser anser domesticus, observation 387608433 | Tristo | CC BY 4.0 | https://www.inaturalist.org/observations/387608433 |
| `animals/antilope-cervicapra-{480,800}.{avif,webp}`, `antilope-cervicapra-1200.avif` | Antilope cervicapra, antilope cervicapre | Antilope cervicapra, observation 264542835 | Biray Pinar | CC BY 4.0 | https://www.inaturalist.org/observations/264542835 |
| `animals/ara-ararauna-{480,800}.{avif,webp}`, `ara-ararauna-1200.avif` | Ara ararauna, ara ararauna | Ara ararauna, observation 255613998 | Francisco V. Bezerra Neto | CC BY-SA 4.0 | https://www.inaturalist.org/observations/255613998 |
| `animals/ara-militaris-{480,800}.{avif,webp}`, `ara-militaris-1200.avif` | Ara militaris, ara militaire | Ara militaris, observation 193335424 | Adam Jackson | CC0 | https://www.inaturalist.org/observations/193335424 |
| `animals/aratinga-solstitialis-{480,800}.{avif,webp}`, `aratinga-solstitialis-1200.avif` | Aratinga solstitialis, conure soleil | Aratinga solstitialis, observation 204734019 | Bruno Peixoto | CC BY 4.0 | https://www.inaturalist.org/observations/204734019 |
| `animals/arctictis-binturong-{480,800}.{avif,webp}`, `arctictis-binturong-1200.avif` | Arctictis binturong, binturong | Arctictis binturong, observation 338042225 | Foo Chuan Wei | CC BY-SA 4.0 | https://www.inaturalist.org/observations/338042225 |
| `animals/astrochelys-radiata-{480,800}.{avif,webp}`, `astrochelys-radiata-1200.avif` | Astrochelys radiata, tortue radiée | Astrochelys radiata, observation 109342529 | Dominik Maximilián Ramík | CC BY 4.0 | https://www.inaturalist.org/observations/109342529 |
| `animals/avicularia-avicularia-{480,800}.{avif,webp}` | Avicularia avicularia, tarentule à pattes roses | Avicularia avicularia, observation 109803472 | Guillaume Delaitre | CC BY 4.0 | https://www.inaturalist.org/observations/109803472 |
| `animals/betta-splendens-{480,800}.{avif,webp}`, `betta-splendens-1200.avif` | Betta splendens, poisson combattant (Betta) | Betta splendens, observation 274742927 | olmagon | CC BY 4.0 | https://www.inaturalist.org/observations/274742927 |
| `animals/blattella-germanica-{480,800}.{avif,webp}` | Blattella germanica, blatte domestique | Blattella germanica, observation 259235454 | 0959kedi | CC0 | https://www.inaturalist.org/observations/259235454 |
| `animals/boiga-irregularis-{480,800}.{avif,webp}`, `boiga-irregularis-1200.avif` | Boiga irregularis, boiga brune | Boiga irregularis, observation 342491973 | jaimshae | CC BY 4.0 | https://www.inaturalist.org/observations/342491973 |
| `animals/bombina-orientalis-{480,800}.{avif,webp}`, `bombina-orientalis-1200.avif` | Bombina orientalis, crapaud à ventre de feu | Bombina orientalis, observation 183185429 | Alexander A. Fomichev | CC BY 4.0 | https://www.inaturalist.org/observations/183185429 |
| `animals/bos-taurus-{480,800}.{avif,webp}`, `bos-taurus-1200.avif` | Bos taurus, vache miniature | Bos taurus, observation 247474705 | ahabo | CC BY 4.0 | https://www.inaturalist.org/observations/247474705 |
| `animals/brachypelma-auratum-{480,800}.{avif,webp}`, `brachypelma-auratum-1200.avif` | Brachypelma auratum, tarentule mexicaine à genoux oranges | Brachypelma auratum, observation 194167473 | Ángela Patricia Rojas Cortés | CC BY-SA 4.0 | https://www.inaturalist.org/observations/194167473 |
| `animals/buceros-rhinoceros-{480,800}.{avif,webp}`, `buceros-rhinoceros-1200.avif` | Buceros rhinoceros, calao | Buceros rhinoceros, observation 168672414 | Forest Botial-Jarvis | CC BY 4.0 | https://www.inaturalist.org/observations/168672414 |
| `animals/buthus-occitanus-{480,800}.{avif,webp}`, `buthus-occitanus-1200.avif` | Buthus occitanus, scorpion languedocien | Buthus occitanus, observation 166080704 | Ludivine Lamare | CC BY 4.0 | https://www.inaturalist.org/observations/166080704 |
| `animals/caiman-crocodilus-{480,800}.{avif,webp}`, `caiman-crocodilus-1200.avif` | Caiman crocodilus, caïman à lunettes | Caiman crocodilus, observation 255990664 | Fernando Bondan | CC BY 4.0 | https://www.inaturalist.org/observations/255990664 |
| `animals/capra-aegagrus-hircus-{480,800}.{avif,webp}` | Capra aegagrus hircus, chèvre naine | Capra aegagrus hircus, observation 32631660 | Julien Lepage | CC BY 4.0 | https://www.inaturalist.org/observations/32631660 |
| `animals/carausius-morosus-{480,800}.{avif,webp}`, `carausius-morosus-1200.avif` | Carausius morosus, phasme bâton | Carausius morosus, observation 7542244 | Tanja Milotić | CC0 | https://www.inaturalist.org/observations/7542244 |
| `animals/cardinalis-cardinalis-{480,800}.{avif,webp}`, `cardinalis-cardinalis-1200.avif` | Cardinalis cardinalis, cardinal rouge | Cardinalis cardinalis, observation 353314497 | MarvalPhotography19 | CC BY 4.0 | https://www.inaturalist.org/observations/353314497 |
| `animals/cavia-porcellus-{480,800}.{avif,webp}`, `cavia-porcellus-1200.avif` | Cavia porcellus, cochon d'Inde | Cavia porcellus, observation 53079726 | Nico Hernandez | CC BY 4.0 | https://www.inaturalist.org/observations/53079726 |
| `animals/centrochelys-sulcata-{480,800}.{avif,webp}`, `centrochelys-sulcata-1200.avif` | Centrochelys sulcata, tortue sulcata | Centrochelys sulcata, observation 128860937 | ONG SOS Biodiversity | CC BY 4.0 | https://www.inaturalist.org/observations/128860937 |
| `animals/ceratophrys-cranwelli-{480,800}.{avif,webp}`, `ceratophrys-cranwelli-1200.avif` | Ceratophrys cranwelli, grenouille cornue de Cranwell | Ceratophrys cranwelli, observation 384423254 | Reuber Brandão | CC BY 4.0 | https://www.inaturalist.org/observations/384423254 |
| `animals/cervus-nippon-{480,800}.{avif,webp}`, `cervus-nippon-1200.avif` | Cervus nippon, cerf sika | Cervus nippon, observation 388407018 | Hawk T. | CC BY 4.0 | https://www.inaturalist.org/observations/388407018 |
| `animals/chelodina-longicollis-{480,800}.{avif,webp}`, `chelodina-longicollis-1200.avif` | Chelodina longicollis, tortue à cou serpent | Chelodina longicollis, observation 218049937 | ian_mcallan | CC BY 4.0 | https://www.inaturalist.org/observations/218049937 |
| `animals/chelonoidis-nigra-{480,800}.{avif,webp}`, `chelonoidis-nigra-1200.avif` | Chelonoidis nigra, tortue géante des Galapagos | Chelonoidis nigra, observation 20268417 | Carrie Seltzer | CC BY 4.0 | https://www.inaturalist.org/observations/20268417 |
| `animals/chlamydosaurus-kingii-{480,800}.{avif,webp}`, `chlamydosaurus-kingii-1200.avif` | Chlamydosaurus kingii, lézard à collerette | Chlamydosaurus kingii, observation 267987978 | arthur296 | CC0 | https://www.inaturalist.org/observations/267987978 |
| `animals/chrysolophus-amherstiae-{480,800}.{avif,webp}`, `chrysolophus-amherstiae-1200.avif` | Chrysolophus amherstiae, faisan de Lady Amherst | Chrysolophus amherstiae, observation 269098242 | Sunny Joseph | CC BY 4.0 | https://www.inaturalist.org/observations/269098242 |
| `animals/coenobita-clypeatus-{480,800}.{avif,webp}`, `coenobita-clypeatus-1200.avif` | Coenobita clypeatus, bernard-l'ermite terrestre | Coenobita clypeatus, observation 36242566 | Jacek Pietruszewski | CC BY 4.0 | https://www.inaturalist.org/observations/36242566 |
| `animals/columba-livia-domestica-{480,800}.{avif,webp}`, `columba-livia-domestica-1200.avif` | Columba livia domestica, pigeon domestique | Columba livia domestica, observation 361462090 | Christian Kahle | CC0 | https://www.inaturalist.org/observations/361462090 |
| `animals/coronella-girondica-{480,800}.{avif,webp}`, `coronella-girondica-1200.avif` | Coronella girondica, coronelle girondine | Coronella girondica, observation 287125200 | milan kořínek | CC BY 4.0 | https://www.inaturalist.org/observations/287125200 |
| `animals/correlophus-ciliatus-{480,800}.{avif,webp}`, `correlophus-ciliatus-1200.avif` | Correlophus ciliatus, gecko à crête | Correlophus ciliatus, observation 21702660 | Lennart Hudel | CC BY 4.0 | https://www.inaturalist.org/observations/21702660 |
| `animals/corvus-corax-{480,800}.{avif,webp}`, `corvus-corax-1200.avif` | Corvus corax, corbeau familier | Corvus corax, observation 329664499 | kendalloei | CC BY 4.0 | https://www.inaturalist.org/observations/329664499 |
| `animals/coturnix-japonica-{480,800}.{avif,webp}` | Coturnix japonica, caille du Japon | Coturnix japonica, observation 74698439 | Stari Plativky | CC0 | https://www.inaturalist.org/observations/74698439 |
| `animals/cryptoblepharus-virgatus-{480,800}.{avif,webp}`, `cryptoblepharus-virgatus-1200.avif` | Cryptoblepharus virgatus, scinque à cou rouge | Cryptoblepharus virgatus, observation 1577024 | Lek Khauv | CC BY 4.0 | https://www.inaturalist.org/observations/1577024 |
| `animals/cryptoprocta-ferox-{480,800}.{avif,webp}`, `cryptoprocta-ferox-1200.avif` | Cryptoprocta ferox, fossa | Cryptoprocta ferox, observation 38953258 | Lennart Hudel | CC BY 4.0 | https://www.inaturalist.org/observations/38953258 |
| `animals/cuniculus-paca-{480,800}.{avif,webp}`, `cuniculus-paca-1200.avif` | Cuniculus paca, paca | Cuniculus paca, observation 230880048 | Lindolfo Souto | CC BY 4.0 | https://www.inaturalist.org/observations/230880048 |
| `animals/cyprinus-rubrofuscus-{480,800}.{avif,webp}`, `cyprinus-rubrofuscus-1200.avif` | Cyprinus rubrofuscus, koi | Cyprinus rubrofuscus, observation 417891821 | Jake B | CC0 | https://www.inaturalist.org/observations/417891821 |
| `animals/cyriopagopus-lividus-{480,800}.{avif,webp}`, `cyriopagopus-lividus-1200.avif` | Cyriopagopus lividus, tarentule de Cobalt | Cyriopagopus lividus, observation 219059638 | Ian Dugdale | CC BY 4.0 | https://www.inaturalist.org/observations/219059638 |
| `animals/dama-dama-{480,800}.{avif,webp}`, `dama-dama-1200.avif` | Dama dama, daim | Dama dama, observation 154875035 | Tina Ellegaard Poulsen | CC BY 4.0 | https://www.inaturalist.org/observations/154875035 |
| `animals/danio-rerio-{480,800}.{avif,webp}` | Danio rerio, danio zébré | Danio rerio, observation 134552065 | Cyril Beguet | CC BY 4.0 | https://www.inaturalist.org/observations/134552065 |
| `animals/dendrobates-tinctorius-{480,800}.{avif,webp}`, `dendrobates-tinctorius-1200.avif` | Dendrobates tinctorius, dendrobate à tapirer | Dendrobates tinctorius, observation 67676915 | Yves Bas | CC BY 4.0 | https://www.inaturalist.org/observations/67676915 |
| `animals/diopsittaca-nobilis-{480,800}.{avif,webp}`, `diopsittaca-nobilis-1200.avif` | Diopsittaca nobilis, ara noble | Diopsittaca nobilis, observation 311537226 | Miguel | CC BY-SA 4.0 | https://www.inaturalist.org/observations/311537226 |
| `animals/emys-orbicularis-{480,800}.{avif,webp}`, `emys-orbicularis-1200.avif` | Emys orbicularis, tortue palustre | Emys orbicularis, observation 120293442 | Александр Богачёв | CC BY 4.0 | https://www.inaturalist.org/observations/120293442 |
| `animals/epicrates-cenchria-{480,800}.{avif,webp}`, `epicrates-cenchria-1200.avif` | Epicrates cenchria, boa arc-en-ciel | Epicrates cenchria, observation 95441371 | Vincent A. Vos | CC BY 4.0 | https://www.inaturalist.org/observations/95441371 |
| `animals/equus-caballus-{480,800}.{avif,webp}`, `equus-caballus-1200.avif` | Equus caballus, cheval domestique | Equus caballus, observation 61858839 | John Krampl | CC BY 4.0 | https://www.inaturalist.org/observations/61858839 |
| `animals/eryx-johnii-{480,800}.{avif,webp}`, `eryx-johnii-1200.avif` | Eryx johnii, serpent des sables | Eryx johnii, observation 74345414 | Viral joshi | CC BY 4.0 | https://www.inaturalist.org/observations/74345414 |
| `animals/eublepharis-macularius-{480,800}.{avif,webp}`, `eublepharis-macularius-1200.avif` | Eublepharis macularius, gecko léopard | Eublepharis macularius, observation 416426448 | Viktor Strenada | CC BY 4.0 | https://www.inaturalist.org/observations/416426448 |
| `animals/eumeces-schneideri-{480,800}.{avif,webp}`, `eumeces-schneideri-1200.avif` | Eumeces schneideri, scinque de Schneider | Eumeces schneideri, observation 160758607 | Ульяна Лалак | CC BY 4.0 | https://www.inaturalist.org/observations/160758607 |
| `animals/euscorpius-italicus-{480,800}.{avif,webp}`, `euscorpius-italicus-1200.avif` | Euscorpius italicus, scorpion à griffes fines | Euscorpius italicus, observation 180245900 | Dmitry Ivanov | CC BY 4.0 | https://www.inaturalist.org/observations/180245900 |
| `animals/felis-chaus-{480,800}.{avif,webp}`, `felis-chaus-1200.avif` | Felis chaus, chaus | Felis chaus, observation 232891836 | Sunny Joseph | CC BY 4.0 | https://www.inaturalist.org/observations/232891836 |
| `animals/furcifer-pardalis-{480,800}.{avif,webp}`, `furcifer-pardalis-1200.avif` | Furcifer pardalis, caméléon panthère | Furcifer pardalis, observation 146254339 | Piotr Lukasik | CC BY 4.0 | https://www.inaturalist.org/observations/146254339 |
| `animals/galago-senegalensis-{480,800}.{avif,webp}`, `galago-senegalensis-1200.avif` | Galago senegalensis, galago | Galago senegalensis, observation 238722654 | Sunny Zhang 张迎新 | CC0 | https://www.inaturalist.org/observations/238722654 |
| `animals/gallus-gallus-domesticus-{480,800}.{avif,webp}`, `gallus-gallus-domesticus-1200.avif` | Gallus gallus domesticus, poule domestique | Gallus gallus domesticus, observation 153181279 | Ricard Busquets Reverte | CC BY 4.0 | https://www.inaturalist.org/observations/153181279 |
| `animals/gekko-gecko-{480,800}.{avif,webp}`, `gekko-gecko-1200.avif` | Gekko gecko, gecko tokay | Gekko gecko, observation 337944345 | Kseniia Marianna Prondzynska | CC BY 4.0 | https://www.inaturalist.org/observations/337944345 |
| `animals/geochelone-elegans-{480,800}.{avif,webp}`, `geochelone-elegans-1200.avif` | Geochelone elegans, tortue étoilée | Geochelone elegans, observation 77858783 | Hopeland | CC BY 4.0 | https://www.inaturalist.org/observations/77858783 |
| `animals/gnathonemus-petersii-{480,800}.{avif,webp}`, `gnathonemus-petersii-1200.avif` | Gnathonemus petersii, poisson éléphant | Gnathonemus petersii, observation 236319217 | Matthew Inabinett | CC BY 4.0 | https://www.inaturalist.org/observations/236319217 |
| `animals/grammostola-rosea-{480,800}.{avif,webp}`, `grammostola-rosea-1200.avif` | Grammostola rosea, mygale rose | Grammostola rosea, observation 39245363 | Asiel Olivares | CC BY 4.0 | https://www.inaturalist.org/observations/39245363 |
| `animals/graptemys-geographica-{480,800}.{avif,webp}`, `graptemys-geographica-1200.avif` | Graptemys geographica, tortue map | Graptemys geographica, observation 236382885 | Donald Davesne | CC BY 4.0 | https://www.inaturalist.org/observations/236382885 |
| `animals/hyalinobatrachium-valerioi-{480,800}.{avif,webp}`, `hyalinobatrachium-valerioi-1200.avif` | Hyalinobatrachium valerioi, grenouille de Verre | Hyalinobatrachium valerioi, observation 311686078 | Cricket Raspet | CC BY 4.0 | https://www.inaturalist.org/observations/311686078 |
| `animals/hymenopus-coronatus-{480,800}.{avif,webp}`, `hymenopus-coronatus-1200.avif` | Hymenopus coronatus, mante orchidée | Hymenopus coronatus, observation 175334011 | Cheongweei Gan | CC BY 4.0 | https://www.inaturalist.org/observations/175334011 |
| `animals/hynobius-formosanus-{480,800}.{avif,webp}`, `hynobius-formosanus-1200.avif` | Hynobius formosanus, salamandre de Taiwan | Hynobius formosanus, observation 227475631 | Cynthia Su | CC BY 4.0 | https://www.inaturalist.org/observations/227475631 |
| `animals/hyphessobrycon-anisitsi-{480,800}.{avif,webp}`, `hyphessobrycon-anisitsi-1200.avif` | Hyphessobrycon anisitsi, tétras de Buenos Aires | Hyphessobrycon anisitsi, observation 37759687 | Pablo H Capovilla | CC BY 4.0 | https://www.inaturalist.org/observations/37759687 |
| `animals/iguana-delicatissima-{480,800}.{avif,webp}`, `iguana-delicatissima-1200.avif` | Iguana delicatissima, iguane des Petites Antilles | Iguana delicatissima, observation 202537994 | Steven Whitebread | CC BY 4.0 | https://www.inaturalist.org/observations/202537994 |
| `animals/iguana-iguana-{480,800}.{avif,webp}`, `iguana-iguana-1200.avif` | Iguana iguana, iguane vert | Iguana iguana, observation 40193123 | Seig | CC BY 4.0 | https://www.inaturalist.org/observations/40193123 |
| `animals/kryptopterus-vitreolus-{480,800}.{avif,webp}`, `kryptopterus-vitreolus-1200.avif` | Kryptopterus vitreolus, poisson-chat de verre | Kryptopterus vitreolus, observation 176679035 | Kaden Slone | CC BY 4.0 | https://www.inaturalist.org/observations/176679035 |
| `animals/lampropeltis-californiae-{480,800}.{avif,webp}`, `lampropeltis-californiae-1200.avif` | Lampropeltis californiae, serpent roi de Californie | Lampropeltis californiae, observation 167236364 | MarvalPhotography19 | CC BY 4.0 | https://www.inaturalist.org/observations/167236364 |
| `animals/lampropeltis-getula-{480,800}.{avif,webp}`, `lampropeltis-getula-1200.avif` | Lampropeltis getula, couleuvre royale | Lampropeltis getula, observation 346711606 | Matthew Lumsden | CC BY 4.0 | https://www.inaturalist.org/observations/346711606 |
| `animals/lasiodora-parahybana-{480,800}.{avif,webp}`, `lasiodora-parahybana-1200.avif` | Lasiodora parahybana, tarentule saumonée | Lasiodora parahybana, observation 70227061 | Helio Lourencini | CC BY 4.0 | https://www.inaturalist.org/observations/70227061 |
| `animals/leiothrix-lutea-{480,800}.{avif,webp}` | Leiothrix lutea, rossignol du Japon | Leiothrix lutea, observation 71392263 | Abby Darrah | CC BY 4.0 | https://www.inaturalist.org/observations/71392263 |
| `animals/leopardus-geoffroyi-{480,800}.{avif,webp}`, `leopardus-geoffroyi-1200.avif` | Leopardus geoffroyi, chat de Geoffroy | Leopardus geoffroyi, observation 291656846 | Luciano Massa | CC BY 4.0 | https://www.inaturalist.org/observations/291656846 |
| `animals/lonchura-oryzivora-{480,800}.{avif,webp}`, `lonchura-oryzivora-1200.avif` | Lonchura oryzivora, padda de Java | Lonchura oryzivora, observation 201034128 | Julie Mount | CC0 | https://www.inaturalist.org/observations/201034128 |
| `animals/lonchura-punctulata-{480,800}.{avif,webp}`, `lonchura-punctulata-1200.avif` | Lonchura punctulata, capucin damier | Lonchura punctulata, observation 263712060 | Dan Vickers | CC BY 4.0 | https://www.inaturalist.org/observations/263712060 |
| `animals/lonchura-striata-domestica-{480,800}.{avif,webp}`, `lonchura-striata-domestica-1200.avif` | Lonchura striata domestica, moineau du Japon | Lonchura striata domestica, observation 31520769 | Richard Stovall | CC BY 4.0 | https://www.inaturalist.org/observations/31520769 |
| `animals/malayopython-reticulatus-{480,800}.{avif,webp}`, `malayopython-reticulatus-1200.avif` | Malayopython reticulatus, python réticulé | Malayopython reticulatus, observation 135372851 | John Witton | CC BY 4.0 | https://www.inaturalist.org/observations/135372851 |
| `animals/meleagris-gallopavo-{480,800}.{avif,webp}`, `meleagris-gallopavo-1200.avif` | Meleagris gallopavo, dinde domestique | Meleagris gallopavo, observation 18967374 | Adrianh M. Orozco | CC BY 4.0 | https://www.inaturalist.org/observations/18967374 |
| `animals/monodelphis-domestica-{480,800}.{avif,webp}`, `monodelphis-domestica-1200.avif` | Monodelphis domestica, opossum pygmée | Monodelphis domestica 175946692.jpg | Célio Moura Neto | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Monodelphis_domestica_175946692.jpg |
| `animals/morelia-spilota-{480,800}.{avif,webp}`, `morelia-spilota-1200.avif` | Morelia spilota, python tapis | Morelia spilota, observation 301519930 | Connor Margetts | CC0 | https://www.inaturalist.org/observations/301519930 |
| `animals/morelia-viridis-{480,800}.{avif,webp}`, `morelia-viridis-1200.avif` | Morelia viridis, python vert | Morelia viridis, observation 315687106 | Alexander A. Fomichev | CC BY 4.0 | https://www.inaturalist.org/observations/315687106 |
| `animals/mus-musculus-{480,800}.{avif,webp}` | Mus musculus, souris grise | Mus musculus, observation 130228190 | Dave Boyle | CC0 | https://www.inaturalist.org/observations/130228190 |
| `animals/myiopsitta-monachus-{480,800}.{avif,webp}`, `myiopsitta-monachus-1200.avif` | Myiopsitta monachus, conure veuve | Myiopsitta monachus, observation 155673833 | Dario Taraborelli | CC0 | https://www.inaturalist.org/observations/155673833 |
| `animals/neophema-elegans-{480,800}.{avif,webp}`, `neophema-elegans-1200.avif` | Neophema elegans, perruche élégante | Neophema elegans, observation 180241700 | David Gobbett | CC BY 4.0 | https://www.inaturalist.org/observations/180241700 |
| `animals/neophema-pulchella-{480,800}.{avif,webp}`, `neophema-pulchella-1200.avif` | Neophema pulchella, perruche turquoisine | Neophema pulchella, observation 61845818 | Greg Tasney | CC BY-SA 4.0 | https://www.inaturalist.org/observations/61845818 |
| `animals/opheodrys-aestivus-{480,800}.{avif,webp}`, `opheodrys-aestivus-1200.avif` | Opheodrys aestivus, couleuvre verte | Opheodrys aestivus, observation 133144478 | hr_dragonfly | CC BY 4.0 | https://www.inaturalist.org/observations/133144478 |
| `animals/osteolaemus-tetraspis-{480,800}.{avif,webp}`, `osteolaemus-tetraspis-1200.avif` | Osteolaemus tetraspis, crocodile nain | Osteolaemus tetraspis, observation 343420679 | Matthew Inabinett | CC BY 4.0 | https://www.inaturalist.org/observations/343420679 |
| `animals/panaque-nigrolineatus-{480,800}.{avif,webp}`, `panaque-nigrolineatus-1200.avif` | Panaque nigrolineatus, pleco royal | Panaque nigrolineatus, observation 132999038 | Matt Schultz | CC0 | https://www.inaturalist.org/observations/132999038 |
| `animals/pandinus-imperator-{480,800}.{avif,webp}`, `pandinus-imperator-1200.avif` | Pandinus imperator, scorpion empereur | Pandinus imperator, observation 45076780 | Fábio Olmos | CC BY 4.0 | https://www.inaturalist.org/observations/45076780 |
| `animals/pantherophis-emoryi-{480,800}.{avif,webp}`, `pantherophis-emoryi-1200.avif` | Pantherophis emoryi, pantherophis emoryi | Pantherophis emoryi, observation 358801883 | Brad Banner | CC BY 4.0 | https://www.inaturalist.org/observations/358801883 |
| `animals/pantherophis-obsoletus-{480,800}.{avif,webp}`, `pantherophis-obsoletus-1200.avif` | Pantherophis obsoletus, couleuvre ratière | Pantherophis obsoletus, observation 1466895 | Sam Kieschnick | CC BY 4.0 | https://www.inaturalist.org/observations/1466895 |
| `animals/phodopus-roborovskii-{480,800}.{avif,webp}`, `phodopus-roborovskii-1200.avif` | Phodopus roborovskii, hamster Roborovski | Phodopus roborovskii, observation 384736901 | Tom Field | CC BY 4.0 | https://www.inaturalist.org/observations/384736901 |
| `animals/phodopus-sungorus-{480,800}.{avif,webp}`, `phodopus-sungorus-1200.avif` | Phodopus sungorus, hamster russe | Phodopus sungorus, observation 20729217 | Вячеслав Юсупов | CC BY 4.0 | https://www.inaturalist.org/observations/20729217 |
| `animals/podarcis-muralis-{480,800}.{avif,webp}`, `podarcis-muralis-1200.avif` | Podarcis muralis, lézard des murailles | Podarcis muralis, observation 93139618 | Margherita Ferraiuolo | CC0 | https://www.inaturalist.org/observations/93139618 |
| `animals/poecilia-sphenops-{480,800}.{avif,webp}`, `poecilia-sphenops-1200.avif` | Poecilia sphenops, molly noire | Poecilia sphenops, observation 183286937 | Igor Balashov | CC BY 4.0 | https://www.inaturalist.org/observations/183286937 |
| `animals/pogona-vitticeps-{480,800}.{avif,webp}`, `pogona-vitticeps-1200.avif` | Pogona vitticeps, agame barbu | Pogona vitticeps, observation 5029944 | Donald Hobern | CC BY 4.0 | https://www.inaturalist.org/observations/5029944 |
| `animals/poicephalus-meyeri-{480,800}.{avif,webp}`, `poicephalus-meyeri-1200.avif` | Poicephalus meyeri, perroquet de Meyer | Poicephalus meyeri, observation 314647257 | Paulo Caseirito | CC0 | https://www.inaturalist.org/observations/314647257 |
| `animals/porcellio-laevis-{480,800}.{avif,webp}`, `porcellio-laevis-1200.avif` | Porcellio laevis, cloporte géant | Porcellio laevis, observation 283124446 | Cecile Roux | CC BY-SA 4.0 | https://www.inaturalist.org/observations/283124446 |
| `animals/prionailurus-viverrinus-{480,800}.{avif,webp}` | Prionailurus viverrinus, chat pêcheur | Prionailurus viverrinus, observation 26354948 | CK2AZ | CC BY 4.0 | https://www.inaturalist.org/observations/26354948 |
| `animals/psittacula-cyanocephala-{480,800}.{avif,webp}`, `psittacula-cyanocephala-1200.avif` | Psittacula cyanocephala, perroquet à tête de prune | Psittacula cyanocephala, observation 263975597 | Mathieu Soetens | CC BY 4.0 | https://www.inaturalist.org/observations/263975597 |
| `animals/psittacula-krameri-{480,800}.{avif,webp}`, `psittacula-krameri-1200.avif` | Psittacula krameri, perruche à collier | Psittacula krameri, observation 145764721 | Paul Hoekman | CC BY 4.0 | https://www.inaturalist.org/observations/145764721 |
| `animals/python-bivittatus-{480,800}.{avif,webp}`, `python-bivittatus-1200.avif` | Python bivittatus, python molure | Python bivittatus, observation 115186699 | Adam Cushen | CC BY 4.0 | https://www.inaturalist.org/observations/115186699 |
| `animals/python-sebae-{480,800}.{avif,webp}`, `python-sebae-1200.avif` | Python sebae, python de Seba | Python sebae, observation 62068928 | Lucy Keith-Diagne | CC BY 4.0 | https://www.inaturalist.org/observations/62068928 |
| `animals/rhacodactylus-leachianus-{480,800}.{avif,webp}`, `rhacodactylus-leachianus-1200.avif` | Rhacodactylus leachianus, gecko géant de Nouvelle-Calédonie | Rhacodactylus leachianus, observation 21705814 | Lennart Hudel | CC BY 4.0 | https://www.inaturalist.org/observations/21705814 |
| `animals/rhacophorus-maximus-{480,800}.{avif,webp}`, `rhacophorus-maximus-1200.avif` | Rhacophorus maximus, grenouille arboricole géante | Rhacophorus maximus, observation 318013873 | Jigu | CC BY 4.0 | https://www.inaturalist.org/observations/318013873 |
| `animals/rhinella-marina-{480,800}.{avif,webp}`, `rhinella-marina-1200.avif` | Rhinella marina, crapaud buffle | Rhinella marina, observation 333509742 | Ryan van Huyssteen | CC BY 4.0 | https://www.inaturalist.org/observations/333509742 |
| `animals/saguinus-oedipus-{480,800}.{avif,webp}`, `saguinus-oedipus-1200.avif` | Saguinus oedipus, tamarin | Saguinus oedipus, observation 194111048 | Madeleine Claire | CC BY 4.0 | https://www.inaturalist.org/observations/194111048 |
| `animals/salvator-merianae-{480,800}.{avif,webp}`, `salvator-merianae-1200.avif` | Salvator merianae, téju noir et blanc | Salvator merianae, observation 277860167 | Diogo Luiz | CC BY 4.0 | https://www.inaturalist.org/observations/277860167 |
| `animals/salvator-rufescens-{480,800}.{avif,webp}`, `salvator-rufescens-1200.avif` | Salvator rufescens, téju rouge | Salvator rufescens, observation 21025702 | Hugo Hulsberg | CC0 | https://www.inaturalist.org/observations/21025702 |
| `animals/sternotherus-odoratus-{480,800}.{avif,webp}`, `sternotherus-odoratus-1200.avif` | Sternotherus odoratus, tortue musquée | Sternotherus odoratus, observation 94521083 | Kevin Barnes | CC0 | https://www.inaturalist.org/observations/94521083 |
| `animals/stigmochelys-pardalis-{480,800}.{avif,webp}`, `stigmochelys-pardalis-1200.avif` | Stigmochelys pardalis, tortue léopard | Stigmochelys pardalis, observation 192205265 | Henry de Lange | CC BY 4.0 | https://www.inaturalist.org/observations/192205265 |
| `animals/streptopelia-risoria-{480,800}.{avif,webp}`, `streptopelia-risoria-1200.avif` | Streptopelia risoria, tourterelle domestique | Streptopelia risoria, observation 185105283 | Joshua S. Martin | CC0 | https://www.inaturalist.org/observations/185105283 |
| `animals/struthio-camelus-{480,800}.{avif,webp}`, `struthio-camelus-1200.avif` | Struthio camelus, autruche | Struthio camelus, observation 112650969 | Jan Ebr &amp; Ivana Ebrová | CC BY 4.0 | https://www.inaturalist.org/observations/112650969 |
| `animals/sus-scrofa-domesticus-{480,800}.{avif,webp}`, `sus-scrofa-domesticus-1200.avif` | Sus scrofa domesticus, cochon nain | Sus scrofa domesticus, observation 89973473 | Adam Kranz | CC0 | https://www.inaturalist.org/observations/89973473 |
| `animals/tamias-sibiricus-{480,800}.{avif,webp}`, `tamias-sibiricus-1200.avif` | Tamias sibiricus, écureuil de Corée | Tamias sibiricus, observation 242151731 | Bob | CC BY 4.0 | https://www.inaturalist.org/observations/242151731 |
| `animals/tarsius-syrichta-{480,800}.{avif,webp}`, `tarsius-syrichta-1200.avif` | Tarsius syrichta, tarsier | Tarsius syrichta, observation 265391192 | Ioannis Magouras | CC BY 4.0 | https://www.inaturalist.org/observations/265391192 |
| `animals/telmatobius-culeus-{480,800}.{avif,webp}`, `telmatobius-culeus-1200.avif` | Telmatobius culeus, grenouille du lac Titicaca | Telmatobius culeus, observation 224651209 | Matthew Inabinett | CC BY 4.0 | https://www.inaturalist.org/observations/224651209 |
| `animals/theraphosa-blondi-{480,800}.{avif,webp}`, `theraphosa-blondi-1200.avif` | Theraphosa blondi, tarentule Goliath | Theraphosa blondi, observation 287530627 | Théalie Dhellemmes | CC BY-SA 4.0 | https://www.inaturalist.org/observations/287530627 |
| `animals/tiliqua-scincoides-{480,800}.{avif,webp}`, `tiliqua-scincoides-1200.avif` | Tiliqua scincoides, scinque à langue bleue | Tiliqua scincoides, observation 220132907 | Sockrosma | CC BY 4.0 | https://www.inaturalist.org/observations/220132907 |
| `animals/trachemys-scripta-elegans-{480,800}.{avif,webp}`, `trachemys-scripta-elegans-1200.avif` | Trachemys scripta elegans, tortue à oreilles rouges | Trachemys scripta elegans, observation 73968070 | Glenn Berry | CC0 | https://www.inaturalist.org/observations/73968070 |
| `animals/trichogaster-trichopterus-{480,800}.{avif,webp}`, `trichogaster-trichopterus-1200.avif` | Trichogaster trichopterus, gourami bleu | Trichogaster trichopterus, observation 103675358 | Ong Jyh Seng | CC BY-SA 4.0 | https://www.inaturalist.org/observations/103675358 |
| `animals/trichopodus-leerii-{480,800}.{avif,webp}`, `trichopodus-leerii-1200.avif` | Trichopodus leerii, gourami perlé | Trichopodus leerii, observation 414386695 | freefri_ | CC BY 4.0 | https://www.inaturalist.org/observations/414386695 |
| `animals/triturus-marmoratus-{480,800}.{avif,webp}`, `triturus-marmoratus-1200.avif` | Triturus marmoratus, triton marbré | Triturus marmoratus, observation 183958768 | Diego González Dopico | CC BY 4.0 | https://www.inaturalist.org/observations/183958768 |
| `animals/varanus-gilleni-{480,800}.{avif,webp}`, `varanus-gilleni-1200.avif` | Varanus gilleni, varan de Gillen | Varanus gilleni, observation 373170607 | wilmotsenaratne | CC0 | https://www.inaturalist.org/observations/373170607 |
| `animals/varanus-komodoensis-{480,800}.{avif,webp}`, `varanus-komodoensis-1200.avif` | Varanus komodoensis, varan de Komodo | Varanus komodoensis, observation 333369842 | rjtizard | CC BY 4.0 | https://www.inaturalist.org/observations/333369842 |
| `animals/varanus-niloticus-{480,800}.{avif,webp}`, `varanus-niloticus-1200.avif` | Varanus niloticus, varan du Nil | Varanus niloticus, observation 354550408 | Kelly Abram | CC0 | https://www.inaturalist.org/observations/354550408 |
| `animals/varanus-salvator-{480,800}.{avif,webp}`, `varanus-salvator-1200.avif` | Varanus salvator, varan d'eau | Varanus salvator, observation 68685284 | Jean-Paul Boerekamps | CC0 | https://www.inaturalist.org/observations/68685284 |
| `animals/xenopus-laevis-{480,800}.{avif,webp}`, `xenopus-laevis-1200.avif` | Xenopus laevis, xénope lisse | Xenopus laevis, observation 65903598 | Marius Burger | CC0 | https://www.inaturalist.org/observations/65903598 |
| `animals/xiphophorus-hellerii-{480,800}.{avif,webp}`, `xiphophorus-hellerii-1200.avif` | Xiphophorus hellerii, xipho | Xiphophorus hellerii, observation 183286970 | Igor Balashov | CC BY 4.0 | https://www.inaturalist.org/observations/183286970 |
| `animals/xiphophorus-maculatus-{480,800}.{avif,webp}`, `xiphophorus-maculatus-1200.avif` | Xiphophorus maculatus, platy | Xiphophorus maculatus, observation 139367034 | Jesse de Vries | CC BY 4.0 | https://www.inaturalist.org/observations/139367034 |
