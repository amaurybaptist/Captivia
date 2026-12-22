'use client';

import { Suspense, useCallback, useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Search } from 'lucide-react';
import { api } from '@/lib/api';
import { normalizeSpeciesResult, speciesGroupById, type SpeciesGroup, type SpeciesSummary } from '@/lib/species';
import { Alert, AnimalSilhouette, Button, EmptyState, SectionHeader, Skeleton, SkeletonGroup, cx } from '@/components/ui';
import { SpeciesCard } from '@/components/species/SpeciesCard';
import { CategoryCards } from '@/components/species/CategoryCards';
import { CategoryBackdrop, CategoryTextureCredit } from '@/components/species/CategoryBackdrop';
import { CommonAnimals } from '@/components/species/CommonAnimals';
import { GbifResults } from '@/components/species/GbifResults';
import { GroupFilter } from '@/components/species/GroupFilter';
import '@/components/species/species-explorer.css';

const PAGE_SIZE = 24;
/** Délai après la dernière frappe avant de lancer la recherche. */
const TYPING_DELAY_MS = 350;
/** En dessous, une saisie ne déclenche rien pendant la frappe (« b » renverrait tout). */
const MIN_QUERY_LENGTH = 2;
const LIST_CLASS = 'm-0 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4';

interface ResultPage {
  key: string;
  items: SpeciesSummary[];
  /** Aucun résultat : fiches au nom approchant. */
  suggestions: SpeciesSummary[];
  total: number;
  error: boolean;
}

const summaries = (values: unknown[] | undefined) => (values ?? []).map(normalizeSpeciesResult).filter((s): s is SpeciesSummary => s !== null);

async function fetchSpecies(query: string, group: SpeciesGroup | null, offset: number) {
  const data = await api.searchSpecies(query, PAGE_SIZE, offset, group ? { class: group.gbifClass } : {});
  const items = summaries(data.results);
  return { items, suggestions: summaries(data.suggestions), total: typeof data.total === 'number' ? data.total : items.length };
}

