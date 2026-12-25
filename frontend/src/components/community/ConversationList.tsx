'use client';

import { useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { EmptyState, Skeleton, SkeletonGroup, buttonClasses, cx } from '@/components/ui';
import { communityApi, type ConversationItem, type MessageBox } from '@/lib/community';
import { communityConversationPath } from '@/lib/platform';
import { CommunityNotice, useCommunity } from './CommunityGate';
import { CountPill } from './CommunityNav';
import { refreshUnreadMessages } from './communityStatus';
import { CommunityAvatar, PostTime } from './primitives';
import { LoadMore, useCursorList } from './useCursorList';
import { useVisibleInterval } from './useVisibleInterval';

const REFRESH_MS = 30_000;
type Row = ConversationItem & { id: string };
const rows = (items: ConversationItem[]): Row[] => items.map((item) => ({ ...item, id: item.handle }));

/** Conversations (ou demandes à accepter), de la plus récente à la plus ancienne. */
export default function ConversationList({ box }: { box: MessageBox }) {
  const t = useTranslations('community');
  const { token } = useCommunity();
  const fetchPage = useCallback(
    async (cursor: string | null) => {
      const page = await communityApi.conversations(token, box, cursor);
      return { ...page, items: rows(page.items) };
    },
    [token, box],
  );
  const list = useCursorList<Row>(box, fetchPage);

  useVisibleInterval(
    () => {
      refreshUnreadMessages(token);
      communityApi
        .conversations(token, box)
        .then((page) => {
          const fresh = rows(page.items);
          // Les pages suivantes, déjà lues, restent sous la première.
          const oldest = page.nextCursor ? fresh[fresh.length - 1]?.lastMessageAt : null;
          list.update((items) => [...fresh, ...items.filter((item) => oldest && item.lastMessageAt < oldest && !fresh.some((f) => f.id === item.id))]);
        })
        .catch(() => undefined);
    },
    REFRESH_MS,
    !list.loading && !list.error,
  );

  if (list.loading) {
    return (
      <SkeletonGroup label={t('messages.loading')} className="grid gap-3">
        <Skeleton shape="block" height={72} />
        <Skeleton shape="block" height={72} />
      </SkeletonGroup>
    );
  }
  if (list.error) return <CommunityNotice errorKey={list.error} severity="urgent" onRetry={list.retry} token={token} />;
  if (list.items.length === 0) {
    return box === 'requests' ? (
      <EmptyState headingLevel={2} title={t('messages.noRequestsTitle')} benefit={t('messages.noRequestsBody')} />
    ) : (
      <EmptyState
        headingLevel={2}
        title={t('messages.emptyTitle')}
        benefit={t('messages.emptyBody')}
        action={
          <Link href="/communaute/abonnements" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
            {t('people.title')}
          </Link>
        }
      />
    );
  }
  return (
    <>
      <ul className="m-0 grid list-none divide-y divide-line overflow-hidden rounded-card border border-line bg-surface p-0" aria-label={t(`messages.box.${box}`)}>
        {list.items.map((item) => (
          <li key={item.handle}>
            <Link
              href={communityConversationPath(item.handle)}
              className={cx(
                'grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-ink no-underline transition-colors hover:bg-sunken',
                item.unread > 0 && 'bg-accent-soft shadow-[inset_3px_0_0_var(--accent)]',
              )}
            >
              <CommunityAvatar url={item.avatarUrl} size={40} />
              <span className="grid min-w-0 gap-0.5">
                <span className="truncate text-ui font-semibold">@{item.handle}</span>
                {item.lastMessage ? (
                  <span dir="auto" className="truncate text-ui text-ink-2">
                    {item.lastMessage.sentByMe ? t('messages.mine', { text: item.lastMessage.body }) : item.lastMessage.body}
                  </span>
                ) : null}
              </span>
              <span className="grid justify-items-end gap-1">
                <PostTime iso={item.lastMessageAt} />
                <CountPill count={item.unread} label={t('messages.unread', { count: item.unread })} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <LoadMore count={list.items.length} hasMore={list.hasMore} loading={list.loadingMore} error={list.moreError} onLoadMore={list.loadMore} allowAuto={false} />
    </>
  );
}
