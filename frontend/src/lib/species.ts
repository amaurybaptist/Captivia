/**
 * Espèces : photo sous licence libre, groupes de recherche, noms et rang (fiche espèce et recherche
 * de l'app). Fonctions pures, sans dépendance à React ni au réseau (testées dans __tests__/species.test.ts).
 */
import { toIucnCategory, type IucnCategory } from '@/components/ui/Badge';
import { silhouetteKindOf, type SilhouetteKind } from '@/components/ui/AnimalSilhouette';
import { isAllowedRemoteImage } from '@/lib/csp';

/* -------------------------------------------------------------------------- */
/* Photo d'espèce (GET /species/:id/media, médias GBIF)                        */
/* -------------------------------------------------------------------------- */

/** Média tel que renvoyé par l'API (transformation de GET gbif /species/:key/media). */
export interface SpeciesMediaItem {
  type?: string | null;
  format?: string | null;
  creator?: string | null;
  identifier?: string | null;
  url?: string | null;
  /** Page source du média (fiche iNaturalist, Wikimedia Commons…), quand GBIF la fournit. */
  references?: string | null;
  title?: string | null;
  license?: string | null;
}

/** Licence libre reconnue : libellé court affiché et texte officiel. */
export interface FreeLicense {
  label: string;
  url: string;
}

/** Photo affichable : source, auteur et licence libre vérifiés. */
export interface SpeciesPhoto {
  src: string;
  srcSet?: string;
  sources?: { type: string; srcSet: string }[];
  author: string;
  license: FreeLicense;
  /** Page à laquelle renvoie le crédit (page source, à défaut le fichier lui-même). */
  sourceUrl: string;
}

const CC_VERSION = /\b([1-4]\.0)\b/;

/**
 * Reconnaît une licence libre compatible avec l'affichage et le recadrage (DESIGN.md § 7) :
 * CC0, marque du domaine public, CC BY et CC BY-SA. Refuse NC, ND, « tous droits réservés » et
 * toute valeur inconnue. Accepte les URL Creative Commons (forme habituelle chez GBIF) comme les
 * libellés courts (« CC-BY-SA 4.0 », « CC0 »).
 */
export function parseFreeLicense(raw: string | null | undefined): FreeLicense | null {
  if (!raw) return null;
  const value = raw.trim().toLowerCase();
  if (!value) return null;
  // Clauses non commerciales ou sans modification : incompatibles avec la diffusion dans l'app.
  if (/(^|[^a-z])(nc|nd)([^a-z]|$)|noncommercial|non-commercial|noderiv/.test(value)) {
    return null;
  }
  if (/all rights reserved|tous droits/.test(value)) return null;

  if (/publicdomain\/zero|(^|[^a-z])cc0([^a-z]|$)|cc-zero/.test(value)) {
    return { label: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' };
  }
  if (/publicdomain\/mark|public domain|domaine public|(^|[^a-z])pdm([^a-z]|$)/.test(value)) {
    return { label: 'PDM 1.0', url: 'https://creativecommons.org/publicdomain/mark/1.0/' };
  }

  const version = value.match(CC_VERSION)?.[1] ?? '4.0';
  const byUrl = value.match(/licenses\/(by(?:-sa)?)\//)?.[1];
  const byLabel = value.match(/(?:^|[^a-z])cc[\s_-]*(by(?:[\s_-]*sa)?)(?:[^a-z]|$)/)?.[1];
  const kind = (byUrl ?? byLabel)?.replace(/[\s_]+/g, '-');
  if (kind === 'by') return { label: `CC BY ${version}`, url: `https://creativecommons.org/licenses/by/${version}/` };
  if (kind === 'by-sa') return { label: `CC BY-SA ${version}`, url: `https://creativecommons.org/licenses/by-sa/${version}/` };
  return null;
}

/** URL https d'une ressource externe (http est relevé en https : la page est servie en https). */
function httpsUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol === 'http:') url.protocol = 'https:';
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function isStillImage(item: SpeciesMediaItem): boolean {
  const type = (item.type ?? '').toLowerCase();
  const format = (item.format ?? '').toLowerCase();
  if (format) return format.startsWith('image/');
  return type === 'stillimage' || type === 'image' || type === 'photo';
}

/**
 * Première photo affichable d'une réponse /species/:id/media : image fixe, URL https servie par
 * un hôte autorisé en img-src (SPECIES_IMAGE_HOSTS, src/lib/csp.ts), auteur renseigné et licence
 * libre reconnue. Sans tout cela, `null` : la fiche montre la silhouette.
 */
export function pickSpeciesPhoto(media: unknown): SpeciesPhoto | null {
  const items = Array.isArray(media)
    ? media
    : media && typeof media === 'object' && Array.isArray((media as { results?: unknown }).results)
      ? (media as { results: unknown[] }).results
      : [];
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as SpeciesMediaItem;
    if (!isStillImage(item)) continue;
    const author = typeof item.creator === 'string' ? item.creator.trim() : '';
    const license = parseFreeLicense(item.license);
    const src = httpsUrl(item.identifier ?? item.url);
    if (!author || !license || !src || !isAllowedRemoteImage(src)) continue;
    return { src, author, license, sourceUrl: httpsUrl(item.references) ?? src };
  }
  return null;
}

