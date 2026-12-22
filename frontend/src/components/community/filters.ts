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

/** Recherche telle que l'API l'accepte : 2 à 80 caractères, espaces réduits ; null sinon. */
export function normalizeSearch(raw: string | null): string | null {
  const text = (raw ?? '').replace(/\s+/g, ' ').trim().slice(0, COMMUNITY_LIMITS.searchMax);
  return text.length >= COMMUNITY_LIMITS.searchMin ? text : null;
}

export function parseFeedFilters(params: URLSearchParams): Required<FeedFilters> {
  return {
    type: fromSlug(TYPE_SLUGS, params.get('type')),
    category: fromSlug(CATEGORY_SLUGS, params.get('espece')),
    q: normalizeSearch(params.get('q')),
  };
}

export function feedQuery({ type, category, q }: FeedFilters): string {
  const params = new URLSearchParams();
  if (type) params.set('type', TYPE_SLUGS[type]);
  if (category) params.set('espece', CATEGORY_SLUGS[category]);
  if (q) params.set('q', q);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}
