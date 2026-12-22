'use client';

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type Ref } from 'react';
import { useTranslations } from 'next-intl';
import { api } from '@/lib/api';
import { ExternalLink, Field } from '@/components/ui';
import { useSpeciesPhoto } from '@/components/species/useSpeciesPhoto';
import { photoCredit, SpeciesPhotoFigure } from '@/components/species/SpeciesPhotoFigure';

interface SpeciesResult {
  key: number;
  scientificName: string;
  canonicalName?: string;
  vernacularName?: string;
}

export interface PickedSpecies {
  id: number;
  /** Nom affiché dans le champ et rappelé après le choix. */
  name: string;
  /** Nom courant, quand il existe et diffère du nom scientifique. */
  label?: string;
}

/** Codes de l'API pour une espèce refusée ou introuvable, à passer à `errorKey`. */
export const SPECIES_ERROR_CODES: Record<string, string> = {
  SPECIES_NOT_FOUND: 'animals.speciesUnavailable',
  SPECIES_NOT_ANIMAL: 'animals.speciesUnavailable',
  SPECIES_UNSUPPORTED_GROUP: 'animals.speciesUnavailable',
  SPECIES_LOOKUP_UNAVAILABLE: 'animals.speciesLookupUnavailable',
};

type Credit = NonNullable<ReturnType<typeof photoCredit>>;

const optionName = (species: SpeciesResult) => species.vernacularName || species.canonicalName || species.scientificName;

function SpeciesOption({ species, onSelect, onCredit }: { species: SpeciesResult; onSelect: () => void; onCredit: (key: number, credit: Credit) => void }) {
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
  const name = optionName(species);
  const photo = useSpeciesPhoto(species.key, near, { latin: species.scientificName, commonNameFr: name });
  const shown = photo.status === 'ready' ? photo.photo : null;
  useEffect(() => {
    const credit = shown ? photoCredit(shown) : null;
    if (credit) onCredit(species.key, credit);
  }, [shown, species.key, onCredit]);
  return (
    <li ref={ref}>
      <div className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-3 rounded-control px-2 py-2 hover:bg-sunken">
        <SpeciesPhotoFigure state={photo} alt={name} fallbackKind="other" ratio="1/1" className="size-14" creditPlacement="external" />
        <button type="button" onClick={onSelect} className="grid min-h-11 min-w-0 content-center gap-0.5 text-left">
          <span className="truncate font-medium text-ink">{name}</span>
          <i lang="la" className="latin truncate text-ui text-ink-2">
            {species.scientificName}
          </i>
        </button>
      </div>
    </li>
  );
}

/** Crédits des photos proposées, réunis sous la liste : un choix ne se fait pas au milieu de liens. */
function PhotoCredits({ entries }: { entries: { key: number; name: string; credit: Credit }[] }) {
  const t = useTranslations();
  if (entries.length === 0) return null;
  return (
    <details className="border-t border-line px-2 text-meta text-ink-2">
      <summary className="flex min-h-11 cursor-pointer items-center">{t('speciesSearch.photoCredits')}</summary>
      <ul className="m-0 grid list-none gap-2 p-0 pb-3">
        {entries.map(({ key, name, credit }) => (
          <li key={key} className="break-words">
            {name} :{' '}
            <ExternalLink href={credit.sourceUrl} className="text-ink-2 underline decoration-1 underline-offset-2">
              {credit.author}
            </ExternalLink>
            {' · '}
            <ExternalLink href={credit.licenseUrl} rel="license" className="text-ink-2 underline decoration-1 underline-offset-2">
              {credit.license}
            </ExternalLink>
          </li>
        ))}
      </ul>
    </details>
  );
}