/** Où la photo a été trouvée : la bibliothèque du site d'origine, ou GBIF pour celles de l'API. */
export function photoSourceName(photo: SpeciesPhoto): string {
  if (!photo.src.startsWith('/')) return 'GBIF';
  try {
    const host = new URL(photo.sourceUrl).hostname.replace(/^www\./, '');
    if (host === 'commons.wikimedia.org') return 'Wikimedia Commons';
    return host.endsWith('inaturalist.org') ? 'iNaturalist' : host;
  } catch {
    return 'Wikimedia Commons';
  }
}

/* -------------------------------------------------------------------------- */
/* Groupes (filtres de la recherche)                                           */
/* -------------------------------------------------------------------------- */

/** Groupe proposé en filtre : classe GBIF envoyée à l'API (`class`), catégorie des profils Captivia. */
export interface SpeciesGroup {
  id: 'mammals' | 'birds' | 'reptiles' | 'amphibians' | 'fish' | 'insects' | 'arachnids';
  gbifClass: string;
  /** Catégorie des fiches Captivia (SpeciesProfile.category). */
  category: string;
  silhouette: SilhouetteKind;
}

export const SPECIES_GROUPS: readonly SpeciesGroup[] = [
  { id: 'mammals', gbifClass: 'Mammalia', category: 'mammifère', silhouette: 'mammal' },
  { id: 'birds', gbifClass: 'Aves', category: 'oiseau', silhouette: 'bird' },
  { id: 'reptiles', gbifClass: 'Reptilia', category: 'reptile', silhouette: 'reptile' },
  { id: 'amphibians', gbifClass: 'Amphibia', category: 'amphibien', silhouette: 'amphibian' },
  { id: 'fish', gbifClass: 'Actinopterygii', category: 'poisson', silhouette: 'fish' },
  { id: 'insects', gbifClass: 'Insecta', category: 'insecte', silhouette: 'invertebrate' },
  { id: 'arachnids', gbifClass: 'Arachnida', category: 'arachnide', silhouette: 'spider' },
];

export function speciesGroupById(id: string | null | undefined): SpeciesGroup | null {
  return SPECIES_GROUPS.find((g) => g.id === id) ?? null;
}

/** Classes publiées par GBIF pour des animaux de nos groupes : « Reptilia » y est éclatée en ordres. */
const CLASS_ALIASES: Record<string, SpeciesGroup['id']> = {
  squamata: 'reptiles',
  testudines: 'reptiles',
  crocodylia: 'reptiles',
  sphenodontia: 'reptiles',
  elasmobranchii: 'fish',
  chondrichthyes: 'fish',
  holocephali: 'fish',
  sarcopterygii: 'fish',
};

