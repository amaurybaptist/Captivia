/**
 * Recherche du catalogue : texte indexé (`SpeciesProfile.searchText`) et lecture de la requête.
 * Fonctions pures, partagées par l'API, les imports et les tests. La migration
 * 20261222120000_species_reviews_and_search refait le même calcul en SQL pour les fiches déjà en
 * base ; un test compare les deux.
 *
 * `searchText` a trois parties séparées par « | » :
 *   1. les noms de la fiche (français, autres langues, alias, nom latin) ;
 *   2. ceux de l'espèce parente d'une race (« chien » mène au Beagle) ;
 *   3. les mots de groupe (« ~serpent; »), comparés en entier : « ara » n'amène pas d'araignée.
 * Dans 1 et 2, chaque mot est précédé d'une espace (recherche par début de mot) et chaque nom est
 * répété sans espace, entre « = » et « ; » : égalité exacte, et « cochon dinde » ou
 * « bergerallemand » retrouvent leur fiche.
 */
import { foldWords } from './fold-words';
import { SPECIES_ALIASES } from './species-aliases';
import { CATEGORY_WORDS, GROUP_WORDS, speciesGroup } from './species-groups';
import { RETIRED_SPECIES } from './retired-species';

/** Articles et prépositions des six langues : exigés, ils écarteraient « chien eau portugais ». */
const STOP_WORDS = new Set(
  'a au aux d de del della der des di die do dos du e el en et l la las le les los of the to und y'.split(
    ' ',
  ),
);

/** Pluriel simple ramené au singulier (« lapins », « oiseaux ») ; la recherche va par préfixe. */
function stem(word: string): string {
  return word.length > 3 && /[sx]$/.test(word) ? word.slice(0, -1) : word;
}

export interface SearchTerm {
  /** Mot tel que tapé. */
  word: string;
  /** Le même au singulier : c'est lui qui est cherché comme début d'un mot. */
  stem: string;
}

export interface SearchQuery {
  /** Mots tous exigés (sans les articles). */
  terms: SearchTerm[];
  /** Requête sans espace, telle quelle et au singulier (égalité avec un nom). */
  compact: string[];
}

export function parseSearchQuery(query: string): SearchQuery {
  const all = foldWords(query).slice(0, 8);
  const meaningful = all.filter((w) => !STOP_WORDS.has(w));
  const words = new Set(meaningful.length > 0 ? meaningful : all);
  return {
    terms: [...words].map((word) => ({ word, stem: stem(word) })),
    compact: all.length
      ? [...new Set([all.join(''), all.map(stem).join('')])]
      : [],
  };
}

export interface SearchableSpecies {
  speciesId: number;
  commonNameFr: string;
  scientificName: string;
  category: string;
  subcategory?: string | null;
  /** Noms des autres langues (`SpeciesName`). */
  names?: readonly string[];
}

/** Anciens noms des fiches en double, gardés cherchables sur la fiche conservée. */
const FORMER_NAMES = Object.values(RETIRED_SPECIES).reduce<
  Record<number, string[]>
>((map, { keptId, was }) => {
  (map[keptId] ??= []).push(was);
  return map;
}, {});

function nameSegment(names: readonly string[]): string {
  const folded = [
    ...new Set(names.map((n) => foldWords(n).join(' ')).filter(Boolean)),
  ];
  const words = [...new Set(folded.flatMap((n) => n.split(' ')))];
  const compact = [...new Set(folded.map((n) => n.replace(/ /g, '')))];
  if (words.length === 0) return ' ';
  return ` ${words.join(' ')} ${compact.map((c) => `=${c};`).join('')}`;
}

/** Texte de recherche d'une fiche ; `parent` : l'espèce d'une race. */
export function buildSearchText(
  species: SearchableSpecies,
  parent?: SearchableSpecies | null,
): string {
  const own = nameSegment([
    species.commonNameFr,
    ...(SPECIES_ALIASES[species.speciesId] ?? []),
    ...(FORMER_NAMES[species.speciesId] ?? []),
    ...(species.names ?? []),
    species.scientificName,
  ]);
  const parentNames = parent
    ? (SPECIES_ALIASES[parent.speciesId] ?? [
        parent.commonNameFr,
        ...(parent.names ?? []),
      ])
    : [];
  const group = speciesGroup(species.scientificName, species.subcategory);
  const groupWords = [
    ...(group ? GROUP_WORDS[group] : []),
    ...(CATEGORY_WORDS[species.category] ?? []),
  ].flatMap(foldWords);
  return [
    own,
    nameSegment(parentNames),
    [...new Set(groupWords)].map((w) => `~${w};`).join(''),
  ].join('|');
}
