/**
 * Fiches en double retirées du catalogue : le même taxon ou la même race était déjà décrit par
 * `keptId`. Elles ne sont plus importées ; les animaux qui y étaient rattachés ont suivi `keptId`
 * (migration 20261222120000_species_reviews_and_search) et l'API sert `keptId` à leur place, pour
 * que les anciens liens restent valables. `was` reste cherchable comme autre nom de la fiche gardée.
 */
export const RETIRED_SPECIES: Readonly<
  Record<number, { keptId: number; was: string }>
> = {
  5289145: { keptId: 104052770, was: 'Écureuil Volant de Corée' },
  5296842: { keptId: 5296756, was: 'Bâton du Diable' },
  7387949: { keptId: 2455676, was: 'Couleuvre ratière' },
  2000000066: { keptId: 2000000107, was: 'Braque de Weimar' },
  2000000083: { keptId: 2000000058, was: 'Malamute' },
  2000000108: { keptId: 2000000037, was: 'Whippet Italien' },
  2000000151: { keptId: 5281802, was: 'Turc' },
  2000000162: { keptId: 2000000168, was: 'Lapin Papillon' },
  2000000165: { keptId: 2000000164, was: 'Lapin Polonais' },
  2000000181: { keptId: 5289002, was: 'Souris Domestique' },
  2000000182: { keptId: 5289028, was: 'Gerbille de Mongolie' },
  2000000183: { keptId: 5285143, was: 'Octodon' },
  2000000184: { keptId: 5282447, was: 'Furet' },
  2000000190: { keptId: 5347189, was: 'Calopsitte Élégante' },
  2000000191: { keptId: 5345889, was: 'Perroquet Gris du Gabon' },
  2000000193: { keptId: 5345021, was: 'Inséparable Rosegorge' },
  2000000194: { keptId: 104145240, was: 'Inséparable Fischer' },
  2000000195: { keptId: 2479694, was: 'Loriquet Arc-en-ciel' },
  2000000207: { keptId: 104110162, was: 'Tourterelle à Collier' },
  2000000216: { keptId: 2466939, was: 'Anolis Vert' },
  2000000217: { keptId: 5227370, was: 'Tégou Argentin' },
  2000000218: { keptId: 2470685, was: "Varan D'eau" },
  2000000219: { keptId: 2448340, was: 'Boa Constricteur' },
  2000000220: { keptId: 9799308, was: 'Serpent Roi' },
  2000000221: { keptId: 2455676, was: 'Serpent Ratier' },
  2000000222: { keptId: 2441454, was: 'Tortue Hermann' },
  2000000226: { keptId: 2470729, was: 'Varan de Savane' },
  2000000232: { keptId: 5209105, was: 'Axolotl' },
  2000000233: { keptId: 104040409, was: 'Grenouille à Griffes' },
  2000000234: { keptId: 2427573, was: 'Rainette Arboricole' },
  2000000235: { keptId: 2427694, was: 'Rainette Verte' },
  2000000236: { keptId: 104015330, was: 'Dendrobate' },
  2000000238: { keptId: 2431776, was: 'Salamandre' },
  2000000239: { keptId: 5217160, was: 'Crapaud' },
  2000000241: { keptId: 5209145, was: 'Hylidé' },
  2000000242: { keptId: 2424454, was: 'Pacman (Ceratophrys)' },
  2000000243: { keptId: 5216573, was: 'Grenouille Tomato' },
  2000000244: { keptId: 5299984, was: 'Néon Bleu' },
  2000000245: { keptId: 5300178, was: 'Molly' },
  2000000246: { keptId: 5300016, was: 'Combattant (Betta)' },
  2000000252: { keptId: 103953586, was: 'Ramirezi' },
  2000000254: { keptId: 103973942, was: 'Tétra Cardinal' },
  2000000256: { keptId: 2364223, was: 'Barbus Cerise' },
  2000000257: { keptId: 8214163, was: 'Barbus de Sumatra' },
  2000000263: { keptId: 2153712, was: 'Mygale Rose' },
  2000000264: { keptId: 104221620, was: 'Mygale Mexicaine' },
  2000000274: { keptId: 2000000073, was: 'Cocker Américain' },
  2000000277: { keptId: 2000000021, was: 'Jack Russell' },
  2000000279: { keptId: 2000000064, was: 'Chien de Saint-Hubert' },
  2000000280: { keptId: 2000000058, was: "Malamute de L'Alaska" },
  2000000281: { keptId: 2000000030, was: 'Cavalier King Charles Spaniel' },
  2000000289: { keptId: 2000000022, was: 'Lévrier Whippet' },
  2000000295: { keptId: 2000000070, was: "Chien D'eau Portugais" },
  2000000297: { keptId: 2000000077, was: 'Lévrier Greyhound' },
  2000000306: { keptId: 2000000102, was: 'Springer Anglais' },
  2000000312: { keptId: 2000000088, was: 'Chien à Loutre' },
  2000000326: { keptId: 2000000105, was: 'Tosa Inu' },
  2000000327: { keptId: 2000000046, was: 'Schnauzer Miniature' },
  2000000333: { keptId: 2000000063, was: 'Bichon à Poil Frisé' },
  2000000342: { keptId: 2000000074, was: 'King Charles Spaniel' },
  2000000352: { keptId: 2000000069, was: 'Shetland' },
  2000000356: { keptId: 2000000095, was: 'Lévrier Persan' },
  2000000359: { keptId: 2000000005, was: 'Bulldog Anglais' },
  2000000364: { keptId: 2000000042, was: 'American Staffordshire Terrier' },
  2000000375: { keptId: 2000000009, was: 'Yorkshire' },
  2000000378: { keptId: 2000000026, was: 'Malinois' },
  2000000386: { keptId: 2000000080, was: "Chien D'eau Romagnol" },
  2000000396: { keptId: 2000000076, was: 'Lévrier Galgo' },
  2000000397: { keptId: 2000000101, was: 'Lévrier Arabe' },
  2000000401: { keptId: 2000000033, was: 'Welsh Corgi Pembroke' },
  2000000408: { keptId: 2000000087, was: "Chien D'élan Norvégien Gris" },
  2000000410: { keptId: 2000000106, was: 'Braque Hongrois à Poil Court' },
  2000000416: { keptId: 2000000085, was: 'Berger Hollandais' },
  2000000417: { keptId: 2000000004, was: 'Bouledogue Français' },
  2000000418: { keptId: 2000000037, was: 'Petit Lévrier Italien' },
  2000000427: { keptId: 2000000094, was: 'Chien de Rhodésie à Crête Dorsale' },
  2000000444: { keptId: 2000000099, was: 'Terrier Australien à Poil Soyeux' },
  2000000448: { keptId: 2000000032, was: 'Colley (race de Chien)' },
  2000000450: { keptId: 2000000036, was: 'Fox-terrier' },
  2000000536: { keptId: 2000000167, was: 'Satin' },
  2000000538: { keptId: 2000000168, was: 'Papillon Anglais' },
  2000000539: { keptId: 2000000154, was: 'Nain Bélier' },
  2000000540: { keptId: 2000000171, was: 'Fauve de Bourgogne' },
  2000000547: { keptId: 2000000166, was: 'Russe' },
  2000000548: { keptId: 2000000159, was: 'Géant des Flandres' },
  2000000549: { keptId: 2000000158, was: 'Rex' },
  2000000553: { keptId: 2000000155, was: 'Bélier Français' },
  2000000556: { keptId: 2000000172, was: 'Géant Papillon Français' },
  2000000564: { keptId: 2000000170, was: 'Argenté de Champagne' },
  2000000568: { keptId: 2000000164, was: 'Hermine' },
  2000000569: { keptId: 2000000160, was: 'Hollandais' },
  2000000575: { keptId: 2000000163, was: 'Tête de Lion' },
  2000001044: { keptId: 2000000209, was: 'Brahma' },
  2000001072: { keptId: 2000000210, was: 'Poule du Sussex' },
  2000001073: { keptId: 2000000213, was: 'Orpington' },
  2000001075: { keptId: 2000000211, was: 'Wyandotte' },
  2000001093: { keptId: 2000000212, was: 'Leghorn' },
};