/** Groupe d'une espèce d'après sa classe GBIF ou sa catégorie Captivia. */
export function speciesGroupOf(value: { class?: string | null; category?: string | null }): SpeciesGroup | null {
  const cls = value.class?.trim().toLowerCase();
  const category = value.category?.trim().toLowerCase();
  return (
    SPECIES_GROUPS.find((g) => (cls && g.gbifClass.toLowerCase() === cls) || (category && g.category === category)) ??
    speciesGroupById(cls ? CLASS_ALIASES[cls] : null)
  );
}

/**
 * Libellé du groupe au singulier (« Reptile »). Crevettes et escargots, rangés avec les insectes
 * dans le catalogue, n'en sont pas : « Invertébré ».
 */
export function groupLabelKey(group: SpeciesGroup, silhouette: SilhouetteKind): string {
  return group.id === 'insects' && silhouette !== 'invertebrate' ? 'home.taxonomy.Invertebrate' : `home.taxonomy.${group.gbifClass}`;
}

/* -------------------------------------------------------------------------- */
/* Résultats de recherche et noms                                              */
/* -------------------------------------------------------------------------- */

/** Noms courants sourcés, par langue de l'app (le français est le nom de la fiche). */
export type SpeciesNames = Partial<Record<string, string>>;

/** Résultat de GET /species/search, normalisé (profils Captivia ou recherche GBIF). */
export interface SpeciesSummary {
  id: number;
  /** Nom vernaculaire français, s'il existe. */
  commonNameFr?: string;
  /** Noms dans les autres langues, s'il en existe de fiables. */
  names?: SpeciesNames;
  /** Binôme latin, sans l'autorité. */
  latin: string;
  group: SpeciesGroup | null;
  silhouette: SilhouetteKind;
  iucn: IucnCategory | null;
  /** Inscrite sur la liste des espèces exotiques envahissantes de l'Union. */
  euInvasive: boolean;
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

export function speciesNamesOf(raw: unknown): SpeciesNames {
  if (!raw || typeof raw !== 'object') return {};
  return Object.fromEntries(Object.entries(raw).filter((entry): entry is [string, string] => str(entry[1]) !== undefined));
}

/**
 * Deux formes coexistent : les profils Captivia (`vernacularName`, `category`, `scientificName`
 * = binôme, `canonicalName` = nom français) et la recherche GBIF (`vernacularNames[]`, `class`,
 * `canonicalName` = binôme, `scientificName` avec l'autorité).
 */
export function normalizeSpeciesResult(raw: unknown): SpeciesSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.key !== 'number' || !str(r.scientificName)) return null;
  const isProfile = 'category' in r || 'vernacularName' in r;
  const vernacular = Array.isArray(r.vernacularNames) ? str(r.vernacularNames[0]) : undefined;
  const latin = isProfile ? str(r.scientificName)! : (str(r.canonicalName) ?? str(r.scientificName)!);
  const commonNameFr = isProfile ? str(r.vernacularName) : vernacular;
  return {
    id: r.key,
    commonNameFr: commonNameFr && commonNameFr !== latin ? commonNameFr : undefined,
    names: speciesNamesOf(r.names),
    latin,
    group: speciesGroupOf({ class: str(r.class), category: str(r.category) }),
    silhouette: silhouetteKindOf(str(r.group), str(r.class), str(r.category)),
    iucn: iucnCategoryOf(str(r.iucnStatus)),
    euInvasive: r.euInvasive === true,
  };
}

/** Code UICN d'une valeur d'API (« LC », « Least Concern », « LEAST_CONCERN »). */
export function iucnCategoryOf(value: string | null | undefined): IucnCategory | null {
  return value ? toIucnCategory(value.replace(/_/g, ' ')) : null;
}

export interface SpeciesDisplayName {
  name: string;
  /** `la` : aucun nom courant ; `fr` : nom français montré dans une autre langue, faute de traduction. */
  lang?: 'fr' | 'la';
  /** Le nom affiché est le nom latin : il ne se répète pas en sous-titre. */
  isLatin: boolean;
  latin: string;
}

