'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { X } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { SpeciesName } from '@/components/species/SpeciesName';
import { Button, EmptyState, Skeleton, SkeletonGroup, Toast } from '@/components/ui';
import { animalSpeciesName, communityApi, communityErrorKey, type CommunityErrorKey, type MemberItem, type Page, type TopicItem } from '@/lib/community';
import { communityProfilePath, communityTopicPath } from '@/lib/platform';
import { CommunityNotice, useCommunity } from './CommunityGate';
import FollowButton from './FollowButton';
import { CommunityAvatar } from './primitives';
import { LoadMore, useCursorList } from './useCursorList';

const ROWS = 'm-0 grid list-none divide-y divide-line rounded-card border border-line bg-surface p-0';

function MemberRow({
  member,
  onChange,
  onError,
  extra,
}: {
  member: MemberItem;
  onChange: (following: boolean) => void;
  onError: (key: CommunityErrorKey) => void;
  extra?: ReactNode;
}) {
  const { token, isGuest, me } = useCommunity();
  const isMe = me.profile?.handle === member.handle;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <CommunityAvatar url={member.avatarUrl} size={40} />
      <div className="grid min-w-32 flex-1 gap-0.5">
        <Link href={communityProfilePath(member.handle)} className="cv-hit justify-self-start text-ui font-semibold text-ink no-underline [overflow-wrap:anywhere] hover:text-accent-text hover:underline">
          @{member.handle}
        </Link>
        {member.bio ? (
          <p dir="auto" className="m-0 line-clamp-2 text-ui text-ink-2 [overflow-wrap:anywhere]">
            {member.bio}
          </p>
        ) : null}
      </div>
      {/* Suivre demande un profil : un invité lit, sans boutons qui refusent. */}
      {isGuest || isMe ? null : (
        <FollowButton
          following={member.followedByMe}
          name={`@${member.handle}`}
          onToggle={(next) => (next ? communityApi.follow(token, member.handle) : communityApi.unfollow(token, member.handle))}
          onChange={onChange}
          onError={onError}
        />
      )}
      {extra}
    </li>
  );
}

/** Nom d'espèce d'un thème, dans la langue du lecteur, avec son nom latin. */
export function TopicName({ topic }: { topic: Pick<TopicItem, 'species' | 'names' | 'scientificName'> }) {
  const locale = useLocale();
  const name = animalSpeciesName(topic, locale);
  return (
    <>
      <SpeciesName display={name} />
      {name.isLatin ? null : (
        <i lang="la" className="latin block text-meta font-normal text-ink-2">
          {topic.scientificName}
        </i>
      )}
    </>
  );
}

export function useTopicLabel() {
  const locale = useLocale();
  return (topic: Pick<TopicItem, 'species' | 'names' | 'scientificName'>) => animalSpeciesName(topic, locale).name;
}

function TopicRow({ topic, onChange, onError }: { topic: TopicItem; onChange: (following: boolean) => void; onError: (key: CommunityErrorKey) => void }) {
  const { token, isGuest } = useCommunity();
  const label = useTopicLabel()(topic);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <Link href={communityTopicPath(topic.speciesId)} className="cv-hit min-w-32 flex-1 text-ui font-semibold text-ink no-underline [overflow-wrap:anywhere] hover:text-accent-text">
        <TopicName topic={topic} />
      </Link>
      {isGuest ? null : (
        <FollowButton
          following={topic.followedByMe}
          name={label}
          onToggle={(next) => (next ? communityApi.followTopic(token, topic.speciesId) : communityApi.unfollowTopic(token, topic.speciesId))}
          onChange={onChange}
          onError={onError}
        />
      )}
    </li>
  );
}

/** Refus d'une bascule (limite atteinte, profil à créer…), dit une fois, sans casser la liste. */
function useFailure() {
  const t = useTranslations('community');
  const [failed, setFailed] = useState<CommunityErrorKey | null>(null);
  const toast = failed ? <Toast type="error" message={t(`errors.${failed}.title`)} duration={4000} onClose={() => setFailed(null)} /> : null;
  return { setFailed, toast };
}

function RowsSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="grid gap-3">
      <Skeleton shape="block" height={64} />
      <Skeleton shape="block" height={64} />
      <Skeleton shape="block" height={64} />
    </SkeletonGroup>
  );
}

