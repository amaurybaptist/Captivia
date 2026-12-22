# Couverture des fiches espèces

> Tableau écrit par `backend/prisma/species-coverage.ts` d’après la base. Ne pas modifier à la main :
> relancer `npx ts-node prisma/species-coverage.ts` depuis `backend/`.

Une section compte si elle a au moins une source. La santé n’est pas demandée aux animaux sauvages :
leur fiche décrit la nature, pas des soins, et leur habitat compte s’il est leur milieu de vie.
Les races ne sont pas comptées, elles reprennent leur espèce.

| Groupe | Espèces | Complètes | Partielles | Vides | Avec photo |
|---|---:|---:|---:|---:|---:|
| Mammifères | 66 | 66 | 0 | 0 | 66 |
| Oiseaux | 57 | 57 | 0 | 0 | 57 |
| Reptiles | 70 | 68 | 1 | 1 | 68 |
| Amphibiens | 30 | 28 | 2 | 0 | 30 |
| Poissons | 48 | 48 | 0 | 0 | 47 |
| Insectes et autres invertébrés | 13 | 13 | 0 | 0 | 13 |
| Arachnides | 12 | 12 | 0 | 0 | 12 |
| Total | 296 | 292 | 3 | 1 | 293 |

## Ce qui manque

| Espèce | Sections absentes | Pourquoi |
|---|---|---|
| Salamandre de Taiwan (*Hynobius formosanus*) | alimentation, comportement | Les pages sérieuses trouvées demandent une vérification humaine ; aucune n’a pu être lue. |
| Triton crêté (*Triturus cristatus*) | comportement | Aucune source ne dit si l’espèce vit seule ou en groupe, et la base exige cette réponse. |
| Iguane des Îles Fiji (*Brachylophus vitiensis*) | comportement | Aucune source ne dit si l’espèce vit seule ou en groupe, et la base exige cette réponse. |
| Scinque à cou rouge (*Cryptoblepharus virgatus*) | alimentation, habitat, comportement | Aucune page sérieuse sur cette espèce : celles trouvées portent sur un scinque voisin. |

## Espèces sans photo

Boa de l'île Ronde (*Casarea dussumieri*), Iguane des Îles Fiji (*Brachylophus vitiensis*), Pleco commun (*Hypostomus plecostomus*).
