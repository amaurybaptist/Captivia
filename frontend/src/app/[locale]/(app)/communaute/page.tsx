'use client';

import { Suspense, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { PenLine, Search, X } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { Button, EmptyState, Field, SectionHeader, SkeletonGroup, buttonClasses, cx } from '@/components/ui';
import CommunityGate, { CommunityNotice, CommunityPage, EligibilityNotice, useCommunity } from '@/components/community/CommunityGate';
import CommunityAside from '@/components/community/CommunityAside';
import CommunityNav from '@/components/community/CommunityNav';
import { recallFeed, rememberFeed } from '@/components/community/communityMemory';
import { Discover, MemberList, NothingYet, TopicList } from '@/components/community/People';
import { PostCardSkeleton } from '@/components/community/PostCard';
import PostList from '@/components/community/PostList';
import Segments from '@/components/community/Segments';
import Welcome, { useWelcome } from '@/components/community/Welcome';
import { useCursorList } from '@/components/community/useCursorList';
import { SEARCH_KINDS, TYPE_SLUGS, feedQuery, normalizeSearch, parseFeedFilters, type FeedAddress } from '@/components/community/filters';
import {
  COMMUNITY_CATEGORIES,
  COMMUNITY_LIMITS,
  POST_TYPES,
  communityApi,
  type CommunityCategory,
  type CommunityPost,
} from '@/lib/community';

function FeedSkeleton() {
  const t = useTranslations('community');
  return (
    <SkeletonGroup label={t('feed.loading')} className="grid gap-4">
      <PostCardSkeleton />
      <PostCardSkeleton withPhoto={false} />
      <PostCardSkeleton />
    </SkeletonGroup>
  );
}

function Feed() {
  const t = useTranslations('community');
  const { token, userId, isGuest, me } = useCommunity();
  const searchParams = useSearchParams();
  const panelId = useId();
  const noticeId = useId();
  const currentAddress = searchParams.toString();
  const [address, setAddress] = useState(currentAddress);
  const [filters, setFilters] = useState(() => parseFeedFilters(searchParams));
  const { type, category, q, scope, within } = filters;
  // Un invité n'a rien à suivre ; une recherche porte sur toute la communauté.
  const following = scope === 'following' && !q && !isGuest;
  const searchingPosts = !q || within === 'posts';
  const [draft, setDraft] = useState(q ?? '');
  // L'adresse change sans quitter la page (onglet « Fil », bouton du navigateur) : les filtres la suivent.
  if (address !== currentAddress) {
    const next = parseFeedFilters(searchParams);
    setAddress(currentAddress);
    setFilters(next);
    if (next.q !== q) setDraft(next.q ?? '');
  }
  const [searchError, setSearchError] = useState(false);
  // Téléphone : recherche et espèces repliées, pour que la première publication reste à l'écran.
  const [panelOpen, setPanelOpen] = useState(category !== null || q !== null);
  /** Quelqu'un ou un thème vient d'être suivi depuis le fil vide : il a peut-être de quoi se remplir. */
  const [followed, setFollowed] = useState(false);
  const welcome = useWelcome();

  const query = feedQuery(filters);
  // Retour d'une publication : même liste, même endroit, sans tout relire.
  const [left] = useState(() => recallFeed(userId, query));
  const fetchPage = useCallback(
    (cursor: string | null) => communityApi.feed(token, { type, category, q, ...(following ? { scope: 'following' as const } : {}) }, cursor),
    [token, type, category, q, following],
  );
  const list = useCursorList<CommunityPost>(searchingPosts ? query : null, fetchPage, left);

  // Retenu à chaque changement, et pas seulement en partant : la page suivante se dessine avant que
  // celle-ci ne s'efface, et son « Retour au fil » doit déjà connaître les filtres.
  const scrollY = useRef(left?.scrollY ?? 0);
  const shown = useRef({ query, items: list.items, cursor: list.cursor, at: list.readAt });
  const remember = useCallback(() => {
    if (shown.current.items.length > 0) rememberFeed({ userId, ...shown.current, scrollY: scrollY.current });
  }, [userId]);
  useEffect(() => {
    shown.current = { query, items: list.items, cursor: list.cursor, at: list.readAt };
    remember();
  }, [query, list.items, list.cursor, list.readAt, remember]);
  // Effet de mise en page : le défilement cesse d'être suivi avant que la page suivante ne remonte en haut.
  useLayoutEffect(() => {
    // Après la remise en haut de page que fait toute navigation.
    const target = scrollY.current;
    const frame = target > 0 ? requestAnimationFrame(() => window.scrollTo(0, target)) : 0;
    const onScroll = () => {
      scrollY.current = window.scrollY;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      remember();
    };
  }, [remember]);

  const applyFilters = (next: Partial<FeedAddress>) => {
    const merged = { ...filters, ...next, ...(next.q === null ? { within: 'posts' as const } : {}) };
    setFilters(merged);
    if (next.q === null) setDraft('');
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${feedQuery(merged)}`);
  };
  const search = (event: FormEvent) => {
    event.preventDefault();
    const text = normalizeSearch(draft);
    const tooShort = draft.trim() !== '' && text === null;
    setSearchError(tooShort);
    if (!tooShort && text !== q) applyFilters({ q: text });
  };
  const reset = () => {
    setDraft('');
    setSearchError(false);
    applyFilters({ type: null, category: null, q: null });
  };
  const filtered = type !== null || category !== null || q !== null;
  const canWrite = !isGuest;
  const suspended = me.reasons.includes('COMMUNITY_SUSPENDED');
  const publish = (
    <>
      <PenLine size={18} aria-hidden="true" />
      {t('feed.publish')}
    </>
  );

  return (
    <CommunityPage>
      <SectionHeader
        title={t('feed.title')}
        description={t('feed.lead')}
        actions={
          suspended ? (
            <Button disabled aria-describedby={noticeId}>
              {publish}
            </Button>
          ) : (
            <Link href={type ? `/communaute/nouvelle?type=${TYPE_SLUGS[type]}` : '/communaute/nouvelle'} className={buttonClasses()}>
              {publish}
            </Link>
          )
        }
      />
      <CommunityNav current="feed" />

      <div className="grid gap-8 lg:grid-cols-12">
        <div className="grid min-w-0 content-start gap-5 lg:col-span-8">
          {welcome.open && !suspended ? <Welcome onDismiss={welcome.dismiss} /> : null}
          {/* L'accueil porte déjà l'invitation à créer un profil. */}
          {welcome.open && me.reasons[0] === 'COMMUNITY_PROFILE_REQUIRED' ? null : <EligibilityNotice id={noticeId} />}

          <div role="group" aria-label={t('feed.filtersLabel')} className="grid gap-3">
            {q ? (
              <Segments
                label={t('feed.withinLabel')}
                options={SEARCH_KINDS.map((value) => ({ value, label: t(`feed.within.${value}`) }))}
                value={within}
                onChange={(value) => applyFilters({ within: value })}
              />
            ) : isGuest ? null : (
              <Segments
                label={t('feed.scopeLabel')}
                options={(['all', 'following'] as const).map((value) => ({ value, label: t(`feed.scope.${value}`) }))}
                value={scope}
                onChange={(value) => applyFilters({ scope: value })}
              />
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              {searchingPosts ? (
                <Segments
                  label={t('feed.typeLabel')}
                  options={(['all', ...POST_TYPES] as const).map((value) => ({ value, label: value === 'all' ? t('feed.allTypes') : t(`type.plural.${value}`) }))}
                  value={type ?? 'all'}
                  onChange={(value) => applyFilters({ type: value === 'all' ? null : value })}
                />
              ) : null}
              <Button
                variant="quiet"
                size="sm"
                className="px-2 sm:hidden"
                aria-expanded={panelOpen}
                aria-controls={panelId}
                iconStart={<Search size={18} aria-hidden="true" />}
                onClick={() => setPanelOpen((open) => !open)}
              >
                {/* Très petit écran : la loupe seule, pour garder les filtres sur une ligne. */}
                <span className="max-[359px]:sr-only">{t('feed.more')}</span>
              </Button>
            </div>
            <div id={panelId} className={cx('gap-4 sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)] sm:items-start', panelOpen ? 'grid' : 'hidden')}>
              <form role="search" onSubmit={search} noValidate>
                <Field
                  label={t('feed.searchLabel')}
                  hint={t('feed.searchHint')}
                  error={searchError ? t('feed.searchTooShort', { min: COMMUNITY_LIMITS.searchMin }) : undefined}
                >
                  {(control) => (
                    <div className="flex gap-2">
                      <input
                        {...control}
                        type="search"
                        value={draft}
                        maxLength={COMMUNITY_LIMITS.searchMax}
                        autoComplete="off"
                        enterKeyHint="search"
                        className="min-w-0 flex-1"
                        onChange={(e) => {
                          setDraft(e.target.value);
                          setSearchError(false);
                        }}
                      />
                      <Button type="submit" variant="secondary" aria-label={t('feed.search')} className="px-3">
                        <Search size={18} aria-hidden="true" />
                      </Button>
                    </div>
                  )}
                </Field>
              </form>
              {searchingPosts ? (
                <Field label={t('feed.categoryLabel')} id="feed-category">
                  <select value={category ?? ''} onChange={(e) => applyFilters({ category: (e.target.value || null) as CommunityCategory | null })}>
                    <option value="">{t('feed.allCategories')}</option>
                    {COMMUNITY_CATEGORIES.map((value) => (
                      <option key={value} value={value}>
                        {t(`categories.${value}`)}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : null}
            </div>
            {category && !panelOpen ? (
              <p className="m-0 flex flex-wrap items-center gap-x-3 text-ui text-ink-2 sm:hidden">
                <span>{t(`categories.${category}`)}</span>
                <Button variant="quiet" size="sm" iconStart={<X size={16} aria-hidden="true" />} onClick={() => applyFilters({ category: null })}>
                  {t('feed.allCategories')}
                </Button>
              </p>
            ) : null}
            {q ? (
              <p className="m-0 flex flex-wrap items-center gap-x-3 text-ui text-ink-2">
                <span dir="auto">{t('feed.searchResults', { q })}</span>
                <Button variant="quiet" size="sm" iconStart={<X size={16} aria-hidden="true" />} onClick={() => applyFilters({ q: null })}>
                  {t('feed.clearSearch')}
                </Button>
              </p>
            ) : null}
          </div>

          {q && within === 'members' ? (
            <MemberList
              listKey={`members-${q}`}
              fetchPage={(cursor) => communityApi.searchMembers(token, q, cursor)}
              label={t('feed.searchResults', { q })}
              empty={<NothingYet title={t('feed.emptySearchTitle', { q })} body={t('people.noMember')} />}
            />
          ) : q && within === 'topics' ? (
            <TopicList
              listKey={`topics-${q}`}
              load={() => communityApi.topics(token, q)}
              label={t('feed.searchResults', { q })}
              empty={<NothingYet title={t('feed.emptySearchTitle', { q })} body={t('people.noTopic')} />}
            />
          ) : list.loading ? (
            <FeedSkeleton />
          ) : list.error ? (
            <CommunityNotice errorKey={list.error} severity="urgent" onRetry={list.retry} token={token} />
          ) : list.items.length > 0 ? (
            <PostList list={list} label={t('feed.listLabel')} endMark />
          ) : filtered ? (
            <EmptyState
              headingLevel={2}
              title={q ? t('feed.emptySearchTitle', { q }) : t('feed.emptyFilteredTitle')}
              benefit={q ? t('feed.emptySearchBody') : t('feed.emptyFilteredBody')}
              action={
                <Button variant="secondary" size="sm" onClick={reset}>
                  {t('feed.resetFilters')}
                </Button>
              }
            />
          ) : following ? (
            <>
              <EmptyState
                headingLevel={2}
                title={t('feed.emptyFollowingTitle')}
                benefit={t('feed.emptyFollowingBody')}
                action={
                  followed ? (
                    <Button
                      size="sm"
                      onClick={() => {
                        setFollowed(false);
                        list.retry();
                      }}
                    >
                      {t('feed.refreshFollowing')}
                    </Button>
                  ) : undefined
                }
              />
              <Discover onFollowed={() => setFollowed(true)} />
            </>
          ) : (
            <>
              <EmptyState
                size="page"
                headingLevel={2}
                title={t('feed.emptyTitle')}
                benefit={t('feed.emptyBody')}
                action={
                  canWrite ? (
                    <Link href="/communaute/nouvelle" className={buttonClasses()}>
                      {me.profile ? t('feed.emptyAction') : t('actions.createProfile')}
                    </Link>
                  ) : undefined
                }
              />
              {me.profile ? <Discover /> : null}
            </>
          )}
        </div>

        <CommunityAside className="lg:col-span-4" />
      </div>

    </CommunityPage>
  );
}

/** Fil de la communauté : publications récentes, « Abonnements » (membres et thèmes suivis), recherche, filtres, pagination. */
export default function CommunityFeedPage() {
  return (
    <CommunityGate>
      <Suspense fallback={null}>
        <Feed />
      </Suspense>
    </CommunityGate>
  );
}
