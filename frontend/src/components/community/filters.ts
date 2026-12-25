import { COMMUNITY_LIMITS, type CommunityCategory, type CommunityPostType, type FeedFilters } from '@/lib/community';

/**
 * Filtres du fil reflétés dans l'URL, en français comme les chemins (`?type=questions&espece=reptiles&q=chaleur`) :
 * un retour depuis une publication retrouve le même fil.
 */
export const TYPE_SLUGS: Record<CommunityPostType, string> = { PHOTO: 'photos', QUESTION: 'questions' };

export const CATEGORY_SLUGS: Record<CommunityCategory, string> = {
  MAMMAL: 'mammiferes',
  BIRD: 'oiseaux',
  REPTILE: 'reptiles',
  FISH: 'poissons',
  AMPHIBIAN: 'amphibiens',
  ARACHNID: 'arachnides',
  INSECT: 'insectes',
  OTHER: 'autres',
};

function fromSlug<K extends string>(map: Record<K, string>, slug: string | null): K | null {
  if (!slug) return null;
  const found = (Object.keys(map) as K[]).find((key) => map[key] === slug);
  return found ?? null;
}

/** Ce que l'on cherche : `?q=gecko&dans=membres`. */
export const SEARCH_KINDS = ['posts', 'members', 'topics'] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];
const SEARCH_SLUGS: Record<SearchKind, string> = { posts: 'publications', members: 'membres', topics: 'themes' };

/** Fil « Abonnements » : `?fil=abonnements`. */
export const FOLLOWING_SLUG = 'abonnements';

export interface FeedAddress extends FeedFilters {
  within?: SearchKind;
}

/** Recherche telle que l'API l'accepte : 2 à 80 caractères, espaces réduits ; null sinon. */
export function normalizeSearch(raw: string | null): string | null {
  const text = (raw ?? '').replace(/\s+/g, ' ').trim().slice(0, COMMUNITY_LIMITS.searchMax);
  return text.length >= COMMUNITY_LIMITS.searchMin ? text : null;
}

export function parseFeedFilters(params: URLSearchParams): Required<Omit<FeedAddress, 'speciesId'>> {
  return {
    scope: params.get('fil') === FOLLOWING_SLUG ? 'following' : 'all',
    within: fromSlug(SEARCH_SLUGS, params.get('dans')) ?? 'posts',
    type: fromSlug(TYPE_SLUGS, params.get('type')),
    category: fromSlug(CATEGORY_SLUGS, params.get('espece')),
    q: normalizeSearch(params.get('q')),
  };
}

export function feedQuery({ type, category, q, scope, within }: FeedAddress): string {
  const params = new URLSearchParams();
  // Une recherche porte sur toute la communauté.
  if (scope === 'following' && !q) params.set('fil', FOLLOWING_SLUG);
  if (type) params.set('type', TYPE_SLUGS[type]);
  if (category) params.set('espece', CATEGORY_SLUGS[category]);
  if (q) params.set('q', q);
  if (q && within && within !== 'posts') params.set('dans', SEARCH_SLUGS[within]);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}
