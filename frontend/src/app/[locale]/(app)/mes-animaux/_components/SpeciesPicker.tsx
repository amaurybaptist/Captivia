'use client';

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type Ref } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { speciesPath } from '@/lib/platform';
import { normalizeSpeciesResult, speciesDisplayName, type SpeciesPhoto, type SpeciesSummary } from '@/lib/species';
import { COMMON_SPECIES } from '@/content/common-species';
import { curatedSpeciesPhoto } from '@/content/species-photos';
import { placeOf } from '@/lib/place';
import { AnimalSilhouette, Button, Field, cx, silhouetteKindOf } from '@/components/ui';
import { LegalReminder } from '@/components/species/LegalReminder';
import { PhotoCredits } from '@/components/species/PhotoCredits';
import { SpeciesName } from '@/components/species/SpeciesName';
import { SpeciesPhotoFigure } from '@/components/species/SpeciesPhotoFigure';
import { useSpeciesPhoto } from '@/components/species/useSpeciesPhoto';

export interface PickedSpecies {
  id: number;
  /** Nom scientifique, rappelé après le choix. */
  name: string;
  /** Nom courant dans la langue de l'app, quand il existe et diffère du nom scientifique. */
  label?: string;
  /** Inscrite sur la liste des espèces exotiques envahissantes de l'Union. */
  euInvasive?: boolean;
}

/** Codes de l'API pour une espèce refusée ou introuvable, à passer à `errorKey`. */
export const SPECIES_ERROR_CODES: Record<string, string> = {
  SPECIES_NOT_FOUND: 'animals.speciesUnavailable',
  SPECIES_NOT_ANIMAL: 'animals.speciesUnavailable',
  SPECIES_UNSUPPORTED_GROUP: 'animals.speciesUnavailable',
  SPECIES_LOOKUP_UNAVAILABLE: 'animals.speciesLookupUnavailable',
};

const TYPING_DELAY_MS = 300;
const MIN_QUERY_LENGTH = 2;
/** Animaux proposés avant toute saisie : un appui suffit pour les plus courants. */
const QUICK_CHOICES = COMMON_SPECIES.slice(0, 8).map((species) => ({ ...species, photo: curatedSpeciesPhoto(species.latin, species.commonNameFr) }));

type Source = 'catalog' | 'gbif';
interface Search {
  status: 'idle' | 'searching' | 'done' | 'failed';
  source: Source;
  results: SpeciesSummary[];
  /** Les résultats sont des noms approchants : la recherche exacte n'a rien donné. */
  close: boolean;
}
const IDLE: Search = { status: 'idle', source: 'catalog', results: [], close: false };

const toSummaries = (values: unknown[] | undefined) => (values ?? []).map(normalizeSpeciesResult).filter((s): s is SpeciesSummary => s !== null);

async function searchSpecies(query: string, source: Source): Promise<Search> {
  const data = await api.searchSpecies(query, 10, 0, source === 'gbif' ? { source } : {});
  const found = toSummaries(data.results);
  if (found.length === 0 && data.degraded) return { status: 'failed', source, results: [], close: false };
  return { status: 'done', source, results: found.length > 0 ? found : toSummaries(data.suggestions), close: found.length === 0 };
}

function SpeciesOption({
  id,
  species,
  active,
  onSelect,
  onPhoto,
}: {
  id: string;
  species: SpeciesSummary;
  active: boolean;
  onSelect: () => void;
  onPhoto: (id: number, photo: SpeciesPhoto) => void;
}) {
  const locale = useLocale();
  const ref = useRef<HTMLLIElement>(null);
  const [near, setNear] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (near || !ref.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: '300px' },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [near]);
  useEffect(() => {
    if (active) ref.current?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);
  const display = speciesDisplayName(locale, species.commonNameFr, species.latin, species.names);
  const photo = useSpeciesPhoto(species.id, near, { latin: species.latin, commonNameFr: species.commonNameFr });
  const shown = photo.status === 'ready' ? photo.photo : null;
  useEffect(() => {
    if (shown) onPhoto(species.id, shown);
  }, [shown, species.id, onPhoto]);
  return (
    <li
      ref={ref}
      id={id}
      role="option"
      aria-selected={active}
      aria-label={display.isLatin ? display.name : `${display.name}, ${species.latin}`}
      onClick={onSelect}
      className={cx(
        'grid cursor-pointer grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-3 rounded-control px-2 py-2 hover:bg-sunken',
        active && 'bg-sunken outline-2 -outline-offset-2 outline-focus',
      )}
    >
      <SpeciesPhotoFigure state={photo} alt={display.name} fallbackKind={species.silhouette} ratio="1/1" className="size-14" creditPlacement="external" />
      <span className="grid min-w-0 gap-0.5">
        <span className="font-medium break-words text-ink">
          <SpeciesName display={display} />
        </span>
        {display.isLatin ? null : (
          <i lang="la" className="latin truncate text-ui text-ink-2">
            {species.latin}
          </i>
        )}
      </span>
    </li>
  );
}

