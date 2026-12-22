import type { PhotoKey } from '@/content/photos';

export const GUIDE_CATEGORIES = [
  { id: 'dogs', photo: 'dogGoldenRetriever', className: 'Mammalia' },
  { id: 'cats', photo: 'catStraw', className: 'Mammalia' },
  { id: 'rodents', photo: 'guineaPig', className: 'Mammalia' },
  { id: 'rabbits', photo: 'rabbitStraw', className: 'Mammalia' },
  { id: 'mammals', photo: 'horse', className: 'Mammalia' },
  { id: 'birds', photo: 'cockatiels', className: 'Aves' },
  { id: 'reptiles', photo: 'beardedDragon', className: 'Reptilia' },
  { id: 'amphibians', photo: 'axolotl', className: 'Amphibia' },
  { id: 'freshwater', photo: 'neonTetra', className: 'Actinopterygii' },
  { id: 'marine', photo: null, className: 'Actinopterygii' },
  { id: 'insects', photo: 'stickInsect', className: 'Insecta' },
  { id: 'arachnids', photo: 'emperorScorpion', className: 'Arachnida' },
] as const satisfies ReadonlyArray<{ id: string; photo: PhotoKey | null; className: string }>;

export type GuideCategory = (typeof GUIDE_CATEGORIES)[number]['id'];
export function isGuideCategory(value: string | null): value is GuideCategory {
  return GUIDE_CATEGORIES.some(({ id }) => id === value);
}
export function guidePath(speciesId?: number | string) {
  return speciesId == null ? '/guides' : `/guides?species=${encodeURIComponent(String(speciesId))}`;
}

export interface GuideSpecies {
  scientificName?: string;
  canonicalName?: string;
  class?: string;
  order?: string;
  profile?: { category?: string; subcategory?: string | null; scientificName?: string } | null;
}

/** Catégorie relue par la rédaction : elle passe avant la classe GBIF. */
const BY_PROFILE: Record<string, GuideCategory> = {
  mammifère: 'mammals', oiseau: 'birds', reptile: 'reptiles', amphibien: 'amphibians', insecte: 'insects', arachnide: 'arachnids',
};
/** GBIF n'a plus de classe « Reptilia » : lézards, serpents, tortues et crocodiles ont chacun la leur. */
const BY_CLASS: Record<string, GuideCategory> = {
  mammalia: 'mammals', aves: 'birds', amphibia: 'amphibians', insecta: 'insects', arachnida: 'arachnids',
  reptilia: 'reptiles', squamata: 'reptiles', testudines: 'reptiles', crocodylia: 'reptiles', sphenodontia: 'reptiles',
  diplopoda: 'insects', chilopoda: 'insects',
};
const FISH = /^(actinopterygii|chondrichthyes|elasmobranchii|holocephali|sarcopterygii|teleostei|poisson|fish)$/;
const CRUSTACEANS_AND_MOLLUSCS = /^(malacostraca|branchiopoda|gastropoda|bivalvia|cephalopoda)$/;
const FRESHWATER_SHRIMPS = /^(neocaridina|caridina)\b/;

const nameOf = (species: GuideSpecies) => (species.profile?.scientificName || species.scientificName || species.canonicalName || '').trim().toLowerCase();
const taxaOf = (species: GuideSpecies) => [species.class, species.profile?.category].map((value) => (value ?? '').trim().toLowerCase());

/** Guide d'une espèce, ou `null` quand la taxonomie ne suffit pas : un poisson ne dit pas la salinité de son eau. */
export function guideCategoryForSpecies(species: GuideSpecies): GuideCategory | null {
  const name = nameOf(species);
  if (/^canis (lupus familiaris|familiaris)(?:\s|$)/.test(name)) return 'dogs';
  if (/^felis (catus|silvestris catus)(?:\s|$)/.test(name)) return 'cats';
  if (/^oryctolagus cuniculus(?:\s|$)/.test(name)) return 'rabbits';
  if (/^(cavia|cricetulus|mesocricetus|phodopus|meriones|mus musculus|rattus|chinchilla|octodon)\b/.test(name)) return 'rodents';
  // Classées « insecte » dans nos fiches, ces crevettes vivent en aquarium.
  if (FRESHWATER_SHRIMPS.test(name)) return 'freshwater';
  const [speciesClass, category] = taxaOf(species);
  return BY_PROFILE[category] ?? (species.order?.toLowerCase() === 'isopoda' ? 'insects' : BY_CLASS[speciesClass]) ?? null;
}

/** Milieux à proposer quand l'espèce ne suffit pas à choisir son guide. */
export function guideChoicesForSpecies(species: GuideSpecies): GuideCategory[] {
  const taxa = taxaOf(species);
  if (taxa.some((value) => FISH.test(value))) return ['freshwater', 'marine'];
  if (taxa.some((value) => CRUSTACEANS_AND_MOLLUSCS.test(value))) return ['freshwater', 'marine', 'insects'];
  return GUIDE_CATEGORIES.map(({ id }) => id);
}
