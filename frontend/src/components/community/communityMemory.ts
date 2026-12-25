import type { CommunityMe, CommunityPost } from '@/lib/community';
import { FOLLOWING_SLUG } from './filters';

/**
 * Ce que le volet retient d'une page à l'autre, le temps de la visite (mémoire vive, rien sur
 * l'appareil) : le compte, pour ne pas repasser par un gabarit de chargement à chaque page, et le fil,
 * pour y revenir au même endroit après avoir lu une publication.
 */

let account: { userId: string; me: CommunityMe } | null = null;

export function rememberMe(userId: string, me: CommunityMe): void {
  account = { userId, me };
}

/**
 * Compte déjà lu ; celui d'une autre personne n'est jamais rendu. Rangé par compte et non par jeton :
 * le jeton tourne pendant la visite, la page ouverte (photos choisies, réponse en cours) doit rester.
 */
export function knownMe(userId: string | null): CommunityMe | null {
  return userId !== null && account?.userId === userId ? account.me : null;
}

/** Âge de la lecture au-delà duquel le fil se relit : mieux vaut des nouvelles qu'une vieille position. */
export const FEED_MEMORY_MS = 30 * 60_000;

export interface FeedSnapshot {
  userId: string;
  /** Filtres du fil, tels qu'ils sont dans l'adresse (`?type=questions`). */
  query: string;
  items: CommunityPost[];
  cursor: string | null;
  scrollY: number;
  /** Lecture de la première page ; revenir au fil ne le rajeunit pas. */
  at: number;
}

let feed: FeedSnapshot | null = null;

export function rememberFeed(snapshot: FeedSnapshot): void {
  feed = snapshot;
}

export function forgetFeed(): void {
  feed = null;
}

/** Suivre ou ne plus suivre change le fil « Abonnements » : il se relira. */
export function forgetFollowingFeed(): void {
  if (feed?.query.includes(FOLLOWING_SLUG)) feed = null;
}

function currentFeed(userId: string): FeedSnapshot | null {
  return feed && feed.userId === userId && Date.now() - feed.at < FEED_MEMORY_MS ? feed : null;
}

export function recallFeed(userId: string, query: string): FeedSnapshot | null {
  const known = currentFeed(userId);
  return known?.query === query ? known : null;
}

/** Adresse du fil quitté, filtres compris. */
export function feedPath(userId: string): string {
  return `/communaute${currentFeed(userId)?.query ?? ''}`;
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
