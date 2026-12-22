import { foldWords } from './fold-words';

/**
 * Grands groupes d'animaux reconnus par la recherche (« serpent », « tortue », « perroquet »…).
 * Vocabulaire courant dans les six langues, pluriels compris : taper « snakes » ou « Schlangen »
 * mène aux serpents, même quand aucun nom de fiche ne contient le mot. Aucune donnée d'élevage.
 */
export type SpeciesGroup =
  | 'dog'
  | 'cat'
  | 'rabbit'
  | 'horse'
  | 'livestock'
  | 'pig'
  | 'rodent'
  | 'primate'
  | 'parrot'
  | 'poultry'
  | 'duck'
  | 'pigeon'
  | 'finch'
  | 'raptor'
  | 'snake'
  | 'turtle'
  | 'lizard'
  | 'crocodile'
  | 'frog'
  | 'salamander'
  | 'spider'
  | 'scorpion'
  | 'stickInsect'
  | 'mantis'
  | 'cockroach'
  | 'snail'
  | 'shrimp';

export const GROUP_WORDS: Readonly<Record<SpeciesGroup, readonly string[]>> = {
  // Chien, chat, lapin, cheval : les alias de l'espèce couvrent déjà ces mots.
  dog: [],
  cat: [],
  rabbit: ['rongeurs et lapins'],
  horse: ['équidé', 'poney', 'pony', 'poni', 'pônei'],
  livestock: ['animal de ferme', 'farm animal', 'nutztier'],
  pig: ['animal de ferme', 'farm animal', 'nutztier'],
  rodent: [
    'rongeur',
    'rodent',
    'roedor',
    'roedores',
    'nagetier',
    'nagetiere',
    'roditore',
    'roditori',
  ],
  primate: ['singe', 'monkey', 'mono', 'affe', 'affen', 'scimmia', 'scimmie'],
  parrot: [
    'perroquet',
    'parrot',
    'loro',
    'papagei',
    'papageien',
    'pappagallo',
    'pappagalli',
    'papagaio',
  ],
  poultry: ['volaille', 'poultry', 'geflügel', 'pollame', 'aves de corral'],
  duck: ['canard', 'duck', 'pato', 'ente', 'enten', 'anatra', 'anatre'],
  pigeon: ['colombe', 'dove', 'tourterelle', 'tortora'],
  finch: ['passereau', 'songbird', 'singvogel', 'uccellino'],
  raptor: ['rapace', 'raptor', 'rapaz', 'greifvogel', 'gufo', 'hibou', 'owl'],
  snake: [
    'serpent',
    'snake',
    'serpiente',
    'schlange',
    'schlangen',
    'serpente',
    'serpenti',
    'cobra',
  ],
  turtle: [
    'tortue',
    'turtle',
    'tortoise',
    'tortuga',
    'schildkröte',
    'schildkröten',
    'tartaruga',
    'tartarughe',
    'testuggine',
    'testuggini',
    'cágado',
  ],
  lizard: [
    'lézard',
    'lizard',
    'lagarto',
    'echse',
    'echsen',
    'eidechse',
    'eidechsen',
    'lucertola',
    'lucertole',
  ],
  crocodile: [
    'crocodile',
    'cocodrilo',
    'krokodil',
    'krokodile',
    'coccodrillo',
    'crocodilo',
  ],
  frog: [
    'grenouille',
    'frog',
    'rana',
    'rane',
    'frosch',
    'frösche',
    'rã',
    'crapaud',
    'toad',
    'sapo',
    'kröte',
    'kröten',
    'rospo',
    'rospi',
  ],
  salamander: [
    'salamandre',
    'triton',
    'salamander',
    'newt',
    'salamandra',
    'molch',
    'tritone',
    'tritão',
  ],
  spider: [
    'araignée',
    'mygale',
    'spider',
    'tarantula',
    'araña',
    'spinne',
    'spinnen',
    'vogelspinne',
    'vogelspinnen',
    'ragno',
    'ragni',
    'aranha',
  ],
  scorpion: [
    'scorpion',
    'escorpión',
    'alacrán',
    'skorpion',
    'skorpione',
    'scorpione',
    'scorpioni',
    'escorpião',
  ],
  // « insect », « insecto »… viennent déjà de la catégorie : un mot n'est pas répété.
  stickInsect: [
    'phasme',
    'stick',
    'palo',
    'stabschrecke',
    'stecco',
    'bicho-pau',
  ],
  mantis: ['mante', 'mantis', 'gottesanbeterin', 'mantide', 'louva-a-deus'],
  cockroach: ['blatte', 'cockroach', 'cucaracha', 'schabe', 'blatta', 'barata'],
  snail: ['escargot', 'snail', 'caracol', 'schnecke', 'lumaca', 'chiocciola'],
  shrimp: ['crevette', 'shrimp', 'gamba', 'garnele', 'gamberetto', 'camarão'],
};

