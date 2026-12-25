'use client';

import { use, useCallback, useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { PenLine, Share2 } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { SpeciesName } from '@/components/species/SpeciesName';
import { Button, EmptyState, SectionHeader, Skeleton, SkeletonGroup, Toast, buttonClasses } from '@/components/ui';
import CommunityGate, { CommunityNotice, CommunityPage, useCommunity } from '@/components/community/CommunityGate';
import { FeedBackLink } from '@/components/community/CommunityNav';
import FollowButton from '@/components/community/FollowButton';
import { useTopicLabel } from '@/components/community/People';
import { PostCardSkeleton } from '@/components/community/PostCard';
import PostList, { useCommunityShare } from '@/components/community/PostList';
import Segments from '@/components/community/Segments';
import { useCursorList } from '@/components/community/useCursorList';
import { POST_TYPES, animalSpeciesName, communityApi, lookupErrorKey, type CommunityErrorKey, type CommunityPost, type CommunityPostType, type TopicDetail } from '@/lib/community';
import { speciesPath } from '@/lib/platform';

function TopicView({ id }: { id: string }) {
  const t = useTranslations('community');
  const locale = useLocale();
  const labelOf = useTopicLabel();
  const { token, isGuest, me } = useCommunity();
  const [topic, setTopic] = useState<{ id: string; data: TopicDetail | null; error: CommunityErrorKey | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [type, setType] = useState<CommunityPostType | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const share = useCommunityShare(setToast);

  useEffect(() => {
    let cancelled = false;
    // Route à query de l'app sans identifiant : rien à charger.
    (id ? communityApi.topic(token, id) : Promise.reject(new Error('id')))
      .then((data) => !cancelled && setTopic({ id, data, error: null }))
      .catch((err: unknown) => !cancelled && setTopic({ id, data: null, error: id ? lookupErrorKey(err) : 'notFound' }));
    return () => {
      cancelled = true;
    };
  }, [token, id, attempt]);

  const ready = topic?.id === id && topic.data !== null;
  const fetchPage = useCallback((cursor: string | null) => communityApi.feed(token, { speciesId: id, type }, cursor), [token, id, type]);
  const list = useCursorList<CommunityPost>(ready ? `${id}-${type ?? 'all'}` : null, fetchPage);

  if (!topic || topic.id !== id) {
    return (
      <SkeletonGroup label={t('topic.loading')} className="grid gap-4">
        <Skeleton width="50%" height={40} />
        <PostCardSkeleton />
      </SkeletonGroup>
    );
  }
  if (topic.error === 'notFound') {
    return (
      <EmptyState
        size="page"
        headingLevel={1}
        title={t('topic.notFoundTitle')}
        benefit={t('topic.notFoundBody')}
        action={
          <Link href="/communaute" className={buttonClasses({ variant: 'secondary' })}>
            {t('post.backToFeed')}
          </Link>
        }
      />
    );
  }
  if (topic.error || !topic.data) return <CommunityNotice errorKey={topic.error ?? 'generic'} severity="urgent" onRetry={() => setAttempt((n) => n + 1)} />;
  const data = topic.data;
  const name = animalSpeciesName(data, locale);
  const label = labelOf(data);
  const writable = !isGuest && !me.reasons.includes('COMMUNITY_SUSPENDED');
  const publishHref = `/communaute/nouvelle?theme=${data.speciesId}`;

  return (
    <>
      <SectionHeader
        title={<SpeciesName display={name} />}
        latin={name.isLatin ? undefined : data.scientificName}
        description={
          <span className="font-mono text-meta">
            {t('member.posts', { count: data.postCount })}
            {' · '}
            {t('people.followers', { count: data.followerCount })}
          </span>
        }
        actions={
          <>
            {isGuest ? null : (
              <FollowButton
                following={data.followedByMe}
                name={label}
                size="md"
                onToggle={(next) => (next ? communityApi.followTopic(token, data.speciesId) : communityApi.unfollowTopic(token, data.speciesId))}
                onChange={(followedByMe) =>
                  setTopic({ id, error: null, data: { ...data, followedByMe, followerCount: Math.max(0, data.followerCount + (followedByMe ? 1 : -1)) } })
                }
                onError={(key) => setToast({ type: 'error', message: t(`errors.${key}.title`) })}
              />
            )}
            {writable ? (
              <Link href={publishHref} className={buttonClasses({ variant: 'secondary' })}>
                <PenLine size={18} aria-hidden="true" />
                {t('feed.publish')}
              </Link>
            ) : null}
            <Button
              variant="quiet"
              className="px-3"
              aria-label={t('topic.share')}
              title={t('topic.share')}
              onClick={() => void share(`/communaute/theme/${data.speciesId}`, t('topic.shareTitle', { name: label }))}
            >
              <Share2 size={18} aria-hidden="true" />
            </Button>
          </>
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Segments
          label={t('feed.typeLabel')}
          options={(['all', ...POST_TYPES] as const).map((value) => ({ value, label: value === 'all' ? t('feed.allTypes') : t(`type.plural.${value}`) }))}
          value={type ?? 'all'}
          onChange={(value) => setType(value === 'all' ? null : value)}
        />
        <Link href={speciesPath(data.speciesId)} className="inline-flex min-h-11 items-center text-ui text-accent-text underline underline-offset-2">
          {t('topic.speciesSheet')}
        </Link>
      </div>

      {list.loading ? (
        <SkeletonGroup label={t('feed.loading')} className="grid gap-4">
          <PostCardSkeleton />
          <PostCardSkeleton withPhoto={false} />
        </SkeletonGroup>
      ) : list.error ? (
        <CommunityNotice errorKey={list.error} severity="urgent" onRetry={list.retry} />
      ) : list.items.length === 0 ? (
        <EmptyState
          headingLevel={2}
          title={type ? t('feed.emptyFilteredTitle') : t('topic.emptyTitle')}
          benefit={type ? t('topic.emptyTypeBody') : t('topic.emptyBody')}
          action={
            type ? (
              <Button variant="secondary" size="sm" onClick={() => setType(null)}>
                {t('topic.showAll')}
              </Button>
            ) : writable ? (
              <Link href={publishHref} className={buttonClasses({ size: 'sm' })}>
                {t('topic.emptyAction')}
              </Link>
            ) : undefined
          }
        />
      ) : (
        <PostList list={list} label={t('topic.listLabel', { name: label })} endMark />
      )}
      {toast ? <Toast type={toast.type} message={toast.message} duration={4000} onClose={() => setToast(null)} /> : null}
    </>
  );
}

/** Thème : tout ce que les membres publient sur une espèce, du plus récent au plus ancien. */
export default function CommunityTopicPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { id } = use(params);
  const t = useTranslations('community');
  return (
    <CommunityGate>
      <CommunityPage narrow>
        <FeedBackLink>{t('post.backToFeed')}</FeedBackLink>
        <TopicView id={id} />
      </CommunityPage>
    </CommunityGate>
  );
}