/**
 * Choix d'une espèce ou d'une race par son nom, courant ou scientifique : à l'ajout d'un animal et
 * pour corriger une espèce choisie par erreur. Retaper dans le champ annule le choix (`null`).
 * Clavier : flèches pour parcourir, Entrée pour choisir, Échap pour fermer la liste.
 */
export default function SpeciesPicker({
  id,
  label,
  value,
  onChange,
  error,
  inputRef,
}: {
  id: string;
  label: string;
  value: PickedSpecies | null;
  onChange: (species: PickedSpecies | null) => void;
  error?: string;
  inputRef?: Ref<HTMLInputElement>;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const listId = `${useId()}-species-list`;
  const [query, setQuery] = useState(value ? (value.label ?? value.name) : '');
  const [search, setSearch] = useState<Search>(IDLE);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [photos, setPhotos] = useState<Record<number, SpeciesPhoto>>({});
  const addPhoto = useCallback((key: number, photo: SpeciesPhoto) => setPhotos((held) => ({ ...held, [key]: photo })), []);
  /** Dernière recherche lancée : une réponse en retard est ignorée. */
  const request = useRef(0);
  const chosen = value !== null;
  const typed = query.trim();
  const { results } = search;
  const listed = open && results.length > 0;

  const run = useCallback(async (text: string, source: Source) => {
    const current = ++request.current;
    setSearch({ ...IDLE, status: 'searching', source });
    const next = await searchSpecies(text, source).catch((err: unknown): Search => {
      console.error('Species search error:', err);
      return { ...IDLE, status: 'failed', source };
    });
    if (request.current !== current) return;
    setSearch(next);
    setActiveIndex(-1);
    setOpen(true);
  }, []);

  useEffect(() => {
    if (chosen || typed.length < MIN_QUERY_LENGTH) return;
    const timer = setTimeout(() => void run(typed, 'catalog'), TYPING_DELAY_MS);
    return () => clearTimeout(timer);
  }, [typed, chosen, run]);

  const reset = () => {
    request.current += 1;
    setSearch(IDLE);
    setActiveIndex(-1);
  };
  const type = (text: string) => {
    setQuery(text);
    reset();
    if (chosen) onChange(null);
  };
  const select = (species: Pick<SpeciesSummary, 'id' | 'commonNameFr' | 'latin' | 'names' | 'euInvasive'>) => {
    const display = speciesDisplayName(locale, species.commonNameFr, species.latin, species.names);
    setQuery(display.name);
    setOpen(false);
    reset();
    onChange({ id: species.id, name: species.latin, label: display.isLatin ? undefined : display.name, euInvasive: species.euInvasive });
  };

  // Échap ferme d'abord la liste. Écouté avant la fenêtre qui la contient, laquelle capte la touche au niveau du document.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!listed) return;
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || !root.current?.contains(document.activeElement)) return;
      event.preventDefault();
      event.stopPropagation();
      // Le champ d'abord : lui rendre le focus rouvre la liste.
      document.getElementById(id)?.focus();
      setOpen(false);
    };
    window.addEventListener('keydown', onEscape, true);
    return () => window.removeEventListener('keydown', onEscape, true);
  }, [listed, id]);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (results.length === 0) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((index) => (listed ? (index + step + results.length + (index < 0 && step < 0 ? 1 : 0)) % results.length : step > 0 ? 0 : results.length - 1));
    } else if (event.key === 'Enter' && listed) {
      // Entrée choisit, sans envoyer le formulaire ; sans choix en cours, elle prend le seul résultat.
      event.preventDefault();
      const picked = results[activeIndex] ?? (results.length === 1 ? results[0] : undefined);
      if (picked) select(picked);
    }
  };

  const noResult = search.status === 'done' && (results.length === 0 || search.close);
  let status = '';
  if (search.status === 'searching') status = t('onboarding.searching');
  else if (listed && !search.close) status = t('landing.search.results', { count: results.length });

  return (
    <div className="grid gap-3">
      <div ref={root} className="relative">
        <Field label={label} hint={chosen ? undefined : t('onboarding.speciesHint')} error={error} required id={id}>
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={listed}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={listed && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
            autoComplete="off"
            value={query}
            onChange={(e) => type(e.target.value)}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onKeyDown={onKeyDown}
            placeholder={t('animals.speciesPlaceholder')}
          />
        </Field>
        <span role="status" className={search.status === 'searching' ? 'absolute top-9 right-3 font-mono text-meta text-ink-2' : 'sr-only'}>
          {status}
        </span>
        {listed ? (
          <div
            // Dans le flux de la page : posée par-dessus, une fenêtre courte la coupait. Le champ garde le focus.
            onMouseDown={(event) => {
              if (!(event.target as HTMLElement).closest('a, summary')) event.preventDefault();
            }}
            className="mt-1 max-h-80 w-full overflow-y-auto rounded-control border border-line-strong bg-surface p-1"
          >
            {search.close ? <p className="m-0 px-2 py-2 text-ui text-ink-2">{t('animals.speciesClose', { query: typed })}</p> : null}
            <ul id={listId} role="listbox" aria-label={t('onboarding.resultsLabel')} className="m-0 list-none p-0">
              {results.map((species, index) => (
                <SpeciesOption
                  key={species.id}
                  id={`${listId}-${index}`}
                  species={species}
                  active={index === activeIndex}
                  onSelect={() => select(species)}
                  onPhoto={addPhoto}
                />
              ))}
            </ul>
            {search.source === 'catalog' ? (
              <p className="m-0 flex flex-wrap items-center gap-x-3 border-t border-line px-2 text-ui text-ink-2">
                {t('speciesSearch.gbif.title')}
                <button
                  type="button"
                  onClick={() => void run(typed, 'gbif')}
                  className="min-h-11 text-accent-text underline decoration-1 underline-offset-2"
                >
                  {t('speciesSearch.gbif.action')}
                </button>
              </p>
            ) : null}
            <PhotoCredits
              className="border-t border-line px-2"
              entries={results.flatMap((species) =>
                photos[species.id]
                  ? [{ id: species.id, name: speciesDisplayName(locale, species.commonNameFr, species.latin, species.names).name, photo: photos[species.id] }]
                  : [],
              )}
            />
          </div>
        ) : null}
      </div>

      {search.status === 'failed' ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p role="alert" className="m-0 min-w-0 flex-1 basis-60 text-ui text-ink">
            {t(search.source === 'gbif' ? 'speciesSearch.gbif.failed' : 'animals.speciesLookupUnavailable')}
          </p>
          <Button variant="secondary" size="sm" onClick={() => void run(typed, search.source)}>
            {t('common.retry')}
          </Button>
        </div>
      ) : null}
      {noResult ? (
        <div className="grid justify-items-start gap-2">
          <p role="status" className="m-0 text-ui text-ink-2">
            {search.source === 'gbif' ? t('speciesSearch.gbif.empty') : t('animals.speciesNoMatch', { query: typed })}
          </p>
          {search.source === 'catalog' ? (
            <Button variant="secondary" size="sm" wrap onClick={() => void run(typed, 'gbif')}>
              {t('speciesSearch.gbif.action')}
            </Button>
          ) : null}
        </div>
      ) : null}

      {!chosen && typed.length === 0 ? (
        <div role="group" aria-labelledby={`${listId}-quick`} className="grid gap-2">
          <p id={`${listId}-quick`} className="m-0 text-ui text-ink-2">
            {t('animals.speciesQuick')}
          </p>
          <div className="grid grid-cols-2 gap-2 min-[26rem]:grid-cols-3 lg:grid-cols-4">
            {QUICK_CHOICES.map((species) => (
              <button
                key={species.id}
                type="button"
                onClick={() => select({ id: species.id, commonNameFr: species.commonNameFr, latin: species.latin, names: species.names, euInvasive: species.euInvasive === true })}
                data-place={placeOf(silhouetteKindOf(species.group))}
                className="grid grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-control bg-tint text-left text-ui font-semibold text-ink hover:underline"
              >
                <span className="grid aspect-[4/3] place-items-center overflow-hidden text-ink-2">
                  {species.photo ? (
                    <picture className="block size-full">
                      {species.photo.sources?.map((source) => <source key={source.type} type={source.type} srcSet={source.srcSet} sizes="11rem" />)}
                      <img src={species.photo.src} srcSet={species.photo.srcSet} sizes="11rem" alt="" decoding="async" className="size-full object-cover" />
                    </picture>
                  ) : (
                    <AnimalSilhouette kind={silhouetteKindOf(species.group)} size={48} />
                  )}
                </span>
                <span className="min-w-0 px-2.5 py-2 leading-snug hyphens-auto break-words">
                  <SpeciesName display={speciesDisplayName(locale, species.commonNameFr, species.latin, species.names)} />
                </span>
              </button>
            ))}
          </div>
          <PhotoCredits
            entries={QUICK_CHOICES.flatMap(({ id, commonNameFr, latin, names, photo }) =>
              photo ? [{ id, name: <SpeciesName display={speciesDisplayName(locale, commonNameFr, latin, names)} />, photo }] : [],
            )}
          />
        </div>
      ) : null}

      {value ? (
        <p className="m-0 flex items-start gap-2 text-ui text-ok" role="status">
          <svg viewBox="0 0 16 16" className="mt-0.5 size-4 shrink-0" aria-hidden="true">
            <circle cx="8" cy="8" r="7" fill="currentColor" />
            <path d="M4.8 8.3 7 10.4l4.2-4.6" fill="none" stroke="var(--surface)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>
            {t('onboarding.speciesChosen')} {value.label && value.label !== value.name ? <span className="text-ink">{value.label} · </span> : null}
            <i lang="la" className="latin text-ink">
              {value.name}
            </i>
          </span>
        </p>
      ) : null}
      {value?.euInvasive ? (
        <p className="m-0 max-w-prose border-l-2 border-warn pl-3 text-ui text-ink">
          {t('animals.speciesInvasive')}{' '}
          <Link href={`${speciesPath(value.id)}#legislation`} className="text-accent-text underline decoration-1 underline-offset-2">
            {t('animals.speciesInvasiveLink')}
          </Link>
        </p>
      ) : value ? (
        <LegalReminder speciesId={value.id} />
      ) : null}
    </div>
  );
}