/** Liste paginée de membres : recherche, abonnés, abonnements. */
export function MemberList({
  listKey,
  fetchPage,
  label,
  empty,
  onRemove,
}: {
  listKey: string;
  fetchPage: (cursor: string | null) => Promise<Page<MemberItem>>;
  label: string;
  empty: ReactNode;
  /** Mes abonnés : retirer quelqu'un. */
  onRemove?: (handle: string) => Promise<unknown>;
}) {
  const t = useTranslations('community');
  const load = useCallback(
    async (cursor: string | null) => {
      const page = await fetchPage(cursor);
      return { ...page, items: page.items.map((member) => ({ ...member, id: member.handle })) };
    },
    [fetchPage],
  );
  const list = useCursorList<MemberItem & { id: string }>(listKey, load);
  const { setFailed, toast } = useFailure();
  const [removing, setRemoving] = useState<string | null>(null);

  const remove = async (handle: string) => {
    setRemoving(handle);
    try {
      await onRemove?.(handle);
      list.update((items) => items.filter((m) => m.handle !== handle));
    } catch (err) {
      setFailed(communityErrorKey(err));
    } finally {
      setRemoving(null);
    }
  };

  if (list.loading) return <RowsSkeleton label={t('people.loading')} />;
  if (list.error) return <CommunityNotice errorKey={list.error} severity="urgent" onRetry={list.retry} />;
  if (list.items.length === 0) return <>{empty}</>;
  return (
    <>
      <ul className={ROWS} aria-label={label}>
        {list.items.map((member) => (
          <MemberRow
            key={member.handle}
            member={member}
            onChange={(followedByMe) => list.update((items) => items.map((m) => (m.handle === member.handle ? { ...m, followedByMe } : m)))}
            onError={setFailed}
            extra={
              onRemove ? (
                <Button
                  variant="quiet"
                  size="sm"
                  className="px-2"
                  loading={removing === member.handle}
                  aria-label={t('people.removeFollower', { handle: member.handle })}
                  title={t('people.removeFollower', { handle: member.handle })}
                  onClick={() => void remove(member.handle)}
                >
                  <X size={18} aria-hidden="true" />
                </Button>
              ) : null
            }
          />
        ))}
      </ul>
      <LoadMore count={list.items.length} hasMore={list.hasMore} loading={list.loadingMore} error={list.moreError} onLoadMore={list.loadMore} allowAuto={false} />
      {toast}
    </>
  );
}

/** Thèmes : recherche, ou ceux que je suis. Liste courte, sans pagination. */
export function TopicList({ listKey, load, label, empty }: { listKey: string; load: () => Promise<{ items: TopicItem[] }>; label: string; empty: ReactNode }) {
  const t = useTranslations('community');
  const fetchPage = useCallback(async () => {
    const { items } = await load();
    return { items: items.map((topic) => ({ ...topic, id: String(topic.speciesId) })), nextCursor: null };
  }, [load]);
  const list = useCursorList<TopicItem & { id: string }>(listKey, fetchPage);
  const { setFailed, toast } = useFailure();

  if (list.loading) return <RowsSkeleton label={t('people.loading')} />;
  if (list.error) return <CommunityNotice errorKey={list.error} severity="urgent" onRetry={list.retry} />;
  if (list.items.length === 0) return <>{empty}</>;
  return (
    <>
      <ul className={ROWS} aria-label={label}>
        {list.items.map((topic) => (
          <TopicRow
            key={topic.speciesId}
            topic={topic}
            onChange={(followedByMe) => list.update((items) => items.map((other) => (other.speciesId === topic.speciesId ? { ...other, followedByMe } : other)))}
            onError={setFailed}
          />
        ))}
      </ul>
      {toast}
    </>
  );
}

/**
 * Qui et quoi suivre : espèces de mes animaux d'abord, puis thèmes et membres qui ont publié
 * récemment. Rien ne s'affiche si l'API n'a rien à proposer ou ne répond pas : le fil reste utilisable.
 */
export function Discover({ onFollowed }: { onFollowed?: () => void }) {
  const t = useTranslations('community');
  const { token } = useCommunity();
  const [data, setData] = useState<{ members: MemberItem[]; topics: TopicItem[] } | null>(null);
  const { setFailed, toast } = useFailure();

  useEffect(() => {
    let cancelled = false;
    communityApi
      .suggestions(token)
      .then((next) => !cancelled && setData(next))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (!data || data.members.length + data.topics.length === 0) return null;
  const changed = (following: boolean) => {
    if (following) onFollowed?.();
  };
  return (
    <div className="grid gap-6">
      {data.topics.length > 0 ? (
        <section className="grid gap-3" aria-labelledby="themes-a-suivre">
          <h2 id="themes-a-suivre" className="m-0 font-display text-h4 font-semibold text-ink">
            {t('discover.topics')}
          </h2>
          <ul className={ROWS}>
            {data.topics.map((topic) => (
              <TopicRow
                key={topic.speciesId}
                topic={topic}
                onChange={(followedByMe) => {
                  setData((prev) => prev && { ...prev, topics: prev.topics.map((o) => (o.speciesId === topic.speciesId ? { ...o, followedByMe } : o)) });
                  changed(followedByMe);
                }}
                onError={setFailed}
              />
            ))}
          </ul>
        </section>
      ) : null}
      {data.members.length > 0 ? (
        <section className="grid gap-3" aria-labelledby="membres-a-suivre">
          <div className="grid gap-0.5">
            <h2 id="membres-a-suivre" className="m-0 font-display text-h4 font-semibold text-ink">
              {t('discover.members')}
            </h2>
            <p className="m-0 text-ui text-ink-2">{t('discover.membersHint')}</p>
          </div>
          <ul className={ROWS}>
            {data.members.map((member) => (
              <MemberRow
                key={member.handle}
                member={member}
                onChange={(followedByMe) => {
                  setData((prev) => prev && { ...prev, members: prev.members.map((o) => (o.handle === member.handle ? { ...o, followedByMe } : o)) });
                  changed(followedByMe);
                }}
                onError={setFailed}
              />
            ))}
          </ul>
        </section>
      ) : null}
      {toast}
    </div>
  );
}

/** Rien à lister : une phrase et ce qu'on peut faire. */
export function NothingYet({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return <EmptyState headingLevel={2} title={title} benefit={body} action={action} />;
}
