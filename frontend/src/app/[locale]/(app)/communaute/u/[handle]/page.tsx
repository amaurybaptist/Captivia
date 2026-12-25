'use client';

import { use, useCallback, useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Flag, Mail, Share2, UserX } from 'lucide-react';
import { Link, useRouter } from '@/i18n/navigation';
import { Badge, Button, EmptyState, Skeleton, SkeletonGroup, Toast, buttonClasses } from '@/components/ui';
import CommunityGate, { CommunityNotice, CommunityPage, useCommunity } from '@/components/community/CommunityGate';
import { FeedBackLink } from '@/components/community/CommunityNav';
import { forgetFeed } from '@/components/community/communityMemory';
import FollowButton from '@/components/community/FollowButton';
import PhotoWall from '@/components/community/PhotoWall';
import { PostCardSkeleton } from '@/components/community/PostCard';
import PostList, { useCommunityShare } from '@/components/community/PostList';
import ReportModal, { type ReportTarget } from '@/components/community/ReportModal';
import Segments from '@/components/community/Segments';
import ShownAnimals from '@/components/community/ShownAnimals';
import { useCursorList } from '@/components/community/useCursorList';
import { CommunityAvatar, ConfirmModal, PlainText } from '@/components/community/primitives';
import {
  communityApi,
  communityErrorKey,
  lookupErrorKey,
  formatLongDate,
  type CommunityErrorKey,
  type CommunityPost,
  type PublicProfile,
} from '@/lib/community';
import { communityConversationPath } from '@/lib/platform';

const COUNT_LINK = 'cv-hit text-ink underline decoration-line-strong underline-offset-2 hover:text-accent-text';