/**
 * Choix d'une espèce ou d'une race par son nom, courant ou scientifique : à l'ajout d'un animal et
 * pour corriger une espèce choisie par erreur. Retaper dans le champ annule le choix (`null`).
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
  const listId = `${useId()}-species-list`;
  const [query, setQuery] = useState(value?.name ?? '');
  const [results, setResults] = useState<SpeciesResult[]>([]);
  const [status, setStatus] = useState<'idle' | 'searching' | 'done' | 'failed'>('idle');
  const [open, setOpen] = useState(false);
  const [credits, setCredits] = useState<Record<number, Credit>>({});
  const addCredit = useCallback((key: number, credit: Credit) => setCredits((held) => ({ ...held, [key]: credit })), []);
  const chosen = value !== null;
  const listed = open && results.length > 0;

  // Recherche 300 ms après la dernière frappe, deux caractères au moins ; une réponse dépassée est ignorée.
  useEffect(() => {
    if (chosen || query.trim().length < 2) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setStatus('searching');
      const found = await api.searchSpecies(query.trim(), 10).then(
        (data) => (data.results || []) as SpeciesResult[],
        (err: unknown) => {
          console.error('Species search error:', err);
          return null;
        },
      );
      if (cancelled) return;
      setResults(found ?? []);
      setStatus(found ? 'done' : 'failed');
      setOpen(true);
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, chosen]);

  /** Flèches : d'une espèce à l'autre, et retour au champ depuis la première. */
  const listRef = useRef<HTMLUListElement>(null);
  const moveInList = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const options = [...event.currentTarget.querySelectorAll('button')];
    const next = options.indexOf(document.activeElement as HTMLButtonElement) + (event.key === 'ArrowDown' ? 1 : -1);
    if (next < 0) document.getElementById(id)?.focus();
    else options[Math.min(next, options.length - 1)]?.focus();
  };

  // Échap ferme d'abord la liste. Écouté avant la fenêtre qui la contient, laquelle capte la touche au niveau du document.
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!listed) return;
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || !rootRef.current?.contains(document.activeElement)) return;
      event.preventDefault();
      event.stopPropagation();
      // Le champ d'abord : lui rendre le focus rouvre la liste.
      document.getElementById(id)?.focus();
      setOpen(false);
    };
    window.addEventListener('keydown', onEscape, true);
    return () => window.removeEventListener('keydown', onEscape, true);
  }, [listed, id]);

  const type = (text: string) => {
    setQuery(text);
    setResults([]);
    setStatus('idle');
    if (chosen) onChange(null);
  };
  const select = (species: SpeciesResult) => {
    setQuery(species.vernacularName ? `${species.vernacularName} (${species.scientificName})` : species.scientificName);
    setOpen(false);
    setResults([]);
    setStatus('idle');
    onChange({ id: species.key, name: species.scientificName, label: species.vernacularName });
  };

  return (
    <div className="grid gap-2">
      <div ref={rootRef} className="relative">
        <Field label={label} hint={chosen ? undefined : t('onboarding.speciesHint')} error={error} required id={id}>
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={listed}
            aria-controls={listId}
            autoComplete="off"
            value={query}
            onChange={(e) => type(e.target.value)}
            onFocus={() => setOpen(true)}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowDown' || !listed) return;
              event.preventDefault();
              listRef.current?.querySelector('button')?.focus();
            }}
            placeholder={t('animals.speciesPlaceholder')}
          />
        </Field>
        {status === 'searching' ? (
          <span role="status" className="absolute top-9 right-3 font-mono text-meta text-ink-2">
            {t('onboarding.searching')}
          </span>
        ) : null}
        {listed ? (
          <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-control border border-line-strong bg-surface p-1 shadow-overlay">
            <ul ref={listRef} id={listId} onKeyDown={moveInList} aria-label={t('onboarding.resultsLabel')} className="m-0 list-none p-0">
              {results.map((species) => (
                <SpeciesOption key={species.key} species={species} onSelect={() => select(species)} onCredit={addCredit} />
              ))}
            </ul>
            <PhotoCredits entries={results.flatMap((species) => (credits[species.key] ? [{ key: species.key, name: optionName(species), credit: credits[species.key] }] : []))} />
          </div>
        ) : null}
      </div>
      {status === 'failed' || (status === 'done' && results.length === 0) ? (
        <p role="status" className="m-0 text-ui text-ink-2">
          {status === 'failed' ? t('animals.speciesLookupUnavailable') : t('animals.speciesNoMatch', { query: query.trim() })}
        </p>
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
    </div>
  );
}
