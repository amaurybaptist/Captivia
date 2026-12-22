import {
  HttpException,
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { GbifService } from '../external/gbif.service';
import { SpeciesTransformerService } from '../transformers/species-transformer.service';
import { SpeciesProfileService } from './species-profile.service';
import { Media } from '../transformers/data-transformer.interface';
import type {
  GbifDistribution,
  GbifIucn,
  GbifMatch,
  GbifMetrics,
  GbifOccurrenceCount,
  GbifSpecies,
} from '../external/gbif.types';
import { euInvasiveNotice, type EuInvasiveNotice } from './eu-invasive-species';
import { foldWords } from './fold-words';
import { currentSpeciesId } from './retired-species';
import { parseSearchQuery } from './species-search';
import { speciesGroup, type SpeciesGroup } from './species-groups';
import { isBreedId } from './species-parent';
import type {
  ReproductionDetail,
  SectionsInheritedFrom,
  SpeciesNames,
} from './species-profile.service';
import type {
  SpeciesBehavior,
  SpeciesFeeding,
  SpeciesHabitat,
  SpeciesProfile,
} from '@prisma/client';
import {
  isUpstreamError,
  isUpstreamNotFound,
  toUpstreamHttpException,
  upstreamUnavailable,
} from '../external/http/external-errors';

/**
 * Résultat de recherche : fiche locale (`ProfileSearchItem`) ou espèce GBIF
 * transformée (`TransformedSpecies`). Seuls les champs communs ou lus par les
 * appelants sont décrits.
 */
export interface SpeciesSearchItem {
  key?: number;
  name?: string;
  canonicalName?: string;
  scientificName?: string;
  vernacularNames?: unknown[];
  /** Noms sourcés dans les autres langues (fiche locale). */
  names?: SpeciesNames;
  group?: SpeciesGroup | null;
  /** Inscrite sur la liste des espèces exotiques envahissantes de l'Union. */
  euInvasive?: boolean;
  media?: unknown[];
  iucnStatus?: string;
  metrics?: { usage?: number };
  occurrenceCount?: number;
}

export interface SpeciesSearchResponse {
  results: SpeciesSearchItem[];
  total: number;
  source?: string;
  /** Recherche locale sans résultat : fiches au nom approchant, à présenter comme des suggestions. */
  suggestions?: SpeciesSearchItem[];
  cachedAt?: Date;
  /** GBIF indisponible : résultat local (éventuellement vide), non mis en cache. */
  degraded?: boolean;
  /** Réponse servie depuis le cache périmé. */
  stale?: boolean;
}

/** Fiche espèce détaillée (profil local et/ou taxonomie GBIF). */
export interface SpeciesDetail {
  key: number;
  name: string | undefined;
  canonicalName: string | undefined;
  scientificName: string;
  rank: string;
  kingdom: string;
  phylum: string;
  class: string;
  order: string;
  family: string;
  genus: string;
  status: string;
  vernacularNames: string[];
  /** Noms sourcés dans les autres langues (vide : aucun nom fiable, afficher le nom français). */
  names: SpeciesNames;
  /** Animal courant (chien, serpent, tortue…), null sans groupe usuel. */
  group: SpeciesGroup | null;
  /** Inscription sur la liste des espèces exotiques envahissantes de l'Union (null : non). */
  euInvasive: EuInvasiveNotice | null;
  iucnStatus: string | undefined;
  distributions: never[];
  media: never[];
  metrics: Record<string, never>;
  occurrenceCount: number;
  source: 'profile' | 'gbif';
  /** W5-04 — date de la dernière vérification éditoriale (ISO 8601) ; null = jamais vérifiée. */
  lastReviewedAt: Date | null;
  /** Sans `searchText`, l'index de recherche : du texte interne, inutile au site. */
  profile: Omit<SpeciesProfile, 'searchText'> | null;
  feeding: SpeciesFeeding | null | undefined;
  habitat: SpeciesHabitat | null | undefined;
  behavior: SpeciesBehavior | null | undefined;
  /** Race : sections reprises de l'espèce parente (null : aucune). */
  inheritedFrom: SectionsInheritedFrom | null;
  /** Clé GBIF du taxon dont la classification est affichée (null : aucune classification fiable). */
  gbifKey: number | null;
  /** Fiche enregistrée depuis GBIF ou choisie dans GBIF : pas de contenu rédigé par Captivia. */
  outsideCatalog: boolean;
  /** Fiche renvoyée sans taxonomie (GBIF indisponible), non mise en cache. */
  degraded?: boolean;
  /** Fiche servie depuis le cache périmé. */
  stale?: boolean;
}

/** Classification GBIF retenue pour une fiche locale (cohérente avec son nom scientifique). */
interface ResolvedTaxon {
  key: number;
  rank: string;
  kingdom: string;
  phylum: string;
  class: string;
  order: string;
  family: string;
  genus: string;
  iucnStatus?: string;
}

/** Durée de cache de la clé GBIF résolue d'une fiche locale (7 jours). */
const TAXON_CACHE_TTL = 7 * 24 * 3600;

/** Rangs acceptés pour un rapprochement par nom (pas de genre ni de famille). */
const MATCH_RANKS = new Set(['SPECIES', 'SUBSPECIES', 'VARIETY', 'FORM']);

function genusOf(name: string | undefined): string {
  return (name ?? '').trim().split(/\s+/)[0]?.toLowerCase() ?? '';
}

/**
 * M11 — une classification GBIF n'est fusionnée avec une fiche locale que si elle décrit bien
 * le même animal : règne Animalia et même genre que le nom scientifique local (genre du nom
 * rapproché ou genre accepté, pour tolérer les synonymes). Plusieurs identifiants historiques du
 * catalogue ne sont pas des clés GBIF de leur taxon (« Chien » → une broméliacée) : leur
 * classification est alors recherchée par le nom scientifique.
 */
export function isConsistentTaxon(
  taxon: {
    kingdom?: string;
    genus?: string;
    canonicalName?: string;
    scientificName?: string;
  },
  localScientificName: string,
): boolean {
  if (taxon.kingdom !== 'Animalia') return false;
  const local = genusOf(localScientificName);
  if (!local) return false;
  return [
    genusOf(taxon.genus),
    genusOf(taxon.canonicalName),
    genusOf(taxon.scientificName),
  ].includes(local);
}

/** Épithète d'espèce, sans les marques d'hybride (« Pelophylax kl. esculentus » → « esculentus »). */
function epithetOf(name: string | undefined): string {
  const words = (name ?? '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => !/^(kl\.|x|×)$/.test(word));
  return words[1] ?? '';
}

/**
 * La clé enregistrée doit désigner la même espèce, pas seulement le même genre : celle de la fiche
 * « Python royal » mène chez GBIF au python réticulé, dont elle montrait la photo et le statut.
 */
export function isSameSpecies(
  taxon: { canonicalName?: string; species?: string; accepted?: string },
  localScientificName: string,
): boolean {
  const local = epithetOf(localScientificName);
  const known = [taxon.canonicalName, taxon.species, taxon.accepted]
    .map(epithetOf)
    .filter(Boolean);
  return !local || known.length === 0 || known.includes(local);
}

function taxonFromGbif(
  key: number,
  t: GbifSpecies | GbifMatch,
  iucnStatus?: string,
): ResolvedTaxon {
  return {
    key,
    rank: t.rank || 'SPECIES',
    kingdom: t.kingdom ?? '',
    phylum: t.phylum ?? '',
    class: t.class ?? '',
    order: t.order ?? '',
    family: t.family ?? '',
    genus: t.genus ?? '',
    iucnStatus,
  };
}

export type SpeciesSearchSource = 'catalog' | 'gbif';

export interface SpeciesSearchFilters {
  /** Classe GBIF du groupe choisi (Mammalia, Aves…), traduite en catégorie du catalogue. */
  class?: string;
  /** domestique, semi-domestique ou NAC (fiches Captivia seulement). */
  domesticationType?: string;
}

/** Ordres de reptiles que GBIF publie comme classes ou sans classe. */
const REPTILE_TAXA = new Set([
  'reptilia',
  'squamata',
  'testudines',
  'crocodylia',
  'rhynchocephalia',
  'sphenodontia',
]);
const FISH_CLASSES = new Set([
  'actinopterygii',
  'elasmobranchii',
  'holocephali',
  'sarcopterygii',
  'myxini',
  'petromyzonti',
  'cephalaspidomorphi',
]);

/**
 * GBIF cherche aussi dans ses descriptions : « nyctereutes procyonoides » ramenait un acarien. Seule
 * compte une espèce dont un nom porte tous les mots demandés.
 */
export function namesCarry(
  item: Partial<GbifSpecies>,
  terms: readonly { stem: string }[],
): boolean {
  const vernacular = (item.vernacularNames ?? []).flatMap((v) =>
    typeof v === 'string'
      ? [v]
      : Object.entries(v).flatMap(([key, value]) =>
          key === 'language' || typeof value !== 'string' ? [] : [value],
        ),
  );
  const words = [
    item.canonicalName,
    item.scientificName,
    item.vernacularName,
    ...vernacular,
  ].flatMap((name) => (name ? foldWords(name) : []));
  return terms.every(({ stem }) => words.some((w) => w.startsWith(stem)));
}

/**
 * Appartenance d'un résultat GBIF à une classe demandée par le site. La taxonomie de référence de
 * GBIF n'a ni « Reptilia » ni classe pour les poissons osseux : on compare à l'ordre pour les
 * premiers, à « Chordata sans classe » pour les seconds.
 */
export function isInGbifClass(
  item: Partial<Pick<GbifSpecies, 'class' | 'order' | 'phylum'>>,
  wanted: string,
): boolean {
  const cls = (item.class ?? '').toLowerCase();
  const order = (item.order ?? '').toLowerCase();
  switch (wanted.toLowerCase()) {
    case 'reptilia':
      return REPTILE_TAXA.has(cls) || REPTILE_TAXA.has(order);
    case 'actinopterygii':
      return (
        FISH_CLASSES.has(cls) ||
        (!cls &&
          !!order &&
          item.phylum === 'Chordata' &&
          !REPTILE_TAXA.has(order))
      );
    default:
      return cls === wanted.toLowerCase();
  }
}

/** Fiche minimale créée depuis GBIF par le carnet (SpeciesCatalogService) : ni texte ni élevage. */
function isMinimalProfile(profile: SpeciesProfile): boolean {
  return (
    !profile.description &&
    (profile.sourceUrl ?? '').startsWith('https://www.gbif.org/species/')
  );
}

interface VernacularResult {
  results: string[];
}

interface MediaResult {
  results: Media[];
}

@Injectable()
export class SpeciesService {
  private readonly logger = new Logger(SpeciesService.name);

  constructor(
    private cacheService: CacheService,
    private gbifService: GbifService,
    private transformerService: SpeciesTransformerService,
    private speciesProfileService: SpeciesProfileService,
  ) {}

  /**
   * Recherche dans le catalogue Captivia. Un mot inconnu donne une liste vide (et des noms
   * approchants), jamais d'espèces GBIF glissées parmi nos fiches : `source: 'gbif'` est une
   * recherche distincte, demandée par l'utilisateur.
   */
  async searchSpecies(
    query: string,
    limit: number = 20,
    offset: number = 0,
    filters?: SpeciesSearchFilters,
    source: SpeciesSearchSource = 'catalog',
  ): Promise<SpeciesSearchResponse> {
    if (source === 'gbif') {
      return this.searchGbif(query, limit, offset, filters?.class);
    }
    const category = filters?.class
      ? this.mapGbifClassToCategory(filters.class)
      : undefined;
    const found = await this.speciesProfileService.searchFromProfile(
      query,
      limit,
      offset,
      { category, domesticationType: filters?.domesticationType },
    );
    const suggestions =
      found.total === 0 && query.trim()
        ? await this.speciesProfileService.suggest(query, category)
        : [];
    const flag = <T extends { scientificName: string }>(item: T) => ({
      ...item,
      euInvasive: euInvasiveNotice(item.scientificName) !== null,
    });
    return {
      ...found,
      results: found.results.map(flag),
      ...(suggestions.length > 0 ? { suggestions: suggestions.map(flag) } : {}),
    };
  }

  /** Espèces animales de GBIF, filtrées sur la classe demandée ; une liste vide reste vide. */
  private async searchGbif(
    query: string,
    limit: number,
    offset: number,
    gbifClass?: string,
  ): Promise<SpeciesSearchResponse> {
    const q = query.trim().slice(0, 100);
    if (!q) return { results: [], total: 0, source: 'gbif' };
    const cacheKey = `search:gbif:v3:${q.toLowerCase()}:${limit}:${offset}:${gbifClass ?? ''}`;
    const cached = this.cacheService.get(cacheKey) as
      | SpeciesSearchResponse
      | undefined;
    if (cached) return cached;
    try {
      const response = await this.gbifService.searchSpecies(
        q,
        Math.min(limit * 3, 60),
        offset,
      );
      const { terms } = parseSearchQuery(q);
      const animals = (response.results || []).filter(
        (item) =>
          namesCarry(item, terms) &&
          (!item.kingdom || item.kingdom === 'Animalia') &&
          (!item.rank || MATCH_RANKS.has(String(item.rank))) &&
          (!gbifClass || isInGbifClass(item, gbifClass)),
      );
      const result: SpeciesSearchResponse =
        this.transformerService.transformSearchResults(animals.slice(0, limit));
      result.results = result.results.map((item) => ({
        ...item,
        euInvasive:
          euInvasiveNotice(item.canonicalName || item.scientificName) !== null,
      }));
      result.total = animals.length;
      result.source = 'gbif';
      this.cacheService.set(cacheKey, result, 3600);
      return result;
    } catch (err) {
      // Panne GBIF : dernière réponse connue, sinon liste vide signalée `degraded`, non mise en cache.
      this.logger.warn(`GBIF search failed: ${(err as Error).message}`);
      const stale = this.cacheService.getStale(cacheKey) as
        | SpeciesSearchResponse
        | undefined;
      return stale
        ? { ...stale, stale: true }
        : { results: [], total: 0, source: 'gbif', degraded: true };
    }
  }

  /** Fiches à indexer (plan du site) : celles qui ont un contenu propre. */
  async listIndexable(): Promise<{ id: number; updatedAt: Date }[]> {
    return this.speciesProfileService.listIndexable();
  }

  async getSpecies(
    requestedId: string,
    locale: string = 'fr',
  ): Promise<SpeciesDetail> {
    // Ancien lien vers une fiche en double : la fiche conservée est servie.
    const id = /^\d{1,10}$/.test(requestedId)
      ? String(currentSpeciesId(Number(requestedId)))
      : requestedId;

    const cacheKey = `species:${id}:${locale}`;
    const cachedSpecies = this.cacheService.get(cacheKey);

    if (cachedSpecies) {
      this.logger.log(`Cache hit for species: ${id}`);
      return cachedSpecies as SpeciesDetail;
    }

    // Parse species ID as number
    const speciesId = parseInt(id, 10);
    if (isNaN(speciesId)) {
      throw new NotFoundException('Species not found');
    }

    // Get from profile database
    const profileDetail = await this.speciesProfileService.getBySpeciesId(
      speciesId,
      locale,
    );
    const names =
      (await this.speciesProfileService.namesFor([speciesId])).get(speciesId) ??
      {};

    // Classification GBIF : fiche locale → taxon cohérent avec son nom scientifique (M11) ;
    // sans fiche locale → le speciesId est une clé GBIF (espèce choisie dans le repli GBIF).
    let taxon: ResolvedTaxon | null = null;
    let gbifSpecies: GbifSpecies | null = null;
    // Panne GBIF (réseau, 5xx, disjoncteur ouvert) : distincte d'un 404 (espèce inconnue
    // de GBIF, normal pour les races au speciesId artificiel).
    let gbifUnavailable = false;
    try {
      if (profileDetail.profile) {
        taxon = await this.resolveTaxon(
          speciesId,
          profileDetail.profile.scientificName,
        );
      } else {
        gbifSpecies = await this.gbifService.getSpecies(id);
        if (gbifSpecies) {
          taxon = taxonFromGbif(
            gbifSpecies.key ?? speciesId,
            gbifSpecies,
            gbifSpecies.iucnRedListCategory,
          );
        }
      }
    } catch (err) {
      this.logger.warn(
        `GBIF taxonomy for species ${id} failed: ${(err as Error).message}`,
      );
      gbifUnavailable = isUpstreamError(err) && !isUpstreamNotFound(err);
    }
    const kingdom = taxon?.kingdom ?? '';
    const phylum = taxon?.phylum ?? '';
    const taxClass = taxon?.class ?? '';
    const order = taxon?.order ?? '';
    const family = taxon?.family ?? '';
    const genus = taxon?.genus ?? '';
    const rank = taxon?.rank ?? 'SPECIES';
    const iucnStatus = taxon?.iucnStatus;

    if (gbifUnavailable) {
      // Dernière fiche complète connue (même périmée) : meilleure qu'une fiche sans taxonomie.
      const stale = this.cacheService.getStale(cacheKey);
      if (stale) {
        return { ...(stale as SpeciesDetail), stale: true };
      }
    }

    // If no local profile AND no GBIF data, species truly does not exist
    if (!profileDetail.profile && !gbifSpecies) {
      if (gbifUnavailable) {
        // On ne peut pas affirmer que l'espèce n'existe pas : 503, pas 404.
        throw upstreamUnavailable('Species data temporarily unavailable');
      }
      throw new NotFoundException('Species not found');
    }

    let response: SpeciesDetail;

    if (profileDetail.profile) {
      const { searchText: _index, ...profile } = profileDetail.profile;
      // Build response with local profile data + GBIF classification
      response = {
        key: profileDetail.profile.speciesId,
        name:
          profileDetail.profile.commonNameFr ||
          profileDetail.profile.scientificName,
        canonicalName:
          profileDetail.profile.commonNameFr ||
          profileDetail.profile.scientificName,
        scientificName: profileDetail.profile.scientificName,
        rank,
        kingdom,
        phylum,
        class: taxClass,
        order,
        family,
        genus,
        status: 'UNKNOWN',
        vernacularNames: [profileDetail.profile.commonNameFr],
        names,
        group: speciesGroup(
          profileDetail.profile.scientificName,
          profileDetail.profile.subcategory,
        ),
        euInvasive: euInvasiveNotice(profileDetail.profile.scientificName),
        iucnStatus,
        distributions: [],
        media: [],
        metrics: {},
        occurrenceCount: 0,
        source: 'profile',
        // W5-04 — date de la dernière vérification éditoriale (ISO 8601) ; null = jamais vérifiée.
        lastReviewedAt: profileDetail.profile.lastReviewedAt ?? null,
        profile,
        feeding: profileDetail.feeding,
        habitat: profileDetail.habitat,
        behavior: profileDetail.behavior,
        inheritedFrom: profileDetail.inheritedFrom ?? null,
        gbifKey: taxon?.key ?? null,
        outsideCatalog: isMinimalProfile(profileDetail.profile),
      };
    } else {
      // Fallback: build response from GBIF data only (no local editorial content).
      // Ici `gbifSpecies` est forcément défini (garde « ni profil ni GBIF » plus haut).
      const gbif = gbifSpecies as GbifSpecies;
      const vernacularName =
        gbif.vernacularName || gbif.canonicalName || gbif.scientificName;
      response = {
        key: gbif.key ?? speciesId,
        name: vernacularName,
        canonicalName: gbif.canonicalName || gbif.scientificName,
        scientificName: gbif.scientificName || '',
        rank,
        kingdom,
        phylum,
        class: taxClass,
        order,
        family,
        genus,
        status: gbif.taxonomicStatus || 'UNKNOWN',
        vernacularNames: vernacularName ? [vernacularName] : [],
        names: {},
        group: speciesGroup(gbif.canonicalName || gbif.scientificName || ''),
        euInvasive: euInvasiveNotice(gbif.canonicalName || gbif.scientificName),
        iucnStatus,
        distributions: [],
        media: [],
        metrics: {},
        occurrenceCount: 0,
        source: 'gbif',
        lastReviewedAt: null,
        profile: null,
        feeding: null,
        habitat: null,
        behavior: null,
        inheritedFrom: null,
        gbifKey: taxon?.key ?? null,
        outsideCatalog: true,
      };
    }

    if (gbifUnavailable) {
      // Fiche locale sans taxonomie : renvoyée, mais JAMAIS mise en cache (sinon la panne
      // GBIF serait figée 24 h dans la réponse).
      return { ...response, degraded: true };
    }

    // Cache the results with species-specific TTL (24h)
    this.cacheService.set(cacheKey, response, 86400);

    return response;
  }

  /**
   * Taxon GBIF d'une fiche locale (M11), mis en cache 7 jours :
   *  1. l'identifiant local, s'il s'agit d'une clé GBIF dont le taxon est cohérent avec le nom
   *     scientifique local (règne Animalia, même genre) ;
   *  2. sinon le rapprochement par nom (`/species/match`, règne Animalia) ;
   *  3. sinon null : aucune classification affichée plutôt qu'une classification fausse.
   * Une panne GBIF est propagée (non mise en cache) : l'appelant choisit son repli.
   */
  private async resolveTaxon(
    speciesId: number,
    scientificName: string,
  ): Promise<ResolvedTaxon | null> {
    const cacheKey = `gbif-taxon:${speciesId}`;
    const cached = this.cacheService.get(cacheKey) as
      | { taxon: ResolvedTaxon | null }
      | undefined;
    if (cached) return cached.taxon;

    let taxon: ResolvedTaxon | null = null;
    if (!isBreedId(speciesId)) {
      try {
        const byKey = await this.gbifService.getSpecies(String(speciesId));
        if (
          byKey &&
          isConsistentTaxon(byKey, scientificName) &&
          isSameSpecies(byKey, scientificName)
        ) {
          taxon = taxonFromGbif(
            byKey.key ?? speciesId,
            byKey,
            byKey.iucnRedListCategory,
          );
        }
      } catch (err) {
        if (!isUpstreamNotFound(err) && !(err instanceof NotFoundException)) {
          throw err;
        }
      }
    }
    if (!taxon && scientificName.trim()) {
      const match = await this.gbifService.matchSpecies(scientificName);
      const key = match?.acceptedUsageKey ?? match?.usageKey;
      if (
        key &&
        match.matchType !== 'NONE' &&
        match.matchType !== 'HIGHERRANK' &&
        MATCH_RANKS.has(String(match.rank)) &&
        isConsistentTaxon(match, scientificName)
      ) {
        taxon = taxonFromGbif(key, match);
      }
    }
    if (!taxon) {
      this.logger.warn(
        `Aucune classification GBIF cohérente pour la fiche ${speciesId} (${scientificName})`,
      );
    }
    this.cacheService.set(cacheKey, { taxon }, TAXON_CACHE_TTL);
    return taxon;
  }

  /**
   * Clé GBIF à interroger pour l'identifiant demandé : celle du taxon résolu pour une fiche
   * locale (M11 : jamais les photos ou les noms d'une plante pour « Chien »), l'identifiant
   * lui-même sinon. Fiche locale sans taxon cohérent → 404.
   */
  private async gbifKeyFor(id: string): Promise<string> {
    if (!/^[1-9]\d{0,14}$/.test(id)) return id;
    const speciesId = currentSpeciesId(Number(id));
    const scientificName =
      await this.speciesProfileService.getScientificName(speciesId);
    if (scientificName === null) return String(speciesId);
    const taxon = await this.resolveTaxon(speciesId, scientificName);
    if (!taxon) {
      throw new NotFoundException('Species not found');
    }
    return String(taxon.key);
  }

  private mapGbifClassToCategory(gbifClass: string): string {
    const classMapping: Record<string, string> = {
      Mammalia: 'mammifère',
      Aves: 'oiseau',
      Reptilia: 'reptile',
      Amphibia: 'amphibien',
      Actinopterygii: 'poisson',
      Insecta: 'insecte',
      Arachnida: 'arachnide',
    };
    return classMapping[gbifClass] || gbifClass.toLowerCase();
  }

  async getVernacularNames(
    id: string,
  ): Promise<{ results: string[]; source: string }> {
    this.logger.log(`Getting vernacular names for species: ${id}`);

    // Try to get from cache first
    const cacheKey = `vernacular:${id}`;
    const cachedNames = this.cacheService.get(cacheKey);

    if (cachedNames) {
      this.logger.log(`Cache hit for vernacular names: ${id}`);
      return {
        results: (cachedNames as VernacularResult).results,
        source: 'cache',
      };
    }

    // If not in cache, fetch from GBIF
    try {
      const gbifNames = await this.gbifService.getVernacularNames(
        await this.gbifKeyFor(id),
      );

      // Transform the vernacular names using the transformer service
      const transformedNames =
        this.transformerService.transformVernacularNames(gbifNames);

      // Cache the results with vernacular-specific TTL (12h)
      this.cacheService.set(cacheKey, transformedNames, 43200);

      return {
        results: transformedNames.results,
        source: 'gbif',
      };
    } catch (error) {
      return this.onGbifFailure(
        error,
        'Species not found',
        `vernacular:${id}`,
        (stale) => ({
          results: (stale as VernacularResult).results,
          source: 'stale-cache',
        }),
      );
    }
  }

  async getIucn(id: string): Promise<GbifIucn> {
    this.logger.log(`Getting IUCN status for species: ${id}`);
    const cacheKey = `iucn:${id}`;
    const cachedIucn = this.cacheService.get(cacheKey);
    if (cachedIucn) {
      return cachedIucn as GbifIucn;
    }
    try {
      const gbifIucn = await this.gbifService.getIucn(
        await this.gbifKeyFor(id),
      );
      // Mise en cache 24 h d'une réponse valide uniquement (jamais d'un échec).
      if (gbifIucn) this.cacheService.set(cacheKey, gbifIucn, 86400);
      return gbifIucn;
    } catch (error) {
      return this.onGbifFailure(
        error,
        'IUCN status not available for this species',
        `iucn:${id}`,
        (stale) => stale as GbifIucn,
      );
    }
  }

  /**
   * Fiche reproduction d'une espèce (Module B). Retourne 404 propre si aucune
   * ligne SpeciesReproduction n'existe pour ce speciesId (le contenu éditorial
   * est rempli par le Module E).
   */
  async getReproduction(
    id: string,
    locale: string = 'fr',
  ): Promise<ReproductionDetail> {
    if (!/^[1-9]\d*$/.test(id)) {
      throw new NotFoundException(
        'Reproduction data not available for this species',
      );
    }
    const record = await this.speciesProfileService.getReproduction(
      currentSpeciesId(Number(id)),
      locale,
    );
    if (!record) {
      throw new NotFoundException(
        'Reproduction data not available for this species',
      );
    }
    return record;
  }

  async getDistributions(id: string): Promise<GbifDistribution[]> {
    this.logger.log(`Getting distributions for species: ${id}`);

    // Try to get from cache first
    const cacheKey = `distributions:${id}`;
    const cachedDistributions = this.cacheService.get(cacheKey);

    if (cachedDistributions) {
      this.logger.log(`Cache hit for distributions: ${id}`);
      return cachedDistributions as GbifDistribution[];
    }

    // If not in cache, fetch from GBIF
    try {
      const gbifDistributions = await this.gbifService.getDistributions(
        await this.gbifKeyFor(id),
      );

      // Cache the results with distributions-specific TTL (24h)
      this.cacheService.set(cacheKey, gbifDistributions, 86400);

      return gbifDistributions;
    } catch (error) {
      return this.onGbifFailure(
        error,
        'Species not found',
        `distributions:${id}`,
        (stale) => stale as GbifDistribution[],
      );
    }
  }

  async getMedia(id: string): Promise<{ results: Media[]; source: string }> {
    this.logger.log(`Getting media for species: ${id}`);

    // Try to get from cache first
    const cacheKey = `media:${id}`;
    const cachedMedia = this.cacheService.get(cacheKey);

    if (cachedMedia) {
      this.logger.log(`Cache hit for media: ${id}`);
      const results = Array.isArray(cachedMedia)
        ? (cachedMedia as Media[])
        : (cachedMedia as MediaResult).results;
      return {
        results: results ?? [],
        source: 'cache',
      };
    }

    // If not in cache, fetch from GBIF
    try {
      const gbifMedia = await this.gbifService.getMedia(
        await this.gbifKeyFor(id),
      );

      // Transform the media using the transformer service
      const transformedMedia =
        this.transformerService.transformMedia(gbifMedia);

      // Cache the results with media-specific TTL (1h)
      this.cacheService.set(cacheKey, { results: transformedMedia }, 3600);

      return {
        results: transformedMedia,
        source: 'gbif',
      };
    } catch (error) {
      return this.onGbifFailure(
        error,
        'Species not found',
        `media:${id}`,
        (stale) => ({
          results: Array.isArray(stale)
            ? (stale as Media[])
            : ((stale as MediaResult).results ?? []),
          source: 'stale-cache',
        }),
      );
    }
  }

  async getMetrics(id: string): Promise<GbifMetrics> {
    this.logger.log(`Getting metrics for species: ${id}`);

    // Try to get from cache first
    const cacheKey = `metrics:${id}`;
    const cachedMetrics = this.cacheService.get(cacheKey);

    if (cachedMetrics) {
      this.logger.log(`Cache hit for metrics: ${id}`);
      return cachedMetrics;
    }

    // If not in cache, fetch from GBIF
    try {
      const gbifMetrics = await this.gbifService.getMetrics(
        await this.gbifKeyFor(id),
      );

      // Cache the results with metrics-specific TTL (7d)
      this.cacheService.set(cacheKey, gbifMetrics, 604800);

      return gbifMetrics;
    } catch (error) {
      return this.onGbifFailure(
        error,
        'Species not found',
        `metrics:${id}`,
        (stale) => stale as GbifMetrics,
      );
    }
  }

  async countOccurrences(id: string): Promise<GbifOccurrenceCount> {
    this.logger.log(`Counting occurrences for species: ${id}`);

    // Try to get from cache first
    const cacheKey = `occurrences:${id}`;
    const cachedCount = this.cacheService.get(cacheKey);

    if (cachedCount) {
      this.logger.log(`Cache hit for occurrences: ${id}`);
      return cachedCount as GbifOccurrenceCount;
    }

    // If not in cache, fetch from GBIF
    try {
      const gbifCount = await this.gbifService.countOccurrences(
        await this.gbifKeyFor(id),
      );

      // Cache the results with occurrences-specific TTL (7d)
      this.cacheService.set(cacheKey, gbifCount, 604800);

      return gbifCount;
    } catch (error) {
      return this.onGbifFailure(
        error,
        'Species not found',
        `occurrences:${id}`,
        (stale) => stale as GbifOccurrenceCount,
      );
    }
  }

  /**
   * Traite l'échec d'un appel GBIF pour un sous-endpoint (noms, IUCN, médias…) :
   * 404 → NotFound ; panne (réseau, 5xx, disjoncteur ouvert) → dernière valeur connue
   * même périmée, sinon 503 explicite. Jamais de 500 pour une indisponibilité GBIF.
   */
  private onGbifFailure<T>(
    error: unknown,
    notFoundMessage: string,
    staleKey: string,
    fromStale: (stale: unknown) => T,
  ): T {
    if (error instanceof HttpException) {
      throw error;
    }
    if (isUpstreamNotFound(error)) {
      throw new NotFoundException(notFoundMessage);
    }
    const stale = this.cacheService.getStale(staleKey);
    if (stale) {
      this.logger.warn(
        `GBIF indisponible, réponse périmée servie pour ${staleKey}`,
      );
      return fromStale(stale);
    }
    throw toUpstreamHttpException(
      error,
      'Species data temporarily unavailable',
    );
  }
}
