import type { CommunityMe, CommunityPost } from '@/lib/community';

/**
 * Ce que le volet retient d'une page à l'autre, le temps de la visite (mémoire vive, rien sur
 * l'appareil) : le compte, pour ne pas repasser par un gabarit de chargement à chaque page, et le fil,
 * pour y revenir au même endroit après avoir lu une publication.
 */

let account: { token: string; me: CommunityMe } | null = null;

export function rememberMe(token: string, me: CommunityMe): void {
  account = { token, me };
}

/** Compte déjà lu avec cette session ; celui d'une autre session n'est jamais rendu. */
export function knownMe(token: string | null): CommunityMe | null {
  return token !== null && account?.token === token ? account.me : null;
}

/** Au-delà, le fil se relit depuis le début : mieux vaut des nouvelles qu'une vieille position. */
export const FEED_MEMORY_MS = 10 * 60_000;

export interface FeedSnapshot {
  token: string;
  /** Filtres du fil, tels qu'ils sont dans l'adresse (`?type=questions`). */
  query: string;
  items: CommunityPost[];
  cursor: string | null;
  scrollY: number;
  at: number;
}

let feed: FeedSnapshot | null = null;

export function rememberFeed(snapshot: Omit<FeedSnapshot, 'at'>): void {
  feed = { ...snapshot, at: Date.now() };
}

export function forgetFeed(): void {
  feed = null;
}

function currentFeed(token: string): FeedSnapshot | null {
  return feed && feed.token === token && Date.now() - feed.at < FEED_MEMORY_MS ? feed : null;
}

export function recallFeed(token: string, query: string): FeedSnapshot | null {
  const known = currentFeed(token);
  return known?.query === query ? known : null;
}

/** Adresse du fil quitté, filtres compris. */
export function feedPath(token: string): string {
  return `/communaute${currentFeed(token)?.query ?? ''}`;
}

/** Report d'un changement fait ailleurs (« j'aime », texte modifié, réponse) ; `null` : publication supprimée. */
export function patchFeedPost(id: string, patch: Partial<CommunityPost> | null): void {
  if (!feed) return;
  feed = {
    ...feed,
    items: patch === null ? feed.items.filter((post) => post.id !== id) : feed.items.map((post) => (post.id === id ? { ...post, ...patch } : post)),
  };
}

/** Tests uniquement. */
export function resetCommunityMemoryForTests(): void {
  account = null;
  feed = null;
}
