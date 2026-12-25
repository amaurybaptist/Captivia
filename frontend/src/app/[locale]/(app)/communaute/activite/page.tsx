'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AtSign, CheckCircle2, Heart, MessageCircle, ShieldCheck, UserPlus, type LucideIcon } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { Button, EmptyState, SectionHeader, Skeleton, SkeletonGroup, buttonClasses, cx } from '@/components/ui';
import CommunityGate, { CommunityNotice, CommunityPage, useCommunity } from '@/components/community/CommunityGate';
import CommunityNav from '@/components/community/CommunityNav';
import { setUnreadActivity, useCommunityStatus } from '@/components/community/communityStatus';
import { useDecisionTitle } from '@/components/community/Decisions';
import { CommunityAvatar, PlainText, PostTime } from '@/components/community/primitives';
import { LoadMore, useCursorList } from '@/components/community/useCursorList';
import { communityApi, isAllowedMediaUrl, type ActivityItem, type ActivityKind } from '@/lib/community';
import { communityDecisionPath, communityPostPath, communityProfilePath } from '@/lib/platform';

const ICONS: Record<ActivityKind, LucideIcon> = {
  comment: MessageCircle,
  reply: MessageCircle,
  mention: AtSign,
  like: Heart,
  helpful: CheckCircle2,
  follow: UserPlus,
  moderation: ShieldCheck,
};

function hrefOf(item: ActivityItem): string {
  if (item.kind === 'follow') return item.count === 1 && item.actor?.handle ? communityProfilePath(item.actor.handle) : '/communaute/abonnements?vue=abonnes';
  if (item.decision) return communityDecisionPath(item.decision.id);
  if (item.post) return communityPostPath(item.post.id, item.commentId ?? undefined);
  return '/communaute/decisions';
}

/** Phrase d'une ligne : qui, combien, et sur quoi (un membre peut répondre deux fois, mais n'aime qu'une). */
function useActivitySentence() {
  const t = useTranslations('community');
  const titleOf = useDecisionTitle();
  return (item: ActivityItem): string => {
    if (item.kind === 'moderation') {
      if (!item.decision) return t('decisions.titles.OTHER');
      const { appealStatus } = item.decision;
      return appealStatus === 'UPHELD' || appealStatus === 'REVERSED' ? t(`activity.appeal.${appealStatus}`) : titleOf(item.decision);
    }
    const name = item.actor?.handle ? `@${item.actor.handle}` : t('activity.someone');
    const isQuestion = item.post?.type === 'QUESTION';
    const values = { name, count: item.count, others: Math.max(0, item.count - 1) };
    if (item.kind === 'comment') return t(isQuestion ? 'activity.answer' : 'activity.comment', values);
    return t(`activity.${item.kind}`, values);
  };
}

/** Ce que l'on trouve en ouvrant une décision : la réponse de l'équipe, ou le motif et les recours. */
function decisionHint({ decision }: ActivityItem): 'activity.answerHint' | 'activity.decisionHint' {
  const answered = decision?.appealStatus === 'UPHELD' || decision?.appealStatus === 'REVERSED';
  const favourable = decision?.action === 'RESTORE' || decision?.action === 'UNSUSPEND';
  return answered || favourable ? 'activity.answerHint' : 'activity.decisionHint';
}

function ActivityRow({ item, onOpen }: { item: ActivityItem; onOpen: () => void }) {
  const t = useTranslations('community');
  const sentence = useActivitySentence()(item);
  const Icon = ICONS[item.kind] ?? MessageCircle;
  const excerpt = item.kind === 'moderation' ? t(decisionHint(item)) : (item.excerpt ?? item.post?.excerpt ?? '');
  return (
    <li>
      <Link
        href={hrefOf(item)}
        onClick={onOpen}
        className={cx(
          'grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-start gap-3 px-4 py-3 text-ink no-underline transition-colors hover:bg-sunken',
          !item.read && 'bg-accent-soft shadow-[inset_3px_0_0_var(--accent)]',
        )}
      >
        {item.kind === 'moderation' ? (
          <span aria-hidden="true" className="inline-flex size-10 items-center justify-center rounded-full border border-line bg-sunken text-ink-2">
            <Icon size={20} strokeWidth={1.5} />
          </span>
        ) : (
          <span className="relative">
            <CommunityAvatar url={item.actor?.avatarUrl} size={40} />
            <span aria-hidden="true" className="absolute -right-1 -bottom-1 inline-flex size-5 items-center justify-center rounded-full border border-line bg-surface text-accent-text">
              <Icon size={12} strokeWidth={2} />
            </span>
          </span>
        )}
        <span className="grid min-w-0 gap-0.5">
          <span className={cx('text-ui [overflow-wrap:anywhere]', item.read ? 'text-ink' : 'font-semibold text-ink')}>
            {item.read ? null : <span className="sr-only">{t('activity.unreadMark')} </span>}
            {sentence}
          </span>
          {excerpt ? <PlainText text={excerpt} as="div" className="line-clamp-2 text-ui text-ink-2" /> : null}
          <PostTime iso={item.at} />
        </span>
        {item.post?.imageUrl && isAllowedMediaUrl(item.post.imageUrl) ? (
          // eslint-disable-next-line @next/next/no-img-element -- vignette distante non optimisée (export statique mobile)
          <img src={item.post.imageUrl} alt="" width={44} height={44} loading="lazy" decoding="async" className="size-11 rounded-control border border-line object-cover" />
        ) : null}
      </Link>
    </li>
  );
}

