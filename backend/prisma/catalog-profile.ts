import { CORRECTED_SCIENTIFIC_NAMES, RENAMED_SPECIES } from '../src/species/retired-species';

/** Mots des descriptions Wikidata qui ne disent que la nature de la fiche (« race de chiens »). */
const GENERIC_WORDS = new Set(
  (
    'une race races variété espèce espece ancienne rameau nom animal oiseau de d des domestique domestiques ' +
    'chien chiens chat chats lapin lapins cheval chevaux poney poneys poule poules pigeon pigeons canard canards ' +
    'oie oies dinde dindes dindon dindons mouton moutons chèvre chèvres porc porcs cochon cochons ' +
    'bovine bovines ovine ovines caprine porcine canine équine féline'
  ).split(' '),
);

/**
 * Description d'une fiche : null si elle n'apprend rien, sinon une phrase (majuscule et point ;
 * Wikidata donne « race ovine de France »).
 */
export function catalogDescription(text: string | null | undefined): string | null {
  const value = text?.trim();
  if (!value) return null;
  const words = value.toLowerCase().replace(/[.,]/g, '').split(/[\s']+/);
  if (words.every((word) => GENERIC_WORDS.has(word))) return null;
  const sentence = value[0].toUpperCase() + value.slice(1);
  return /[.…!?»)]$/.test(sentence) ? sentence : `${sentence}.`;
}

/** Nom, nom scientifique et description tels qu'ils entrent en base : corrections du catalogue appliquées. */
export function catalogProfile(entry: {
  speciesId: number;
  commonNameFr: string;
  scientificName: string;
  description?: string | null;
}): { commonNameFr: string; scientificName: string; description: string | null } {
  return {
    commonNameFr: RENAMED_SPECIES[entry.speciesId] ?? tidyFrenchName(entry.commonNameFr),
    scientificName: CORRECTED_SCIENTIFIC_NAMES[entry.scientificName] ?? entry.scientificName,
    description: catalogDescription(entry.description),
  };
}

/** Adjectifs et noms communs qui prennent une minuscule à l'intérieur d'un nom français. */
const LOWERCASE_WORDS = new Set(
  (
    'abyssinien ailes allemand allemande américain américaine ancien anglais arboricole ardennaise argentin argenté ' +
    'arlequin asiatique australien autrichien barbu barbue basque beauté beige berger belge bernois blanc blanche bleu bleue ' +
    'bolonais bottée bouclé bourbonnais bouvier bovine brabançon brésilien bronzé bruxellois bâton bélier ' +
    'calopsite canadien casqué castillane ceinturée centrale chair chant chanteur chasse chien chinois chocolat ' +
    'clown col colorée colorées combat combattant coréen cou couleur cour courte crinière croate crème créole crête ' +
    'cuivré danois danoise domestique doré doux dur égyptien empereur espagnol européen face fauve feu finlandais ' +
    'finnois français française frisé galicienne gantois gascon gris grise grisonne géant hermine hollandais ' +
    'hollandaise hongrois huppé huppée hyacinthe ibérique indien irlandais islandais islandaise italien japonais ' +
    'laineux langue laveur lion long longue lunettes léopard malais maltais mandarin marron mexicain mignon moderne ' +
    'mongol montagne montagnes moyen myotonique méditerranéenne méridionale nain naine napolitain nigériane noir noire norvégien nu ' +
    'néerlandais néon occidentale omnicolore ondulé orange oreilles oriental orientale paon pattes peinte perlé ' +
    'pie plaine pigeon poil polonais polonaise porcelaine porcine poule poules précoce péruvien raies religieuse ' +
    'rhénan rosâtre rouge rouges roumain roux royal russe sable sarde serbe sibérien slovaque soie sonnette ' +
    'suisse suédois taureau tchèque tchécoslovaque tibétain tigre tête turc ukrainien vert verte vertes viande ' +
    'vietnamien yougoslave écossais été'
  ).split(' '),
);
/** Nom anglais, espagnol ou néerlandais gardé tel quel (« Orpington Blue », « Royal Palm »). */
const FOREIGN_WORDS =
  /\b(Black|Blue|Breasted|Brown|Bull|Bully|Chicken|Coated|Domestic|Duck|Face|Fino|Flight|Fold|Forest|Giant|Goat|Grey|Guard|Haired|Hairless|High|Hill|Hog|Horn|Horse|Mountain|New|Of|Old|Palm|Pig|Rabbit|Racer|Red|Sable|Saddle\w*|Sheep|Shorthair|Show|Spotted|Valley|White\w*|Wooly)\b/;

const isPlace = (before: string, word: string): boolean =>
  (word === 'suisse' && / de $/.test(before)) || (word === 'bourbonnais' && / du $/.test(before)) || (word === 'basque' && /Pays $/.test(before));

/**
 * Typographie d'un nom français : apostrophe droite, élision et adjectifs en minuscule après le
 * premier mot (« Berger Allemand » → « Berger allemand », « Chien D’eau » → « Chien d'eau »). Un
 * nom de lieu (« du Bourbonnais », « de Suisse », « Pays Basque ») garde sa capitale.
 */
export function tidyFrenchName(name: string): string {
  const tidy = name
    .replace(/’/g, "'")
    .replace(/ (D|L)'/g, (_m, letter: string) => ` ${letter.toLowerCase()}'`)
    .replace(/\bFrancais(e?)\b/g, 'Français$1')
    .replace(/\bEgyptien\b/g, 'Égyptien');
  if (FOREIGN_WORDS.test(tidy)) return tidy;
  return tidy.replace(/(?<=[ (-])\p{Lu}[\p{L}]*/gu, (word, offset: number) => {
    const lower = word.toLowerCase();
    return LOWERCASE_WORDS.has(lower) && !isPlace(tidy.slice(0, offset), lower) ? lower : word;
  });
}
