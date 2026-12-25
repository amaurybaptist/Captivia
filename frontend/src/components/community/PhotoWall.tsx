'use client';

import { useCallback } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Images } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { Figure, Skeleton, SkeletonGroup } from '@/components/ui';
import { communityApi, photoAlt, type CommunityPost } from '@/lib/community';
import { communityPostPath } from '@/lib/platform';
import { CommunityNotice, useCommunity } from './CommunityGate';
import { useCursorList, LoadMore } from './useCursorList';
import { useMediaSource } from './useMediaSource';

const GRID = 'm-0 grid list-none grid-cols-3 gap-1 p-0 sm:gap-2';

function Tile({ post }: { post: CommunityPost }) {
  const t = useTranslations('community');
  const locale = useLocale();
  const { token } = useCommunity();
  const [first] = post.media;
  const src = useMediaSource(first.url, { hidden: post.status !== 'VISIBLE', token });
  const alt = photoAlt(
    post,
    0,
    1,
    { photoOf: (n, total) => t('photo.position', { n, total }), byAuthor: (handle) => t('photo.byAuthor', { handle }), fallback: t('photo.fallback') },
    locale,
  );
  return (
    <Link href={communityPostPath(post.id)} className="relative block">
      {src ? <Figure key={src} userPhoto src={src} alt={alt} ratio="1/1" fallbackKind="other" sizes="(min-width: 768px) 240px, 33vw" /> : <Figure alt={alt} ratio="1/1" fallbackKind="other" />}
      {post.media.length > 1 ? (
        <span className="absolute top-1.5 right-1.5 inline-flex size-7 items-center justify-center rounded-control border border-line bg-surface text-ink-2">
          <Images size={14} aria-hidden="true" />
          <span className="sr-only">{t('member.morePhotos', { count: post.media.length })}</span>
        </span>
      ) : null}
    </Link>
  );
}

/** Photos d'un membre en grille ; chacune ouvre sa publication. */
export default function PhotoWall({ handle, empty }: { handle: string; empty: React.ReactNode }) {
  const t = useTranslations('community');
  const { token } = useCommunity();
  const fetchPage = useCallback((cursor: string | null) => communityApi.userPosts(token, handle, cursor, 'PHOTO'), [token, handle]);
  const list = useCursorList<CommunityPost>(`photos-${handle}`, fetchPage);
  if (list.loading) {
    return (
      <SkeletonGroup label={t('feed.loading')} className="grid grid-cols-3 gap-1 sm:gap-2">
        {[0, 1, 2].map((n) => (
          <Skeleton key={n} shape="block" className="aspect-square" />
        ))}
      </SkeletonGroup>
    );
  }
  if (list.error) return <CommunityNotice errorKey={list.error} severity="urgent" onRetry={list.retry} />;
  const withPhoto = list.items.filter((post) => post.media.length > 0);
  if (withPhoto.length === 0 && !list.hasMore) return <>{empty}</>;
  return (
    <>
      <ul className={GRID} aria-label={t('member.photosLabel', { handle })}>
        {withPhoto.map((post) => (
          <li key={post.id}>
            <Tile post={post} />
          </li>
        ))}
      </ul>
      <LoadMore count={withPhoto.length} hasMore={list.hasMore} loading={list.loadingMore} error={list.moreError} onLoadMore={list.loadMore} />
    </>
  );
}