/** Noms scientifiques mal orthographiés (vérifiés dans la taxonomie de référence de GBIF). */
export const CORRECTED_SCIENTIFIC_NAMES: Readonly<Record<string, string>> = {
  'Serinus canaria domesticus': 'Serinus canaria domestica',
  'Trichopodus leeri': 'Trichopodus leerii',
};

/** Noms français corrigés des fiches gardées (nom d'origine faux ou moins usuel). */
export const RENAMED_SPECIES: Readonly<Record<number, string>> = {
  2153712: 'Mygale rose', // « Tarentule de Gordon »
  2370102: 'Cichlidé de Midas', // « Cichlidé perroquet » : c'est un hybride, un autre poisson
  2427573: 'Rainette verte', // « Rainette à doigts de cuivre »
  2446584: 'Gecko géant de Nouvelle-Calédonie', // « Gecko de l'ouest »
  2455644: 'Pantherophis emoryi', // « Serpent des blés »
  2455676: 'Couleuvre ratière', // « Serpent des blés de l'Ouest »
  5289002: 'Souris domestique', // « Souris blanche domestique »
  5289010: 'Souris grise', // « Souris Sylvestre »
  5289028: 'Gerbille de Mongolie', // « Gerbille »
  104093507: 'Coronelle girondine', // « Couleuvre de Vigneau »
  104232708: 'Scorpion languedocien', // « Scorpion des Pyrénées »
  2000000004: 'Bouledogue français', // « Bulldog Français »
  2000000033: 'Welsh Corgi Pembroke', // « Corgi Gallois »
  2000000037: 'Petit lévrier italien', // « Lévrier Whippet Italien »
  2000000042: 'American Staffordshire Terrier', // « Pitbull (American Staffordshire) »
  2000000064: 'Chien de Saint-Hubert', // « Bloodhound »
  2000000069: 'Berger des Shetland', // « Chien de Berger des Shetland »
  2000000070: "Chien d'eau portugais", // « Chien D’eau Portugais »
  2000000073: 'Cocker américain', // « Épagneul Cocker Américain »
  2000000076: 'Lévrier espagnol (Galgo)', // « Galgo Espagnol »
  2000000085: 'Berger hollandais', // « Néerlandais »
  2000000087: "Chien d'élan norvégien gris", // « Norvégien »
  2000000107: 'Braque de Weimar', // « Weimaraner »
  2000000109: 'Européen à poil court', // « Européen »
  2000000314: 'Chien croisé', // « Croisé »
  2000000154: 'Lapin nain bélier', // « Lapin Nain Bélier »
  2000000168: 'Lapin papillon anglais', // « Lapin Tacheté Anglais »
  2000000172: 'Lapin géant papillon', // « Lapin Géant Papillon »
  2000000967: 'Cinta Senese', // « Cinta Senese AOP » : l'appellation désigne la viande
};

/** Identifiant à utiliser pour une fiche demandée : la fiche gardée si la demandée a été retirée. */
export function currentSpeciesId(speciesId: number): number {
  return RETIRED_SPECIES[speciesId]?.keptId ?? speciesId;
}
