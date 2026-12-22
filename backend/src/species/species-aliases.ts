/**
 * Noms courants des principales espèces domestiques, en français (forme courte) et dans les
 * autres langues de l'app (en, es, de, it, pt), avec les pluriels que la recherche ne sait pas
 * ramener au singulier (« Katzen », « gatti », « cães »). Ils s'ajoutent aux noms de la fiche et
 * de `SpeciesName` dans `SpeciesProfile.searchText`. Vocabulaire courant uniquement (aucune
 * donnée d'élevage ou de santé).
 *
 * Clé : `speciesId` de la fiche (identifiants stables du catalogue, voir seed-prod.ts).
 */
export const SPECIES_ALIASES: Readonly<Record<number, readonly string[]>> = {
  // Chien
  5287871: [
    'chien',
    'chienne',
    'chiot',
    'dog',
    'puppy',
    'perro',
    'hund',
    'hunde',
    'cane',
    'cani',
    'cão',
    'cães',
    'cachorro',
  ],
  // Chat domestique
  5281802: [
    'chat',
    'chatte',
    'chaton',
    'chat de gouttière',
    'cat',
    'kitten',
    'gato',
    'katze',
    'katzen',
    'gatto',
    'gatti',
  ],
  // Lapin domestique
  5283399: [
    'lapin',
    'rabbit',
    'bunny',
    'conejo',
    'kaninchen',
    'coniglio',
    'conigli',
    'coelho',
  ],
  // Cheval domestique
  5288995: [
    'cheval',
    'chevaux',
    'horse',
    'caballo',
    'pferd',
    'pferde',
    'cavallo',
    'cavalli',
    'cavalo',
  ],
  // Cochon d'Inde
  5281775: [
    "cochon d'inde",
    'cobaye',
    'guinea pig',
    'cobaya',
    'cuy',
    'meerschweinchen',
    "porcellino d'india",
    'cavia',
    'porquinho-da-índia',
  ],
  // Furet domestique
  5282447: [
    'furet',
    'ferret',
    'hurón',
    'frettchen',
    'furetto',
    'furetti',
    'furão',
  ],
  // Hamster doré
  5289046: [
    'hamster',
    'hamster syrien',
    'golden hamster',
    'syrian hamster',
    'hámster',
    'goldhamster',
    'criceto',
    'criceti',
  ],
  // Hamster russe
  104054378: ['hamster nain', 'dwarf hamster', 'zwerghamster'],
  // Perruche ondulée
  5347054: [
    'perruche',
    'budgerigar',
    'budgie',
    'parakeet',
    'periquito',
    'wellensittich',
    'wellensittiche',
    'cocorita',
    'pappagallino ondulato',
  ],
  // Calopsitte élégante
  5347189: ['calopsitte', 'cockatiel', 'ninfa', 'nymphensittich', 'calopsita'],
  // Inséparable rosegorge
  5345021: ['inséparable', 'lovebird', 'agapornis', 'unzertrennliche'],
  // Perroquet gris d'Afrique
  5345889: ['perroquet gris', 'gris du gabon', 'jaco', 'grey parrot'],
  // Canari
  5307065: [
    'canari',
    'serin',
    'canary',
    'canario',
    'kanarienvogel',
    'kanarienvögel',
    'canarino',
    'canarini',
    'canário',
  ],
  // Diamant mandarin
  5307210: ['mandarin', 'zebra finch', 'zebrafink', 'diamante mandarín'],
  // Poule domestique
  5228265: [
    'poule',
    'coq',
    'chicken',
    'hen',
    'gallina',
    'galline',
    'huhn',
    'hühner',
    'galinha',
  ],
  // Poisson rouge
  5210786: ['goldfish', 'pez dorado', 'goldfisch', 'pesce rosso', 'kinguio'],
  // Combattant
  5300016: ['betta', 'combattant', 'fighting fish', 'kampffisch'],
  // Néon bleu
  5299984: ['néon', 'neon tetra', 'neonsalmler'],
  // Poisson-clown
  5301256: ['poisson clown', 'clownfish', 'clownfisch', 'pez payaso'],
  // Rat domestique
  5289003: [
    'rat',
    'rata',
    'ratte',
    'ratten',
    'ratto',
    'ratti',
    'rato',
    'ratazana',
  ],
  // Souris domestique
  5289002: [
    'souris',
    'mouse',
    'mice',
    'ratón',
    'ratones',
    'maus',
    'mäuse',
    'topo',
    'topolino',
    'camundongo',
  ],
  // Gerbille de Mongolie
  5289028: ['gerbille', 'gerbil', 'jerbo', 'rennmaus', 'rennmäuse', 'gerbillo'],
  // Octodon
  5285143: ['octodon', 'degu', 'degú'],
  // Chinchilla
  5285159: ['chinchilla', 'cincillà', 'chinchila'],
  // Gecko léopard
  5221172: ['gecko', 'leopard gecko', 'gecko leopardo', 'leopardgecko', 'geco'],
  // Agame barbu
  2465641: [
    'agame barbu',
    'pogona',
    'dragon barbu',
    'bearded dragon',
    'dragón barbudo',
    'bartagame',
    'drago barbuto',
  ],
  // Python royal
  7587934: [
    'python',
    'ball python',
    'royal python',
    'pitón real',
    'königspython',
    'pitone reale',
  ],
  // Serpent des blés
  2488955: ['serpent des blés', 'corn snake', 'kornnatter', 'elaphe guttata'],
  // Tortue d'Hermann
  2441454: [
    'tortue de terre',
    "hermann's tortoise",
    'landschildkröte',
    'testuggine di hermann',
  ],
  // Tortue à oreilles rouges
  551789: ['tortue de floride', 'red-eared slider'],
  // Hérisson africain
  2437140: [
    'hérisson',
    'hedgehog',
    'erizo',
    'igel',
    'riccio',
    'ricci',
    'ouriço',
  ],
  // Phalanger volant
  104072356: ['sugar glider', 'petauro'],
  // Âne
  2440891: ['âne', 'donkey', 'burro', 'esel', 'asino', 'asini'],
  // Mouton
  2441110: [
    'mouton',
    'brebis',
    'sheep',
    'oveja',
    'schaf',
    'schafe',
    'pecora',
    'pecore',
    'ovelha',
  ],
  // Chèvre naine
  166400276: ['chèvre', 'goat', 'cabra', 'ziege', 'ziegen', 'capra', 'capre'],
  // Vache miniature
  2441022: [
    'vache',
    'cow',
    'cattle',
    'vaca',
    'kuh',
    'kühe',
    'rind',
    'mucca',
    'mucche',
  ],
  // Cochon nain
  9104700: [
    'cochon',
    'porc',
    'pig',
    'mini pig',
    'cerdo',
    'schwein',
    'schweine',
    'maiale',
    'maiali',
    'porco',
  ],
  // Pigeon domestique
  163312909: [
    'pigeon',
    'paloma',
    'taube',
    'tauben',
    'piccione',
    'piccioni',
    'pombo',
  ],
  // Dinde domestique
  9606290: [
    'dinde',
    'dindon',
    'turkey',
    'pavo',
    'truthahn',
    'pute',
    'tacchino',
    'tacchini',
    'peru',
  ],
  // Races courantes, telles qu'on les nomme en France.
  2000000009: ['yorkie'],
  2000000026: ['berger malinois', 'malinois'],
  2000000042: ['staffie', 'amstaff', 'american staff'],
  2000000052: ['staffie', 'staff'],
};
