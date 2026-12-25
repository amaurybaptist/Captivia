'use client';

import { useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { EmptyState, SectionHeader, SkeletonGroup, buttonClasses } from '@/components/ui';
import CommunityGate, { CommunityNotice, CommunityPage, useCommunity } from '@/components/community/CommunityGate';
import { PostCardSkeleton } from '@/components/community/PostCard';
import PostList from '@/components/community/PostList';
import { BackLink } from '@/components/community/primitives';
import { useCursorList } from '@/components/community/useCursorList';
import { communityApi, type CommunityPost } from '@/lib/community';

function SavedView() {
  const t = useTranslations('community');
  const { token, isGuest } = useCommunity();
  const fetchPage = useCallback((cursor: string | null) => communityApi.saved(token, cursor), [token]);
  const list = useCursorList<CommunityPost>(isGuest ? null : 'saved', fetchPage);

  if (isGuest) return <CommunityNotice errorKey="guest" severity="info" />;
  if (list.loading) {
    return (
      <SkeletonGroup label={t('saved.loading')} className="grid gap-4">
        <PostCardSkeleton />
        <PostCardSkeleton withPhoto={false} />
      </SkeletonGroup>
    );
  }
  if (list.error) return <CommunityNotice errorKey={list.error} severity="urgent" onRetry={list.retry} />;
  if (list.items.length === 0) {
    return (
      <EmptyState
        headingLevel={2}
        title={t('saved.emptyTitle')}
        benefit={t('saved.emptyBody')}
        action={
          <Link href="/communaute" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
            {t('activity.emptyAction')}
          </Link>
        }
      />
    );
  }
  // Une publication qu'on retire reste affichée jusqu'à la prochaine visite : un geste malheureux se rattrape.
  return <PostList list={list} label={t('saved.title')} />;
}

/** Publications mises de côté : une liste privée, que personne d'autre ne voit. */
export default function CommunitySavedPage() {
  const t = useTranslations('community');
  return (
    <CommunityGate>
      <CommunityPage narrow>
        <BackLink href="/communaute/profil">{t('profile.back')}</BackLink>
        <SectionHeader title={t('saved.title')} description={t('saved.lead')} />
        <SavedView />
      </CommunityPage>
    </CommunityGate>
  );
}