function ActivityView() {
  const t = useTranslations('community');
  const { token, isGuest, me } = useCommunity();
  const fetchPage = useCallback((cursor: string | null) => communityApi.activity(token, cursor), [token]);
  const list = useCursorList<ActivityItem>(isGuest ? null : 'activity', fetchPage);
  const { items, update } = list;
  const { unread } = useCommunityStatus();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  /** Une ligne ouverte, ou toutes. */
  const markRead = async (id?: string) => {
    const { count } = await communityApi.markActivityRead(token, id ? { ids: [id] } : {});
    setUnreadActivity(token, count);
    update((prev) => prev.map((item) => (!id || item.id === id ? { ...item, read: true } : item)));
  };

  // La pastille de la navigation peut dater d'une demi-minute : la page repart du nombre exact.
  useEffect(() => {
    if (isGuest || list.loading || list.error) return;
    communityApi
      .unreadActivity(token)
      .then(({ count }) => setUnreadActivity(token, count))
      .catch(() => undefined);
  }, [token, isGuest, list.loading, list.error]);

  if (isGuest) return <CommunityNotice errorKey="guest" severity="info" />;
  if (list.loading) {
    return (
      <SkeletonGroup label={t('activity.loading')} className="grid gap-3">
        <Skeleton shape="block" height={72} />
        <Skeleton shape="block" height={72} />
        <Skeleton shape="block" height={72} />
      </SkeletonGroup>
    );
  }
  if (list.error) return <CommunityNotice errorKey={list.error} severity="urgent" onRetry={list.retry} token={token} />;
  if (items.length === 0) {
    return (
      <EmptyState
        size="page"
        headingLevel={2}
        title={t('activity.emptyTitle')}
        benefit={t('activity.emptyBody')}
        action={
          <Link href="/communaute" className={buttonClasses({ variant: 'secondary' })}>
            {t('activity.emptyAction')}
          </Link>
        }
      />
    );
  }

  return (
    <>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="m-0 text-ui text-ink-2" role="status">
          {unread > 0 ? t('nav.unread', { count: unread }) : t('activity.allRead')}
        </p>
        {unread > 0 ? (
          <Button
            variant="secondary"
            size="sm"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setFailed(false);
              try {
                await markRead();
              } catch {
                setFailed(true);
              } finally {
                setBusy(false);
              }
            }}
          >
            {t('activity.markAll')}
          </Button>
        ) : null}
      </div>
      {failed ? (
        <p role="alert" className="m-0 text-ui font-medium text-danger">
          {t('activity.markFailed')}
        </p>
      ) : null}
      <ul className="m-0 grid list-none divide-y divide-line overflow-hidden rounded-card border border-line bg-surface p-0" aria-label={t('activity.listLabel')}>
        {items.map((item) => (
          <ActivityRow key={item.id} item={item} onOpen={() => (item.read ? undefined : void markRead(item.id).catch(() => undefined))} />
        ))}
      </ul>
      <LoadMore count={items.length} hasMore={list.hasMore} loading={list.loadingMore} error={list.moreError} onLoadMore={list.loadMore} allowAuto={false} endMark />
      <p className="m-0 text-meta text-ink-2">
        {t('activity.retention')}{' '}
        {me.profile ? (
          <Link href="/communaute/profil#notifications" className="text-accent-text underline underline-offset-2">
            {t('activity.settings')}
          </Link>
        ) : null}
      </p>
    </>
  );
}

/** Activité : réponses, mentions, « j'aime », nouveaux abonnés et décisions qui me concernent, regroupés, sur 90 jours. */
export default function CommunityActivityPage() {
  const t = useTranslations('community');
  return (
    <CommunityGate>
      <CommunityPage narrow>
        <SectionHeader title={t('activity.title')} description={t('activity.lead')} />
        <CommunityNav current="activity" />
        <ActivityView />
      </CommunityPage>
    </CommunityGate>
  );
}
