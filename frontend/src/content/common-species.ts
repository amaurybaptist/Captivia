import type { SpeciesNames } from '@/lib/species';

/** Animal courant proposé d'emblée : son nom et son lien sont connus sans appel à l'API. */
export interface CommonSpecies {
  id: number;
  commonNameFr: string;
  latin: string;
  names: SpeciesNames;
  /** Catégorie ou groupe du catalogue, pour la silhouette de secours. */
  group: string;
  /** Inscrite sur la liste des espèces exotiques envahissantes de l'Union. */
  euInvasive?: boolean;
}

/**
 * Animaux de compagnie les plus courants, dans l'ordre où l'app les propose. Mêmes identifiants et
 * même ordre que `COMMON_SPECIES` (backend/src/species/species-groups.ts), mêmes noms que les
 * fiches (`backend/prisma/species-names.json`) : un test vérifie les deux.
 */
export const COMMON_SPECIES: readonly CommonSpecies[] = [
  { id: 5287871, commonNameFr: 'Chien', latin: 'Canis familiaris', group: 'dog', names: { en: 'Dog', de: 'Haushund', es: 'Perro', it: 'Cane', pt: 'Cão' } },
  { id: 5281802, commonNameFr: 'Chat domestique', latin: 'Felis catus', group: 'cat', names: { en: 'Cat', de: 'Hauskatze', es: 'Gato doméstico', it: 'Gatto domestico', pt: 'Gato' } },
  { id: 5283399, commonNameFr: 'Lapin domestique', latin: 'Oryctolagus cuniculus', group: 'rabbit', names: { en: 'Domestic rabbit', de: 'Hauskaninchen', es: 'Conejo doméstico', it: 'Coniglio domestico', pt: 'Coelho-doméstico' } },
  { id: 5281775, commonNameFr: 'Cochon d\'Inde', latin: 'Cavia porcellus', group: 'rodent', names: { en: 'Guinea pig', de: 'Hausmeerschweinchen', es: 'Cobaya', it: 'Porcellino d\'India', pt: 'Porquinho-da-índia' } },
  { id: 5289046, commonNameFr: 'Hamster doré', latin: 'Mesocricetus auratus', group: 'rodent', names: { en: 'Golden hamster', de: 'Syrischer Goldhamster', es: 'Hámster dorado', it: 'Criceto dorato', pt: 'Hamster-sírio' } },
  { id: 5347054, commonNameFr: 'Perruche ondulée', latin: 'Melopsittacus undulatus', group: 'oiseau', names: { en: 'Budgerigar', de: 'Wellensittich', es: 'Periquito común', it: 'Pappagallino ondulato', pt: 'Periquito-australiano' } },
  { id: 5307065, commonNameFr: 'Canari', latin: 'Serinus canaria domestica', group: 'oiseau', names: { en: 'Domestic canary', de: 'Kanarienvogel', es: 'Canario doméstico', it: 'Canarino domestico', pt: 'Canário doméstico' } },
  { id: 5210786, commonNameFr: 'Poisson rouge', latin: 'Carassius auratus', group: 'poisson', names: { en: 'Goldfish', de: 'Goldfisch', es: 'Carpa dorada', it: 'Pesce rosso', pt: 'Peixinho-dourado' } },
  { id: 5282447, commonNameFr: 'Furet domestique', latin: 'Mustela putorius furo', group: 'mammifère', names: { en: 'Ferret', de: 'Frettchen', es: 'Hurón', it: 'Furetto', pt: 'Furão' } },
  { id: 5228265, commonNameFr: 'Poule domestique', latin: 'Gallus gallus domesticus', group: 'oiseau', names: { en: 'Chicken', de: 'Haushuhn', es: 'Gallina', it: 'Gallina', pt: 'Galinha' } },
  { id: 5288995, commonNameFr: 'Cheval domestique', latin: 'Equus caballus', group: 'horse', names: { en: 'Horse', de: 'Hauspferd', es: 'Caballo', it: 'Cavallo', pt: 'Cavalo' } },
  { id: 5289003, commonNameFr: 'Rat domestique', latin: 'Rattus norvegicus domesticus', group: 'rodent', names: { en: 'Fancy rat', de: 'Farbratte', es: 'Rata doméstica', it: 'Ratto da compagnia' } },
  { id: 5289002, commonNameFr: 'Souris domestique', latin: 'Mus musculus domesticus', group: 'rodent', names: { en: 'Fancy mouse', de: 'Farbmaus', es: 'Ratón doméstico' } },
  { id: 5289028, commonNameFr: 'Gerbille de Mongolie', latin: 'Meriones unguiculatus', group: 'rodent', names: { en: 'Mongolian gerbil', de: 'Mongolische Rennmaus', it: 'Gerbillo della Mongolia', pt: 'Gerbo' } },
  { id: 5285159, commonNameFr: 'Chinchilla', latin: 'Chinchilla lanigera', group: 'rodent', names: { en: 'Long-tailed chinchilla', de: 'Langschwanz-Chinchilla', es: 'Chinchilla de cola larga', it: 'Cincillà' } },
  { id: 5285143, commonNameFr: 'Dègue du Chili', latin: 'Octodon degus', group: 'rodent', names: { en: 'Degu', de: 'Degu', es: 'Degú', it: 'Degu', pt: 'Degu' } },
  { id: 5347189, commonNameFr: 'Perruche calopsite', latin: 'Nymphicus hollandicus', group: 'oiseau', names: { en: 'Cockatiel', de: 'Nymphensittich', es: 'Cacatúa ninfa', it: 'Cacatua ninfa', pt: 'Caturra' } },
  { id: 5345021, commonNameFr: 'Inséparable rosâtre', latin: 'Agapornis roseicollis', group: 'oiseau', names: { en: 'Rosy-faced lovebird', de: 'Rosenköpfchen', es: 'Inseparable de Namibia', it: 'Inseparabile facciarosa', pt: 'Inseparável-de-faces-rosadas' } },
  { id: 5300016, commonNameFr: 'Poisson combattant (Betta)', latin: 'Betta splendens', group: 'poisson', names: { en: 'Siamese fighting fish', de: 'Siamesischer Kampffisch', es: 'Luchador de Siam', it: 'Pesce combattente', pt: 'Peixe-beta' } },
  { id: 5300156, commonNameFr: 'Guppy', latin: 'Poecilia reticulata', group: 'poisson', names: { en: 'Guppy', de: 'Guppy', es: 'Guppy', it: 'Guppy', pt: 'Guppy' } },
  { id: 5299984, commonNameFr: 'Néon bleu (Tétra néon)', latin: 'Paracheirodon innesi', group: 'poisson', names: { en: 'Neon tetra', de: 'Neonsalmler', es: 'Tetra neón', pt: 'Tetra-néon' } },
  { id: 5221172, commonNameFr: 'Gecko léopard', latin: 'Eublepharis macularius', group: 'reptile', names: { en: 'Leopard gecko', de: 'Leopardgecko', es: 'Gecko leopardo', it: 'Geco leopardo', pt: 'Geco-leopardo' } },
  { id: 2465641, commonNameFr: 'Agame barbu', latin: 'Pogona vitticeps', group: 'reptile', names: { en: 'Central bearded dragon', de: 'Streifenköpfige Bartagame', es: 'Dragón barbudo', it: 'Drago barbuto', pt: 'Dragão barbudo' } },
  { id: 7587934, commonNameFr: 'Python royal', latin: 'Python regius', group: 'snake', names: { en: 'Ball python', de: 'Königspython', es: 'Pitón bola', it: 'Pitone reale', pt: 'Píton-real' } },
  { id: 2488955, commonNameFr: 'Serpent des blés', latin: 'Pantherophis guttatus', group: 'snake', names: { en: 'Corn snake', de: 'Kornnatter', es: 'Serpiente del maíz', it: 'Serpe del grano', pt: 'Cobra-do-milho' } },
  { id: 2441454, commonNameFr: 'Tortue d\'Hermann', latin: 'Testudo hermanni', group: 'turtle', names: { en: 'Hermann\'s tortoise', de: 'Griechische Landschildkröte', es: 'Tortuga mediterránea', it: 'Testuggine di Hermann', pt: 'Tartaruga-de-hermann' } },
  { id: 551789, euInvasive: true, commonNameFr: 'Tortue à oreilles rouges', latin: 'Trachemys scripta elegans', group: 'turtle', names: { en: 'Red-eared slider', de: 'Rotwangen-Schmuckschildkröte', es: 'Tortuga de orejas rojas', it: 'Tartaruga dalle orecchie rosse', pt: 'Tartaruga-de-orelha-vermelha' } },
  { id: 5209105, commonNameFr: 'Axolotl', latin: 'Ambystoma mexicanum', group: 'amphibien', names: { en: 'Axolotl', de: 'Axolotl', es: 'Ajolote', it: 'Axolotl', pt: 'Axolote' } },
  { id: 2437140, commonNameFr: 'Hérisson africain', latin: 'Atelerix albiventris', group: 'mammifère', names: { en: 'Four-toed hedgehog', de: 'Weißbauchigel', es: 'Erizo pigmeo africano' } },
  { id: 104054378, commonNameFr: 'Hamster russe', latin: 'Phodopus sungorus', group: 'rodent', names: { en: 'Winter white dwarf hamster', de: 'Dsungarischer Zwerghamster', es: 'Hámster ruso enano', it: 'Criceto siberiano' } },
];

/** Nombre d'animaux montrés avant « Voir plus ». */
export const COMMON_SPECIES_FIRST = 12;
