'use client';

import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { cx } from '@/components/ui/cx';
import { STUDIO_SPECIES } from '@/lib/habitat/studio/catalog';
import { habitatSpeciesName } from '@/lib/habitat/studio/species';
import { sectionLabelKey, speciesSection } from '@/lib/habitat/studio/species-categories';

const SHOWN = 8;
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Trouver une espèce par son nom courant ou latin ; la liste rangée par habitat reste juste dessous. */
export function SpeciesSearch({ onPick }: { onPick: (id: string) => void }) {
  const t = useTranslations('habitatStudio');
  const locale = useLocale();
  const id = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const index = useMemo(
    () => STUDIO_SPECIES.map((s) => ({ id: s.id, name: habitatSpeciesName(s, locale), latin: s.scientificName, section: speciesSection(s), words: plain(`${habitatSpeciesName(s, locale)} ${s.scientificName} ${s.synonyms.join(' ')}`) })),
    [locale],
  );
  const wanted = plain(query.trim()).split(/\s+/).filter(Boolean);
  const found = wanted.length > 0 ? index.filter(({ words }) => wanted.every((word) => words.includes(word))) : [];
  // Ce qui commence par la recherche passe avant ce qui la contient.
  const list = found.sort((a, b) => Number(!plain(a.name).startsWith(wanted[0])) - Number(!plain(b.name).startsWith(wanted[0]))).slice(0, SHOWN);
  const shown = open && list.length > 0;

  const pick = (species: string) => {
    onPick(species);
    setQuery('');
    setOpen(false);
    setActive(-1);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((current) => (list.length ? (current < 0 && step < 0 ? list.length - 1 : (current + step + list.length) % list.length) : -1));
    } else if (event.key === 'Enter' && list.length > 0) {
      event.preventDefault();
      pick(list[Math.max(0, active)].id);
    } else if (event.key === 'Escape') {
      setOpen(false);
      setQuery('');
    }
  };

  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-ui font-medium text-ink">
        {t('species.search')}
      </label>
      <input
        id={id}
        role="combobox"
        type="text"
        aria-expanded={shown}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={shown && active >= 0 ? `${id}-${active}` : undefined}
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="search"
        maxLength={60}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      <ul id={`${id}-list`} role="listbox" aria-label={t('species.suggestions')} hidden={!shown} className="m-0 list-none divide-y divide-line rounded-control border border-line-strong bg-surface p-0">
        {list.map((species, position) => (
          <li
            key={species.id}
            id={`${id}-${position}`}
            role="option"
            aria-selected={position === active}
            // Le champ garde le focus : la liste ne se referme pas avant le choix.
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => pick(species.id)}
            className={cx('grid min-h-11 cursor-pointer content-center px-3 py-1.5 hover:bg-sunken', position === active && 'bg-accent-soft')}
          >
            <span className="text-body text-ink">{species.name}</span>
            <span className="text-meta text-ink-2">
              <i>{species.latin}</i> · {t(sectionLabelKey(species.section))}
            </span>
          </li>
        ))}
      </ul>
      <p role="status" className={open && wanted.length > 0 && list.length === 0 ? 'm-0 text-ui text-ink-2' : 'sr-only'}>
        {open && wanted.length > 0 ? t('species.count', { count: list.length }) : ''}
      </p>
    </div>
  );
}