/** Recherche et filtre reflétés dans l'URL : un retour depuis une fiche retrouve la même liste. */
function writeUrl(query: string, groupId: string | null) {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams(window.location.search);
  if (query) params.set('q', query);
  else params.delete('q');
  if (groupId) params.set('groupe', groupId);
  else params.delete('groupe');
  const search = params.toString();
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`);
}

function ResultsSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label}>
      <ul className={LIST_CLASS}>
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i} className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-4 rounded-card border border-line bg-surface p-3 sm:grid-cols-1 sm:gap-3">
            <Skeleton shape="block" className="size-22 sm:aspect-[3/2] sm:h-auto sm:w-full" />
            <div className="grid content-start gap-2 sm:px-1 sm:pb-1">
              <Skeleton width={`${70 - (i % 3) * 12}%`} height={20} />
              <Skeleton width="45%" />
              <Skeleton width="30%" />
            </div>
          </li>
        ))}
      </ul>
    </SkeletonGroup>
  );
}

/**
 * Recherche d'espèces. À l'arrivée : les animaux courants, puis les groupes en photos. Dès qu'une
 * recherche ou un groupe est choisi, les photos laissent la place à une rangée de filtres et aux
 * résultats, juste sous le champ.
 */
function SpeciesExplorer({ initialQuery, initialGroupId }: { initialQuery: string; initialGroupId: string | null }) {
  const t = useTranslations();
  const inputId = useId();
  const resultsId = useId();
  const [text, setText] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery.trim());
  const [groupId, setGroupId] = useState<string | null>(initialGroupId);
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState<ResultPage | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  /** Un groupe choisi sur sa photo fait disparaître celle-ci : le focus passe au titre des résultats. */
  const focusResults = useRef(false);
  // Groupe courant lu par la recherche différée (un filtre choisi pendant la frappe est conservé).
  const groupRef = useRef(groupId);
  useEffect(() => {
    groupRef.current = groupId;
  }, [groupId]);

  const group = speciesGroupById(groupId);
  const landing = !query && !group;
  const requestKey = JSON.stringify([query, groupId, attempt]);

  useEffect(() => {
    if (landing) return;
    let cancelled = false;
    fetchSpecies(query, speciesGroupById(groupId), 0)
      .then((found) => {
        if (!cancelled) setPage({ key: requestKey, ...found, error: false });
      })
      .catch(() => {
        if (!cancelled) setPage({ key: requestKey, items: [], suggestions: [], total: 0, error: true });
      });
    return () => {
      cancelled = true;
    };
  }, [landing, requestKey, query, groupId]);

  useEffect(() => {
    if (landing || !focusResults.current) return;
    focusResults.current = false;
    headingRef.current?.focus({ preventScroll: true });
    document.getElementById(resultsId)?.scrollIntoView({ block: 'start' });
  }, [landing, resultsId]);

  useEffect(() => () => {
    if (typingTimer.current) clearTimeout(typingTimer.current);
  }, []);

  const commit = useCallback((nextQuery: string, nextGroupId: string | null) => {
    if (typingTimer.current) clearTimeout(typingTimer.current);
    setQuery(nextQuery);
    setGroupId(nextGroupId);
    setMoreFailed(false);
    writeUrl(nextQuery, nextGroupId);
  }, []);

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    setText(value);
    if (typingTimer.current) clearTimeout(typingTimer.current);
    const trimmed = value.trim();
    if (trimmed.length > 0 && trimmed.length < MIN_QUERY_LENGTH) return;
    typingTimer.current = setTimeout(() => commit(trimmed, groupRef.current), TYPING_DELAY_MS);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    commit(text.trim(), groupId);
  };

  /** Changement de groupe : la saisie en cours (non encore lancée) est prise en compte. */
  const chooseGroup = (nextGroupId: string | null) => {
    const typed = text.trim();
    commit(typed.length === 0 || typed.length >= MIN_QUERY_LENGTH ? typed : query, nextGroupId);
  };
  const chooseCategory = (nextGroupId: string) => {
    focusResults.current = true;
    chooseGroup(nextGroupId);
  };

  const clearSearch = () => {
    setText('');
    commit('', groupId);
  };

  const loadMore = async () => {
    if (!page || loadingMore) return;
    const key = page.key;
    setLoadingMore(true);
    setMoreFailed(false);
    try {
      const next = await fetchSpecies(query, group, page.items.length);
      setPage((current) =>
        current && current.key === key
          ? { ...current, items: [...current.items, ...next.items.filter((s) => !current.items.some((c) => c.id === s.id))], total: next.total }
          : current,
      );
    } catch {
      setMoreFailed(true);
    } finally {
      setLoadingMore(false);
    }
  };

  const fresh = page !== null && page.key === requestKey;
  const shown = page?.error ? null : page;
  const remaining = shown ? Math.max(0, shown.total - shown.items.length) : 0;
  const heading = query ? t('speciesSearch.resultsFor', { query }) : group ? t(`speciesSearch.groups.${group.id}`) : '';

  return (
    <div className="species-explorer" data-category-texture={groupId ?? 'none'}>
      <CategoryBackdrop selectedId={groupId} />
      <div className="cv-container grid gap-6 py-6 sm:py-8">
        <SectionHeader level={1} title={t('speciesSearch.title')} description={t('speciesSearch.intro')} className="species-explorer__surface" />

        <form role="search" onSubmit={onSubmit} className="species-explorer__surface grid gap-2">
          <label htmlFor={inputId} className="text-ui font-medium text-ink">
            {t('speciesSearch.label')}
          </label>
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Search size={18} strokeWidth={1.75} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3" />
              <input
                id={inputId}
                type="search"
                value={text}
                onChange={onChange}
                placeholder={t('speciesSearch.placeholder')}
                autoComplete="off"
                enterKeyHint="search"
                aria-controls={landing ? undefined : resultsId}
                className="w-full pl-10"
              />
            </div>
            <Button type="submit">{t('speciesSearch.submit')}</Button>
          </div>
        </form>

        {landing ? (
          <>
            <CommonAnimals headingId={`${resultsId}-common`} />
            <section aria-labelledby={`${resultsId}-groups`} className="grid min-w-0 gap-2">
              <h2 id={`${resultsId}-groups`} className="m-0 rounded-control bg-surface px-4 py-3 text-h4">
                {t('speciesSearch.browseTitle')}
              </h2>
              <CategoryCards selectedId={null} onSelect={chooseCategory} />
            </section>
          </>
        ) : (
          <section id={resultsId} aria-labelledby={`${resultsId}-title`} className="species-explorer__surface species-explorer__results grid gap-4">
            <GroupFilter selectedId={groupId} onSelect={chooseGroup} />
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-2">
              <h2 id={`${resultsId}-title`} ref={headingRef} tabIndex={-1} className="m-0 text-h4 break-words focus:outline-none">
                {heading}
              </h2>
              <p className="m-0 font-mono text-meta text-ink-2" role="status">
                {shown && fresh ? t('speciesSearch.count', { count: shown.total }) : null}
              </p>
            </div>

            {page === null || (!fresh && (page.error || page.items.length === 0)) ? (
              <ResultsSkeleton label={t('speciesSearch.loading')} />
            ) : fresh && page.error ? (
              <Alert
                severity="warning"
                title={t('speciesSearch.errorTitle')}
                action={
                  <Button variant="secondary" size="sm" onClick={() => setAttempt((n) => n + 1)}>
                    {t('common.retry')}
                  </Button>
                }
              >
                {t('speciesSearch.errorBody')}
              </Alert>
            ) : fresh && page.items.length === 0 ? (
              <>
                <EmptyState
                  title={query ? t('speciesSearch.emptyTitle', { query }) : t('speciesSearch.emptyGroupTitle')}
                  benefit={group && query ? t('speciesSearch.emptyGroupBenefit') : t('speciesSearch.emptyBenefit')}
                  illustration={<AnimalSilhouette kind={group?.silhouette ?? 'other'} size={56} />}
                  action={
                    group && query ? (
                      <Button variant="secondary" size="sm" wrap onClick={() => commit(query, null)}>
                        {t('speciesSearch.allGroups')}
                      </Button>
                    ) : query ? (
                      <Button variant="secondary" size="sm" onClick={clearSearch}>
                        {t('speciesSearch.clear')}
                      </Button>
                    ) : undefined
                  }
                />
                {page.suggestions.length > 0 ? (
                  <section aria-labelledby={`${resultsId}-close`} className="grid gap-3">
                    <h3 id={`${resultsId}-close`} className="m-0 text-h4">
                      {t('speciesSearch.suggestionsTitle')}
                    </h3>
                    <ul className={LIST_CLASS}>
                      {page.suggestions.map((species) => (
                        <SpeciesCard key={species.id} species={species} />
                      ))}
                    </ul>
                  </section>
                ) : null}
              </>
            ) : shown ? (
              <div className={cx('grid gap-4 transition-opacity', !fresh && 'opacity-60')} aria-busy={!fresh || undefined}>
                <ul className={LIST_CLASS}>
                  {shown.items.map((species) => (
                    <SpeciesCard key={species.id} species={species} />
                  ))}
                </ul>
                {fresh && remaining > 0 ? (
                  <div className="grid justify-items-start gap-2">
                    <Button variant="secondary" loading={loadingMore} onClick={loadMore}>
                      {t('speciesSearch.more', { count: Math.min(PAGE_SIZE, remaining) })}
                    </Button>
                    {moreFailed ? (
                      <p role="alert" className="m-0 text-ui text-danger">
                        {t('speciesSearch.moreFailed')}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
            {fresh && !page.error && query ? <GbifResults key={requestKey} query={query} group={group} /> : null}
          </section>
        )}
        <CategoryTextureCredit selectedId={groupId} />
      </div>
    </div>
  );
}

function SpeciesSearchView() {
  const searchParams = useSearchParams();
  return <SpeciesExplorer initialQuery={searchParams.get('q') ?? ''} initialGroupId={speciesGroupById(searchParams.get('groupe'))?.id ?? null} />;
}

/**
 * `useSearchParams` exige une frontière Suspense (export statique de l'app mobile). Son repli est la
 * page d'arrivée elle-même : les animaux courants et leurs liens sont dans le HTML.
 */
export default function SpeciesSearchPage() {
  return (
    <Suspense fallback={<SpeciesExplorer initialQuery="" initialGroupId={null} />}>
      <SpeciesSearchView />
    </Suspense>
  );
}