/**
 * Nom d'une espèce ou d'une race, la même règle sur tous les écrans : le nom dans la langue de
 * l'app s'il existe, sinon le nom français (à baliser `lang="fr"`, avec le nom latin à côté), sinon
 * le nom latin. Jamais de nom traduit par nos soins.
 */
export function speciesDisplayName(
  locale: string,
  commonNameFr: string | null | undefined,
  latin: string,
  names?: SpeciesNames | null,
): SpeciesDisplayName {
  const own = locale === 'fr' ? commonNameFr : names?.[locale];
  const name = own?.trim() || commonNameFr?.trim();
  if (!name || sameName(name, latin)) return { name: latin, lang: 'la', isLatin: true, latin };
  return { name, ...(locale !== 'fr' && !own?.trim() ? { lang: 'fr' as const } : {}), isLatin: false, latin };
}

/** Deux noms identiques à la casse et aux espaces près (« Abyssin » / « abyssin ») : à n'afficher qu'une fois. */
export function sameName(a: string | null | undefined, b: string | null | undefined): boolean {
  const norm = (v: string | null | undefined) => (v ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  return norm(a) !== '' && norm(a) === norm(b);
}

/** Sépare l'autorité taxonomique du nom scientifique : « Boa constrictor Linnaeus, 1758 » → « Linnaeus, 1758 ». */
export function authorityOf(scientificName: string | null | undefined, latin: string): string | undefined {
  const full = scientificName?.trim();
  if (!full || !full.startsWith(latin)) return undefined;
  const rest = full.slice(latin.length).trim();
  return rest || undefined;
}

/** Les speciesId ≥ 2 000 000 001 sont des races (identifiants Captivia), absentes de GBIF. */
export function isGbifKey(id: number | null | undefined): boolean {
  return typeof id === 'number' && Number.isInteger(id) && id > 0 && id < 2_000_000_001;
}

/** Rangs taxonomiques traduits (`species.rank.*`) ; un rang inconnu n'est pas affiché brut. */
export const KNOWN_RANKS = ['KINGDOM', 'PHYLUM', 'CLASS', 'ORDER', 'FAMILY', 'GENUS', 'SPECIES', 'SUBSPECIES', 'VARIETY', 'BREED'] as const;
export type SpeciesRank = (typeof KNOWN_RANKS)[number];

/** Espèces domestiques dont les entrées propres à Captivia sont des races. */
const DOMESTIC_WITH_BREEDS = new Set([
  'canis lupus familiaris',
  'canis familiaris',
  'felis catus',
  'oryctolagus cuniculus',
  'cavia porcellus',
  'equus ferus caballus',
  'equus asinus',
  'bos taurus',
  'ovis aries',
  'capra aegagrus hircus',
  'sus scrofa domesticus',
  'gallus gallus domesticus',
  'columba livia domestica',
  'anas platyrhynchos domesticus',
  'anser anser domesticus',
  'meleagris gallopavo',
  'carassius auratus',
]);

/**
 * Rang affiché. Une entrée propre à Captivia n'est une race que chez une espèce domestique : la
 * tortue de Floride (`Trachemys scripta`) reste une espèce, déduite de son nom latin.
 */
export function speciesRankOf(rank: string | null | undefined, id: number, latin?: string | null): SpeciesRank | null {
  if (!isGbifKey(id)) {
    const name = latin?.trim().toLowerCase() ?? '';
    if (DOMESTIC_WITH_BREEDS.has(name)) return 'BREED';
    if (!/^[a-z-]+( [a-z-]+){1,2}$/.test(name)) return null;
    return name.split(' ').length === 2 ? 'SPECIES' : 'SUBSPECIES';
  }
  const value = rank?.trim().toUpperCase();
  return (KNOWN_RANKS as readonly string[]).includes(value ?? '') ? (value as SpeciesRank) : null;
}
