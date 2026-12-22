'use client';

import { Suspense, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { PenLine, Search, X } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { AnimalSilhouette, Button, EmptyState, Field, SectionHeader, SkeletonGroup, Toast, buttonClasses, cx } from '@/components/ui';
import CommunityGate, { CommunityNotice, CommunityPage, EligibilityNotice, useCommunity } from '@/components/community/CommunityGate';
import CommunityAside from '@/components/community/CommunityAside';
import CommunityNav from '@/components/community/CommunityNav';
import { patchFeedPost, recallFeed, rememberFeed } from '@/components/community/communityMemory';
import PostCard, { PostCardSkeleton } from '@/components/community/PostCard';
import ReportModal, { type ReportTarget } from '@/components/community/ReportModal';
import { LoadMore, useCursorList } from '@/components/community/useCursorList';
import { TYPE_SLUGS, feedQuery, normalizeSearch, parseFeedFilters } from '@/components/community/filters';
import {
  COMMUNITY_CATEGORIES,
  COMMUNITY_LIMITS,
  POST_TYPES,
  communityApi,
  type CommunityCategory,
  type CommunityErrorKey,
  type CommunityPost,
  type FeedFilters,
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
  const { type, category, q } = filters;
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
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [toast, setToast] = useState<CommunityErrorKey | null>(null);

  const query = feedQuery(filters);
  // Retour d'une publication : même liste, même endroit, sans tout relire.
  const [left] = useState(() => recallFeed(userId, query));
  const fetchPage = useCallback((cursor: string | null) => communityApi.feed(token, { type, category, q }, cursor), [token, type, category, q]);
  const list = useCursorList<CommunityPost>(query, fetchPage, left);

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

  const applyFilters = (next: Partial<FeedFilters>) => {
    const merged = { ...filters, ...next };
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
          <EligibilityNotice id={noticeId} />

          <div role="group" aria-label={t('feed.filtersLabel')} className="grid gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div role="group" aria-label={t('feed.typeLabel')} className="inline-flex w-fit rounded-control border border-line-field bg-surface p-0.5">
                {[null, ...POST_TYPES].map((value) => {
                  const active = type === value;
                  return (
                    <button
                      key={value ?? 'all'}
                      type="button"
                      aria-pressed={active}
                      onClick={() => applyFilters({ type: value })}
                      className={cx(
                        'min-h-10 rounded-[4px] px-3 text-ui font-medium transition-colors pointer-coarse:min-h-11',
                        active ? 'bg-accent text-on-accent' : 'text-ink-2 hover:bg-sunken hover:text-ink',
                      )}
                    >
                      {value ? t(`type.plural.${value}`) : t('feed.allTypes')}
                    </button>
                  );
                })}
              </div>
              <Button
                variant="quiet"
                size="sm"
                className="px-2 sm:hidden"
                aria-expanded={panelOpen}
                aria-controls={panelId}
                iconStart={<Search size={18} aria-hidden="true" />}
                onClick={() => setPanelOpen((open) => !open)}
              >
                {t('feed.more')}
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

          {list.loading ? (
            <FeedSkeleton />
          ) : list.error ? (
            <CommunityNotice errorKey={list.error} severity="urgent" onRetry={list.retry} token={token} />
          ) : list.items.length === 0 ? (
            filtered ? (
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
            ) : (
              <EmptyState
                size="page"
                headingLevel={2}
                illustration={<AnimalSilhouette kind="bird" size={72} />}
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
            )
          ) : (
            <>
              <ul className="m-0 grid list-none gap-4 p-0" aria-label={t('feed.listLabel')}>
                {list.items.map((post) => (
                  <li key={post.id}>
                    <PostCard
                      post={post}
                      token={token}
                      readOnly={isGuest}
                      onReport={(p) => setReport({ kind: 'post', id: p.id })}
                      onLike={(state) => {
                        list.update((items) => items.map((p) => (p.id === post.id ? { ...p, ...state } : p)));
                        patchFeedPost(post.id, state);
                      }}
                      onError={setToast}
                    />
                  </li>
                ))}
              </ul>
              <LoadMore count={list.items.length} hasMore={list.hasMore} loading={list.loadingMore} error={list.moreError} onLoadMore={list.loadMore} endMark />
            </>
          )}
        </div>

        <CommunityAside className="lg:col-span-4" />
      </div>

      <ReportModal target={report} token={token} onClose={() => setReport(null)} />
      {toast ? <Toast type="error" message={t(`errors.${toast}.title`)} duration={4000} onClose={() => setToast(null)} /> : null}
    </CommunityPage>
  );
}

/** Fil de la communauté : publications récentes, recherche, filtres par type et par espèce, pagination. */
export default function CommunityFeedPage() {
  return (
    <CommunityGate>
      <Suspense fallback={null}>
        <Feed />
      </Suspense>
    </CommunityGate>
  );
}
