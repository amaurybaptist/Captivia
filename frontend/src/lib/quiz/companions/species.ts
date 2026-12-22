import type { AnimalGroup, QuestionScope } from './types';

/** Ce que l'app sait d'un animal, d'après sa fiche espèce. */
export interface AnimalIdentity {
  scientificName?: string | null;
  /** Classe GBIF (« Mammalia ») ou catégorie des fiches (« mammifère »). */
  class?: string | null;
  category?: string | null;
}

/** Autres noms sous lesquels le catalogue ou GBIF désignent les espèces du quiz. */
const SYNONYMS: Record<string, readonly string[]> = {
  'Canis familiaris': ['Canis lupus familiaris'],
  'Felis catus': ['Felis silvestris catus'],
  'Gallus gallus domesticus': ['Gallus gallus', 'Gallus domesticus'],
  'Mustela putorius furo': ['Mustela furo'],
  'Rattus norvegicus domesticus': ['Rattus norvegicus'],
  'Ranoidea caerulea': ['Litoria caerulea'],
  'Serinus canaria domesticus': ['Serinus canaria'],
  'Dendrobates tinctorius': ['Dendrobates azureus'],
  'Trachemys scripta elegans': ['Trachemys scripta'],
  'Corydoras aeneus': ['Osteogaster aenea'],
};

const GENERA: Partial<Record<QuestionScope, string>> = {
  rodent:
    'Cavia Chinchilla Cricetulus Cuniculus Dasyprocta Dolichotis Hydrochoerus Hystrix Jaculus Lagidium Meriones Mesocricetus Micromys Mus Octodon Phodopus Pteromys Rattus Sciurus Tamias',
  parrot:
    'Agapornis Amazona Anodorhynchus Ara Aratinga Cacatua Diopsittaca Eclectus Eolophus Forpus Melopsittacus Myiopsitta Neophema Neopsephotus Nymphicus Pionites Pionus Platycercus Poicephalus Psittacula Psittacus Pyrrhura Trichoglossus',
  tortoise: 'Astrochelys Centrochelys Chelonoidis Geochelone Stigmochelys Testudo',
  turtle: 'Chelodina Chrysemys Emys Graptemys Sternotherus Trachemys',
  lizard:
    'Agama Anolis Basiliscus Brachylophus Calumma Chamaeleo Chlamydosaurus Correlophus Cryptoblepharus Eublepharis Eumeces Furcifer Gekko Iguana Phelsuma Podarcis Pogona Rhacodactylus Salvator Tiliqua Timon Trioceros Uroplatus Varanus',
  snake:
    'Boa Boiga Casarea Corallus Coronella Crotalus Dendroaspis Elaphe Epicrates Eryx Eunectes Heterodon Lampropeltis Malayopython Morelia Opheodrys Ophiophagus Pantherophis Python Vipera',
  frog: 'Agalychnis Ameerega Anaxyrus Bombina Bufo Ceratophrys Dendrobates Dyscophus Hyalinobatrachium Hyla Lithobates Litoria Oophaga Pelophylax Ranoidea Rhacophorus Rhinella Telmatobius Xenopus',
  'freshwater-fish':
    'Amatitlania Amphilophus Ancistrus Aphyosemion Apistogramma Astronotus Betta Carassius Corydoras Osteogaster Cyphotilapia Cyprinus Danio Devario Gnathonemus Hasemania Hyphessobrycon Hypostomus Kryptopterus Labidochromis Metriaclima Mikrogeophagus Nematobrycon Otocinclus Panaque Pantodon Paracheirodon Pelvicachromis Pethia Phenacogrammus Poecilia Pterophyllum Puntigrus Puntius Rocio Symphysodon Trichogaster Trichopodus Trigonostigma Xiphophorus',
};

const PARENT: Partial<Record<QuestionScope, AnimalGroup>> = {
  rodent: 'mammal',
  parrot: 'bird',
  tortoise: 'reptile',
  turtle: 'reptile',
  lizard: 'reptile',
  snake: 'reptile',
  frog: 'amphibian',
  'freshwater-fish': 'fish',
};

const CLASSES: Record<string, AnimalGroup> = {
  mammalia: 'mammal',
  mammifère: 'mammal',
  aves: 'bird',
  oiseau: 'bird',
  reptilia: 'reptile',
  reptile: 'reptile',
  squamata: 'reptile',
  testudines: 'reptile',
  crocodylia: 'reptile',
  amphibia: 'amphibian',
  amphibien: 'amphibian',
  actinopterygii: 'fish',
  poisson: 'fish',
};

const genusScope = new Map<string, QuestionScope>(
  Object.entries(GENERA).flatMap(([scope, genera]) =>
    genera!.split(' ').map((genus) => [genus.toLowerCase(), scope as QuestionScope] as const),
  ),
);

const latin = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');

/** `value` désigne `species`, l'un de ses synonymes ou l'une de ses sous-espèces. */
export function isSameSpecies(value: string | null | undefined, species: string): boolean {
  if (!value) return false;
  const name = latin(value);
  return [species, ...(SYNONYMS[species] ?? [])].some((known) => {
    const reference = latin(known);
    return name === reference || name.startsWith(`${reference} `);
  });
}

/** Groupes d'un animal, du plus précis au plus large ; vide quand rien ne permet de le situer. */
export function scopesOf({
  scientificName,
  class: cls,
  category,
}: AnimalIdentity): QuestionScope[] {
  const precise = genusScope.get(latin(scientificName ?? '').split(' ')[0]);
  const broad =
    (precise && PARENT[precise]) ?? CLASSES[latin(cls ?? '')] ?? CLASSES[latin(category ?? '')];
  return [precise, broad].filter((scope): scope is QuestionScope => Boolean(scope));
}
