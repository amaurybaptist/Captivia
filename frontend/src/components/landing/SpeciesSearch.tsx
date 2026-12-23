'use client';

import { useId, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { api, type SearchSpeciesFilters } from '@/lib/api';
import { Link } from '@/i18n/navigation';
import { speciesPath } from '@/lib/platform';
import { groupLabelKey, normalizeSpeciesResult, speciesDisplayName, type SpeciesSummary } from '@/lib/species';
import { SpeciesName } from '@/components/species/SpeciesName';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';

/** Groupes proposés en raccourci (classes GBIF). */
const GROUPS = ['Mammalia', 'Aves', 'Reptilia', 'Amphibia', 'Actinopterygii', 'Insecta'];

const PAGE_SIZE = 24;
const SUGGEST_DELAY_MS = 300;

const normalize = (results: unknown[] | undefined) => (results ?? []).map(normalizeSpeciesResult).filter((s): s is SpeciesSummary => s !== null);

/**
 * Recherche de fiches espèces (fonction réelle de l'API) : champ libellé, suggestions pendant la
 * saisie, raccourcis par groupe, résultats paginés. Secondaire sur la landing : elle se place
 * après l'offre, pour qui veut lire une fiche avant de créer son carnet.
 */
export function SpeciesSearch() {
  const t = useTranslations();
  const locale = useLocale();
  const inputId = useId();
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<string | null>(null);
  const [results, setResults] = useState<SpeciesSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  /** Requête des résultats affichés (« Voir plus » la reprend, même si le champ a changé). */
  const [searchedQuery, setSearchedQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<SpeciesSummary[] | null>(null);
  /** Une recherche a répondu : sans résultat, on le dit. */
  const [searched, setSearched] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const suggestTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Dernière demande de suggestions : une réponse en retard ne rouvre pas la liste. */
  const suggestRequest = useRef(0);

  /** Dernière recherche : une réponse en retard n'écrase pas la suivante. */
  const searchRequest = useRef(0);

  const groupLabel = (value: string) => {
    const key = `home.taxonomy.${value}`;
    return t.has(key) ? t(key) : value;
  };
  const displayOf = (s: SpeciesSummary) => speciesDisplayName(locale, s.commonNameFr, s.latin, s.names);
  const groupOf = (s: SpeciesSummary) => (s.group ? t(groupLabelKey(s.group, s.silhouette)) : null);

  const cancelSuggestions = () => {
    suggestRequest.current += 1;
    if (suggestTimer.current) clearTimeout(suggestTimer.current);
  };
  const closeSuggestions = () => {
    cancelSuggestions();
    setSuggestions(null);
  };

  /**
   * La requête est passée en paramètre : un clic sur un groupe vide le champ et doit chercher
   * sans l'ancienne requête (l'état `query` n'est pas encore à jour dans ce rendu).
   */
  const runSearch = async (nextOffset: number, nextGroup: string | null = group, nextQuery: string = query) => {
    closeSuggestions();
    const request = (searchRequest.current += 1);
    setLoading(true);
    setError(null);
    try {
      const filters: SearchSpeciesFilters = nextGroup ? { class: nextGroup } : {};
      const data = await api.searchSpecies(nextQuery.trim(), PAGE_SIZE, nextOffset, filters);
      if (request !== searchRequest.current) return;
      const found = normalize(data.results);
      setResults((prev) => (nextOffset === 0 ? found : [...prev, ...found]));
      setTotal(data.total ?? found.length);
      setOffset(nextOffset);
      setSearchedQuery(nextQuery);
      setSearched(true);
    } catch {
      if (request !== searchRequest.current) return;
      setResults([]);
      setTotal(0);
      setSearched(false);
      setError(t('landing.search.unavailable'));
    } finally {
      if (request === searchRequest.current) setLoading(false);
    }
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!query.trim() && !group) return;
    await runSearch(0);
  };

  const onChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    setQuery(value);
    cancelSuggestions();
    if (value.trim().length <= 2) {
      setSuggestions(null);
      return;
    }
    const request = suggestRequest.current;
    suggestTimer.current = setTimeout(async () => {
      // Demande en échec : pas de liste. « Aucun résultat » serait faux.
      const found = await api.searchSpecies(value, 8, 0).then((data) => normalize(data.results), () => null);
      if (request === suggestRequest.current) setSuggestions(found);
    }, SUGGEST_DELAY_MS);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    cancelSuggestions();
    if (suggestions === null) return;
    // Sans quoi Échap viderait aussi le champ (`type="search"`).
    event.preventDefault();
    closeSuggestions();
    inputRef.current?.focus();
  };

  const onBlur = (event: React.FocusEvent<HTMLFormElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) closeSuggestions();
  };

  const onGroup = async (value: string) => {
    const next = group === value ? null : value;
    setGroup(next);
    if (next) {
      setQuery('');
      await runSearch(0, next, '');
    } else {
      searchRequest.current += 1;
      setLoading(false);
      setResults([]);
      setTotal(0);
      setOffset(0);
      setSearched(false);
    }
  };

  const noResults = searched && !loading && results.length === 0;
  let status = '';
  if (suggestions !== null) status = t('landing.search.suggestionCount', { count: suggestions.length });
  else if (loading) status = t('common.loading');
  else if (noResults) status = t('home.noResults');
  else if (results.length > 0) status = t('landing.search.results', { count: total || results.length });

  return (
    <div className="grid gap-6">
      <form onSubmit={onSubmit} onKeyDown={onKeyDown} onBlur={onBlur} role="search" className="relative grid gap-2">
        <label htmlFor={inputId} className="text-ui font-medium text-ink">
          {t('landing.search.label')}
        </label>
        <div className="flex gap-2">
          <input
            ref={inputRef}
            id={inputId}
            type="search"
            value={query}
            onChange={onChange}
            placeholder={t('landing.search.placeholder')}
            autoComplete="off"
            className="min-w-0 flex-1"
          />
          <Button type="submit">{t('landing.search.submit')}</Button>
        </div>
        {suggestions !== null && query.trim().length > 2 ? (
          <div
            // Safari ne donne pas le focus aux liens cliqués : sans cela, la liste se fermerait avant le clic.
            onMouseDown={(event) => event.preventDefault()}
            className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-card border border-line-strong bg-surface shadow-overlay"
          >
            {suggestions.length === 0 ? (
              <p className="m-0 px-4 py-3 text-ui text-ink-2">{t('home.noResults')}</p>
            ) : (
              <ul aria-label={t('landing.search.suggestions')} className="m-0 list-none p-1">
                {suggestions.map((s) => (
                  <li key={s.id}>
                    <Link
                      href={speciesPath(s.id)}
                      onClick={closeSuggestions}
                      className="flex min-h-11 items-baseline justify-between gap-3 rounded-control px-3 py-2 text-ink no-underline hover:bg-sunken"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">
                          <SpeciesName display={displayOf(s)} />
                        </span>
                        {displayOf(s).isLatin ? null : (
                          <i lang="la" className="latin block truncate text-ui text-ink-2">
                            {s.latin}
                          </i>
                        )}
                      </span>
                      {s.group ? <span className="shrink-0 text-meta text-ink-2">{groupOf(s)}</span> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </form>
      <p role="status" className="sr-only">
        {status}
      </p>

      <fieldset className="m-0 grid gap-2 border-0 p-0">
        <legend className="mb-2 p-0 text-ui font-medium text-ink">{t('landing.search.browse')}</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {GROUPS.map((value) => {
            const selected = group === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={selected}
                onClick={() => onGroup(value)}
                className={cx(
                  'min-h-11 rounded-control border px-3 py-2 text-ui transition-colors',
                  selected ? 'border-accent bg-accent-soft text-accent-text' : 'border-line-field bg-surface text-ink hover:bg-sunken',
                )}
              >
                {groupLabel(value)}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="grid gap-4">
        {loading && results.length === 0 ? <p className="m-0 text-ui text-ink-2">{t('common.loading')}</p> : null}
        {noResults ? <p className="m-0 text-ui text-ink-2">{t('home.noResults')}</p> : null}
        {error && !loading ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-danger-soft px-4 py-3 text-ui text-ink shadow-[inset_3px_0_0_var(--danger)]">
            <p className="m-0">{error}</p>
            <Button variant="secondary" size="sm" className="min-h-11" onClick={() => runSearch(0, group, query)}>
              {t('common.retry')}
            </Button>
          </div>
        ) : null}
        {results.length > 0 ? (
          <section aria-labelledby={`${inputId}-results`} className="grid gap-3">
            <div className="flex items-baseline justify-between gap-4 border-b border-line pb-2">
              <h3 id={`${inputId}-results`} className="m-0 text-h4">
                {t('landing.search.resultsTitle')}
              </h3>
              <span className="font-mono text-meta text-ink-2">{t('landing.search.results', { count: total || results.length })}</span>
            </div>
            <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
              {results.map((s) => (
                <li key={s.id}>
                  <Link
                    href={speciesPath(s.id)}
                    data-testid="species-result"
                    className="grid h-full gap-1 rounded-card border border-line bg-surface p-4 text-ink no-underline transition-colors hover:border-line-field"
                  >
                    <span className="font-display text-h4 font-semibold">
                      <SpeciesName display={displayOf(s)} />
                    </span>
                    {displayOf(s).isLatin ? null : (
                      <span className="text-ui text-ink-2">
                        <i lang="la" className="latin">
                          {s.latin}
                        </i>
                      </span>
                    )}
                    {s.group ? <span className="text-meta text-ink-2">{groupOf(s)}</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
            {results.length < total ? (
              <div>
                <Button variant="secondary" loading={loading} onClick={() => runSearch(offset + PAGE_SIZE, group, searchedQuery)}>
                  {t('common.loadMore')}
                </Button>
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </div>
  );
}