function MemberView({ handle }: { handle: string }) {
  const t = useTranslations('community');
  const locale = useLocale();
  const router = useRouter();
  const { token, isGuest } = useCommunity();
  const [profile, setProfile] = useState<{ handle: string; data: PublicProfile | null; error: CommunityErrorKey | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [blocking, setBlocking] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const [blockError, setBlockError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const share = useCommunityShare(setToast);
  const [view, setView] = useState<'posts' | 'photos'>('posts');

  useEffect(() => {
    let cancelled = false;
    communityApi
      .publicProfile(token, handle)
      .then((data) => !cancelled && setProfile({ handle, data, error: null }))
      .catch((err: unknown) => !cancelled && setProfile({ handle, data: null, error: lookupErrorKey(err) }));
    return () => {
      cancelled = true;
    };
  }, [token, handle, attempt]);

  const ready = profile?.handle === handle && profile.data !== null;
  const fetchPage = useCallback((cursor: string | null) => communityApi.userPosts(token, handle, cursor), [token, handle]);
  const list = useCursorList<CommunityPost>(ready ? handle : null, fetchPage);

  if (!profile || profile.handle !== handle) {
    return (
      <SkeletonGroup label={t('member.loading')} className="grid gap-4">
        <div className="flex items-center gap-4">
          <Skeleton shape="circle" width={72} />
          <Skeleton width="30%" height={32} />
        </div>
        <PostCardSkeleton />
      </SkeletonGroup>
    );
  }
  if (profile.error === 'notFound') {
    return (
      <EmptyState
        size="page"
        headingLevel={1}
        title={t('member.notFoundTitle')}
        benefit={t('member.notFoundBody')}
        action={
          <Link href="/communaute" className={buttonClasses({ variant: 'secondary' })}>
            {t('post.backToFeed')}
          </Link>
        }
      />
    );
  }
  if (profile.error || !profile.data) {
    return <CommunityNotice errorKey={profile.error ?? 'generic'} severity="urgent" onRetry={() => setAttempt((n) => n + 1)} />;
  }
  const member = profile.data;

  const block = async () => {
    setBlockBusy(true);
    setBlockError(null);
    try {
      await communityApi.block(token, member.handle);
      forgetFeed();
      router.replace('/communaute/blocages');
    } catch (err) {
      setBlockError(t(`errors.${communityErrorKey(err)}.title`));
      setBlockBusy(false);
    }
  };

  const setFollowing = (followedByMe: boolean) =>
    setProfile({ handle, error: null, data: { ...member, followedByMe, followerCount: Math.max(0, (member.followerCount ?? 0) + (followedByMe ? 1 : -1)) } });
  const sharePath = `/communaute/u/${encodeURIComponent(member.handle)}`;
  const empty = (
    <EmptyState
      headingLevel={2}
      title={member.isMe ? t('member.emptyMineTitle') : t('member.emptyTitle')}
      benefit={member.isMe ? t('member.emptyMineBody') : t('member.emptyBody')}
      action={
        member.isMe ? (
          <Link href="/communaute/nouvelle" className={buttonClasses({ size: 'sm' })}>
            {t('feed.emptyAction')}
          </Link>
        ) : undefined
      }
    />
  );

  return (
    <>
      <header className="grid gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <CommunityAvatar url={member.avatarUrl} size={72} />
          <div className="grid min-w-0 gap-1">
            <h1 className="m-0 text-h2 text-ink [overflow-wrap:anywhere]">@{member.handle}</h1>
            <p className="m-0 font-mono text-meta text-ink-2">{t('member.since', { date: formatLongDate(member.memberSince, locale) })}</p>
            {member.followsMe ? (
              <p className="m-0">
                <Badge tone="info">{t('member.followsMe')}</Badge>
              </p>
            ) : null}
          </div>
        </div>
        {member.bio ? <PlainText text={member.bio} className="max-w-prose text-body text-ink" /> : null}
        <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-1 p-0 text-ui text-ink">
          <li>{t('member.posts', { count: member.postCount })}</li>
          <li>{member.isMe ? <Link href="/communaute/abonnements?vue=abonnes" className={COUNT_LINK}>{t('people.followers', { count: member.followerCount ?? 0 })}</Link> : t('people.followers', { count: member.followerCount ?? 0 })}</li>
          <li>{member.isMe ? <Link href="/communaute/abonnements" className={COUNT_LINK}>{t('people.following', { count: member.followingCount ?? 0 })}</Link> : t('people.following', { count: member.followingCount ?? 0 })}</li>
        </ul>
        <div className="flex flex-wrap gap-2">
          {member.isMe ? (
            <Link href="/communaute/profil" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
              {t('member.edit')}
            </Link>
          ) : isGuest ? null : (
            <>
              <FollowButton
                following={member.followedByMe === true}
                name={`@${member.handle}`}
                onToggle={(next) => (next ? communityApi.follow(token, member.handle) : communityApi.unfollow(token, member.handle))}
                onChange={setFollowing}
                onError={(key) => setToast({ type: 'error', message: t(`errors.${key}.title`) })}
              />
              {member.canMessage ? (
                <Link href={communityConversationPath(member.handle)} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
                  <Mail size={16} aria-hidden="true" />
                  {t('member.write')}
                </Link>
              ) : null}
            </>
          )}
          <Button variant="secondary" size="sm" iconStart={<Share2 size={16} aria-hidden="true" />} onClick={() => void share(sharePath, t('member.shareTitle', { handle: member.handle }))}>
            {t('card.shareShort')}
          </Button>
          {member.isMe ? null : (
            <>
              <Button variant="quiet" size="sm" iconStart={<Flag size={16} aria-hidden="true" />} onClick={() => setReport({ kind: 'user', handle: member.handle })}>
                {t('member.report')}
              </Button>
              <Button variant="quiet" size="sm" iconStart={<UserX size={16} aria-hidden="true" />} onClick={() => setBlocking(true)}>
                {t('blocks.block')}
              </Button>
            </>
          )}
        </div>
      </header>

      <ShownAnimals animals={member.animals ?? []} />

      {member.postCount > 0 ? (
        <Segments label={t('feed.typeLabel')} options={(['posts', 'photos'] as const).map((value) => ({ value, label: t(`member.view.${value}`) }))} value={view} onChange={setView} />
      ) : null}
      {view === 'photos' ? (
        <PhotoWall handle={member.handle} empty={<p className="m-0 text-body text-ink-2">{t('member.noPhotos')}</p>} />
      ) : list.loading ? (
        <SkeletonGroup label={t('feed.loading')} className="grid gap-4">
          <PostCardSkeleton />
        </SkeletonGroup>
      ) : list.error ? (
        <CommunityNotice errorKey={list.error} severity="urgent" onRetry={list.retry} />
      ) : list.items.length === 0 ? (
        empty
      ) : (
        <PostList list={list} label={t('member.listLabel', { handle: member.handle })} />
      )}

      <ReportModal target={report} token={token} onClose={() => setReport(null)} />
      <ConfirmModal
        open={blocking}
        title={t('blocks.confirmTitle', { handle: member.handle })}
        message={t('blocks.confirmBody')}
        confirmLabel={t('blocks.block')}
        busy={blockBusy}
        error={blockError}
        onConfirm={block}
        onCancel={() => setBlocking(false)}
      />
      {toast ? <Toast type={toast.type} message={toast.message} duration={4000} onClose={() => setToast(null)} /> : null}
    </>
  );
}

/** Profil public d'un membre : pseudo, avatar, présentation, animaux montrés, publications (jamais l'e-mail ni le carnet). */
export default function CommunityMemberPage({ params }: { params: Promise<{ locale: string; handle: string }> }) {
  const { handle } = use(params);
  const t = useTranslations('community');
  let decoded = handle;
  try {
    decoded = decodeURIComponent(handle);
  } catch {
    // pseudo mal encodé : utilisé tel quel (l'API répondra 404)
  }
  return (
    <CommunityGate>
      <CommunityPage narrow>
        <FeedBackLink>{t('post.backToFeed')}</FeedBackLink>
        <MemberView handle={decoded} />
      </CommunityPage>
    </CommunityGate>
  );
}