/** Mots des catégories du catalogue (contrainte « SpeciesProfile_category_check »). */
export const CATEGORY_WORDS: Readonly<Record<string, readonly string[]>> = {
  mammifère: [
    'mammifère',
    'mammal',
    'mamífero',
    'säugetier',
    'säugetiere',
    'mammifero',
    'mammiferi',
  ],
  oiseau: [
    'oiseau',
    'bird',
    'pájaro',
    'ave',
    'vogel',
    'vögel',
    'uccello',
    'uccelli',
  ],
  reptile: ['reptile', 'reptil', 'reptilien', 'rettile', 'rettili', 'répteis'],
  amphibien: ['amphibien', 'amphibian', 'anfibio', 'amphibie', 'anfíbio'],
  poisson: [
    'poisson',
    'fish',
    'pez',
    'peces',
    'fisch',
    'fische',
    'pesce',
    'pesci',
    'peixe',
  ],
  arachnide: ['arachnide', 'arachnid', 'arácnido', 'spinnentier', 'aracnide'],
  insecte: [
    'insecte',
    'insect',
    'insecto',
    'insekt',
    'insekten',
    'insetto',
    'insetti',
    'invertébré',
  ],
};

const GROUP_BY_GENUS: Readonly<Record<string, SpeciesGroup>> = Object.entries({
  dog: 'canis',
  cat: 'felis',
  rabbit: 'oryctolagus',
  horse: 'equus',
  livestock: 'bos capra ovis lama vicugna',
  pig: 'sus',
  rodent:
    'cavia chinchilla cricetulus cuniculus dasyprocta dolichotis hydrochoerus hystrix jaculus lagidium meriones mesocricetus micromys mus octodon phodopus pteromys pteromyidae rattus sciurus tamias',
  primate: 'callithrix galago lemur saguinus tarsius',
  parrot:
    'agapornis amazona anodorhynchus ara aratinga cacatua diopsittaca eclectus eolophus forpus melopsittacus myiopsitta neophema neopsephotus nymphicus pionites pionus platycercus poicephalus psittacula psittacus pyrrhura trichoglossus',
  poultry: 'gallus meleagris coturnix chrysolophus pavo anser',
  duck: 'aix anas cairina',
  pigeon: 'columba geopelia streptopelia',
  finch:
    'cardinalis carduelis chloebia emberiza estrilda leiothrix lonchura serinus taeniopygia',
  raptor: 'bubo',
  snake:
    'boa boiga casarea corallus coronella crotalus dendroaspis elaphe epicrates eryx eunectes heterodon lampropeltis malayopython morelia opheodrys ophiophagus pantherophis python vipera',
  turtle:
    'astrochelys centrochelys chelodina chelonoidis chrysemys emys geochelone graptemys sternotherus stigmochelys terrapene testudo trachemys',
  lizard:
    'agama anguis anolis basiliscus brachylophus calumma chamaeleo chlamydosaurus correlophus cryptoblepharus eublepharis eumeces furcifer gekko iguana phelsuma podarcis pogona rhacodactylus salvator tiliqua timon trioceros uroplatus varanus',
  crocodile: 'alligator caiman osteolaemus',
  frog: 'agalychnis ameerega anaxyrus bombina bufo ceratophrys dendrobates dyscophus hyalinobatrachium hyla lithobates litoria oophaga pelophylax rhacophorus rhinella telmatobius xenopus',
  salamander: 'ambystoma andrias hynobius ichthyosaura salamandra triturus',
  spider:
    'avicularia brachypelma cyriopagopus grammostola lasiodora psalmopoeus theraphosa',
  scorpion: 'androctonus buthus euscorpius pandinus',
  stickInsect: 'carausius phryganistis phyllium',
  mantis: 'hymenopus mantis',
  cockroach: 'blattella gromphadorhina',
  snail: 'achatina helix',
  shrimp: 'caridina neocaridina',
} satisfies Record<SpeciesGroup, string>).reduce<Record<string, SpeciesGroup>>(
  (map, [group, genera]) => {
    for (const genus of genera.split(' ')) map[genus] = group as SpeciesGroup;
    return map;
  },
  {},
);

/** Groupe d'une fiche d'après le genre de son nom scientifique (null : pas de groupe usuel). */
export function speciesGroup(
  scientificName: string,
  subcategory?: string | null,
): SpeciesGroup | null {
  // Races de canards : leur nom scientifique du catalogue est celui de la race.
  if (subcategory === 'Anatiné') return 'duck';
  const genus = foldWords(scientificName)[0] ?? '';
  return GROUP_BY_GENUS[genus] ?? null;
}

/**
 * Animaux les plus répandus dans les foyers, dans l'ordre où la recherche et les accès directs
 * les présentent à pertinence égale. Ordre éditorial, sans valeur statistique.
 */
export const COMMON_SPECIES: readonly number[] = [
  5287871, // Chien
  5281802, // Chat domestique
  5283399, // Lapin domestique
  5281775, // Cochon d'Inde
  5289046, // Hamster doré
  5347054, // Perruche ondulée
  5307065, // Canari
  5210786, // Poisson rouge
  5282447, // Furet domestique
  5228265, // Poule domestique
  5288995, // Cheval domestique
  5289003, // Rat domestique
  5289002, // Souris domestique
  5289028, // Gerbille de Mongolie
  5285159, // Chinchilla
  5285143, // Octodon
  5347189, // Calopsitte élégante
  5345021, // Inséparable rosegorge
  5300016, // Combattant
  5300156, // Guppy
  5299984, // Néon bleu
  5221172, // Gecko léopard
  2465641, // Agame barbu
  7587934, // Python royal
  2488955, // Serpent des blés
  2441454, // Tortue d'Hermann
  551789, // Tortue à oreilles rouges
  5209105, // Axolotl
  2437140, // Hérisson africain
  104054378, // Hamster russe
];
