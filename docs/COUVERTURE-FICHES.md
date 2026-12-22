# Couverture des fiches espèces

> Tableau écrit par `backend/prisma/species-coverage.ts` d’après la base. Ne pas modifier à la main :
> relancer `npx ts-node prisma/species-coverage.ts` depuis `backend/`.

Une section compte si elle a au moins une source. La santé n’est pas demandée aux animaux sauvages :
leur fiche décrit la nature, pas des soins. Les races ne sont pas comptées, elles reprennent leur espèce.

| Groupe | Espèces | Complètes | Partielles | Vides | Avec photo |
|---|---:|---:|---:|---:|---:|
| Mammifères | 66 | 66 | 0 | 0 | 54 |
| Oiseaux | 57 | 57 | 0 | 0 | 42 |
| Reptiles | 70 | 68 | 2 | 0 | 32 |
| Amphibiens | 30 | 28 | 2 | 0 | 25 |
| Poissons | 48 | 48 | 0 | 0 | 45 |
| Insectes et autres invertébrés | 13 | 13 | 0 | 0 | 12 |
| Arachnides | 12 | 12 | 0 | 0 | 8 |
| Total | 296 | 292 | 4 | 0 | 218 |

## Ce qui manque

| Espèce | Sections absentes | Pourquoi |
|---|---|---|
| Salamandre de Taiwan (*Hynobius formosanus*) | alimentation, comportement | Les pages sérieuses trouvées demandent une vérification humaine ; aucune n’a pu être lue. |
| Triton crêté (*Triturus cristatus*) | comportement | Aucune source ne dit si l’espèce vit seule ou en groupe, et la base exige cette réponse. |
| Iguane des Îles Fiji (*Brachylophus vitiensis*) | comportement | Aucune source ne dit si l’espèce vit seule ou en groupe, et la base exige cette réponse. |
| Scinque à cou rouge (*Cryptoblepharus virgatus*) | alimentation, comportement | Aucune page sérieuse sur cette espèce : celles trouvées portent sur un scinque voisin. |

## Espèces sans photo

Agame à tête rouge (*Agama agama*), Alligator d'Amérique (*Alligator mississippiensis*), Antilope cervicapre (*Antilope cervicapra*), Autruche (*Struthio camelus*), Blatte domestique (*Blattella germanica*), Boa arc-en-ciel (*Epicrates cenchria*), Boa de l'île Ronde (*Casarea dussumieri*), Boiga brune (*Boiga irregularis*), Caïman à lunettes (*Caiman crocodilus*), Calao (*Buceros rhinoceros*), Capucin damier (*Lonchura punctulata*), Chat de Geoffroy (*Leopardus geoffroyi*), Chat pêcheur (*Prionailurus viverrinus*), Chaus (*Felis chaus*), Chèvre naine (*Capra aegagrus hircus*), Cochon nain (*Sus scrofa domesticus*), Conure veuve (*Myiopsitta monachus*), Corbeau familier (*Corvus corax*), Couleuvre de Vigneau (*Coronella girondica*), Couleuvre ratière (*Pantherophis obsoletus*), Couleuvre verte (*Opheodrys aestivus*), Crapaud de Fowler (*Anaxyrus fowleri*), Crocodile nain (*Osteolaemus tetraspis*), Dinde domestique (*Meleagris gallopavo*), Écureuil de Corée (*Tamias sibiricus*), Faisan de Lady Amherst (*Chrysolophus amherstiae*), Fossa (*Cryptoprocta ferox*), Galago (*Galago senegalensis*), Gecko de l'ouest (*Rhacodactylus leachianus*), Gourami perlé (*Trichopodus leerii*), Grenouille arboricole géante (*Rhacophorus maximus*), Grenouille du lac Titicaca (*Telmatobius culeus*), Iguane des Îles Fiji (*Brachylophus vitiensis*), Lézard des murailles (*Podarcis muralis*), Moineau du Japon (*Lonchura striata domestica*), Oie domestique (*Anser anser domesticus*), Orvet fragile (*Anguis fragilis*), Pantherophis emoryi (*Pantherophis emoryi*), Perroquet à tête de prune (*Psittacula cyanocephala*), Perroquet de Meyer (*Poicephalus meyeri*), Perruche élégante (*Neophema elegans*), Pigeon domestique (*Columba livia domestica*), Pleco commun (*Hypostomus plecostomus*), Pleco royal (*Panaque nigrolineatus*), Python de Seba (*Python sebae*), Python molure (*Python bivittatus*), Python réticulé (*Malayopython reticulatus*), Python tapis (*Morelia spilota*), Python vert (*Morelia viridis*), Rossignol du Japon (*Leiothrix lutea*), Salamandre de Taiwan (*Hynobius formosanus*), Scinque à cou rouge (*Cryptoblepharus virgatus*), Scinque à langue bleue (*Tiliqua scincoides*), Scinque de Schneider (*Eumeces schneideri*), Scorpion à griffes fines (*Euscorpius italicus*), Scorpion à queue jaune (*Androctonus australis*), Scorpion des Pyrénées (*Buthus occitanus*), Serpent des sables (*Eryx johnii*), Serpent roi de Californie (*Lampropeltis californiae*), Souris grise (*Mus musculus*), Tarentule de Cobalt (*Cyriopagopus lividus*), Tarsier (*Tarsius syrichta*), Téju rouge (*Salvator rufescens*), Tortue à cou serpent (*Chelodina longicollis*), Tortue étoilée (*Geochelone elegans*), Tortue géante des Galapagos (*Chelonoidis nigra*), Tortue léopard (*Stigmochelys pardalis*), Tortue map (*Graptemys geographica*), Tortue musquée (*Sternotherus odoratus*), Tortue palustre (*Emys orbicularis*), Tortue radiée (*Astrochelys radiata*), Tortue sulcata (*Centrochelys sulcata*), Tourterelle domestique (*Streptopelia risoria*), Triton marbré (*Triturus marmoratus*), Vache miniature (*Bos taurus*), Varan d'eau (*Varanus salvator*), Varan de Gillen (*Varanus gilleni*), Varan du Nil (*Varanus niloticus*).
