/**
 * Données de la fiche espèce, telles que renvoyées par l'API (GET /species/:id et ses
 * sous-ressources). Les sections éditoriales sont les lignes Prisma (SpeciesFeeding,
 * SpeciesHabitat…) ; quelques anciens noms de champs restent acceptés (`spaceRequirements`,
 * `difficulty`…) pour les fiches et jeux d'essai antérieurs.
 */
import type { SpeciesReproduction } from '@/lib/api';
import type { SpeciesNames } from '@/lib/species';

/** Espèce dont une race reprend des repères, faute d'en avoir de propres. */
export interface InheritedFrom {
  speciesId: number;
  commonNameFr?: string | null;
  scientificName: string;
  names?: SpeciesNames | null;
}

/** Inscription sur la liste des espèces exotiques envahissantes de l'Union (texte officiel daté). */
export interface EuInvasiveNotice {
  version: string;
  url: string;
}

/** Source citée par une section éditoriale. */
export interface SourceRef {
  type?: string;
  url?: string;
  title?: string;
}

export interface FoodEntry {
  name?: string;
  frequency?: string;
  notes?: string;
  reason?: string;
}

export interface SpeciesFeeding {
  /** Langue du texte servi (`fr` tant qu'il n'est pas traduit). */
  locale?: string;
  dietType?: string | null;
  mealFrequency?: string | null;
  feedingFrequency?: string | null;
  recommendedFoods?: FoodEntry[] | string | null;
  foodsToAvoid?: FoodEntry[] | string | null;
  avoidedFoods?: FoodEntry[] | string | null;
  specificNeeds?: string | null;
  sources?: SourceRef[] | null;
}

export interface SpeciesHabitat {
  locale?: string;
  habitatType?: string | null;
  tempMin?: number | null;
  tempMax?: number | null;
  humidityMin?: number | null;
  humidityMax?: number | null;
  minSpaceSize?: string | null;
  lightNeeds?: string | null;
  activityEnrichment?: string | null;
  hygieneNotes?: string | null;
  costEstimate?: string | null;
  /** Anciens champs texte. */
  spaceRequirements?: string | null;
  lighting?: string | null;
  enrichment?: string | null;
  sources?: SourceRef[] | null;
}

export interface SpeciesBehavior {
  locale?: string;
  generalBehavior?: string | null;
  sociability?: string | null;
  difficultyLevel?: string | null;
  difficulty?: string | null;
  compatibilityWithChildren?: string | null;
  compatibilityWithOtherAnimals?: string | null;
  compatibility?: string | null;
  sources?: SourceRef[] | null;
}

export interface SpeciesData {
  key?: number;
  scientificName: string;
  canonicalName?: string;
  rank?: string;
  iucnStatus?: string;
  kingdom?: string;
  phylum?: string;
  class?: string;
  order?: string;
  family?: string;
  genus?: string;
  distribution?: string | string[];
  /** Noms sourcés dans les autres langues (`{}` : aucun). */
  names?: SpeciesNames | null;
  /** Animal courant (« dog », « snake »…) : silhouette. */
  group?: string | null;
  euInvasive?: EuInvasiveNotice | null;
  /** Taxon GBIF dont la classification est affichée ; `null` : aucun rapprochement sûr. */
  gbifKey?: number | null;
  /** Enregistrée depuis GBIF par un utilisateur : aucun texte de Captivia. */
  outsideCatalog?: boolean;
  /** Sections reprises de l'espèce par une race. */
  inheritedFrom?: (InheritedFrom & { sections?: string[] }) | null;
  /** Date de la dernière relecture éditoriale de la fiche (ISO), `null` si elle n'a pas été vérifiée. */
  lastReviewedAt?: string | null;
  profile?: {
    speciesId?: number;
    sourceUrl?: string | null;
    commonNameFr?: string;
    scientificName?: string;
    category?: string;
    subcategory?: string | null;
    domesticationType?: string;
    description?: string | null;
  } | null;
  habitat?: SpeciesHabitat | null;
  behavior?: SpeciesBehavior | null;
  feeding?: SpeciesFeeding | null;
}

export interface Disease {
  name: string;
  symptoms?: string;
  prevention?: string;
  whenToConsult?: string;
  needsReview?: boolean;
}

export interface HealthData {
  editorial?: {
    diseases?: Disease[];
    sources?: SourceRef[];
    contentLocale?: string;
    needsReview?: boolean;
  } | null;
  inheritedFrom?: InheritedFrom | null;
  pubmed?: Array<{ pmid: string; title: string; journal?: string; pubDate?: string; url?: string }>;
  needsReview?: boolean;
}

export interface LegislationItem {
  country: string;
  /** `null` tant que le statut n'a pas été relu. */
  status?: string | null;
  details?: {
    citesAppendix?: string | null;
    euAnnex?: string | null;
    permits?: string[];
    restrictions?: string[];
    /** Statut issu de l'enrichissement automatique, pas encore relu. */
    needsReview?: boolean;
  } | null;
  sources?: string[];
  needsReview?: boolean;
}

export interface LegislationData {
  editorial?: LegislationItem[];
  euInvasive?: EuInvasiveNotice | null;
}

export interface EquipmentRecommendation {
  id: string;
  category: string;
  label: string;
  labelKey?: string;
  size?: string | null;
}

export interface EquipmentData {
  recommendations?: EquipmentRecommendation[];
  sources?: Array<SourceRef | string>;
}

export type ReproductionData = Omit<SpeciesReproduction, 'speciesId'> & {
  speciesId?: number;
  locale?: string;
  sources?: SourceRef[] | null;
  inheritedFrom?: InheritedFrom | null;
};

export interface SpeciesSheet {
  species: SpeciesData;
  health: HealthData | null;
  legislation: LegislationData | null;
  equipment: EquipmentData | null;
  reproduction: ReproductionData | null;
}
