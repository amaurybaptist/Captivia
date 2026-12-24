'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Menu, Search } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import Modal from '@/components/ui/Modal';
import { api } from '@/lib/api';
import { speciesPath } from '@/lib/platform';
import { normalizeSpeciesResult, speciesDisplayName, type SpeciesSummary } from '@/lib/species';

type Destination = { href: string; labelKey: string; keywordsKey?: string };
const DESTINATIONS: Destination[] = [
  { href: '/mes-animaux', labelKey: 'nav.today', keywordsKey: 'today' },
  { href: '/mes-animaux/liste', labelKey: 'nav.quick.animals', keywordsKey: 'animals' },
  { href: '/agenda', labelKey: 'nav.agenda', keywordsKey: 'agenda' },
  { href: '/especes', labelKey: 'learnNav.sheets', keywordsKey: 'species' },
  { href: '/habitat', labelKey: 'learnNav.habitat', keywordsKey: 'habitat' },
  { href: '/guides', labelKey: 'learnNav.guides', keywordsKey: 'guides' },
  { href: '/dangers', labelKey: 'learnNav.dangers', keywordsKey: 'dangers' },
  { href: '/jeu', labelKey: 'learnNav.quiz', keywordsKey: 'games' },
  { href: '/magasin', labelKey: 'common.shop', keywordsKey: 'shop' },
  { href: '/communaute', labelKey: 'nav.community', keywordsKey: 'community' },
  { href: '/depenses', labelKey: 'nav.quick.expenses', keywordsKey: 'expenses' },
  { href: '/parametres', labelKey: 'nav.account', keywordsKey: 'account' },
  { href: '/parametres/notifications', labelKey: 'nav.quick.notifications', keywordsKey: 'notifications' },
  { href: '/parametres/abonnement', labelKey: 'nav.quick.subscription', keywordsKey: 'subscription' },
];

export const normalizeSearchText = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase().trim();
const summaries = (values: unknown[] | undefined) => (values ?? []).map(normalizeSpeciesResult).filter((value): value is SpeciesSummary => value !== null);

type SearchResponse = { query: string; items: SpeciesSummary[]; unavailable: boolean };

interface QuickNavigationProps {
  communityOpen: boolean;
  showMenu?: boolean;
  createAccountHref?: string;
  onLogout?: () => void;
  onOpen?: () => void;
}

/** Menu et recherche communs au mobile et au bureau. La recherche ne lit pas les données privées. */
export function QuickNavigation({ communityOpen, showMenu = true, createAccountHref, onLogout, onOpen }: QuickNavigationProps) {
  const t = useTranslations();
  const locale = useLocale();
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<'menu' | 'search' | null>(null);
  const [text, setText] = useState('');
  const [response, setResponse] = useState<SearchResponse | null>(null);
  const query = text.trim();
  const searchable = query.length >= 2;
  const entries = DESTINATIONS.filter((entry) => entry.href !== '/communaute' || communityOpen);
  const normalized = normalizeSearchText(query);
  const features = entries.filter((entry) => {
    if (!normalized) return true;
    const haystack = normalizeSearchText(`${t(entry.labelKey)} ${entry.keywordsKey ? t(`nav.quick.keywords.${entry.keywordsKey}`) : ''}`);
    return normalized.split(/\s+/).every((word) => haystack.includes(word));
  });
  const close = () => setMode(null);
  const open = (next: 'menu' | 'search') => {
    onOpen?.();
    setText('');
    setResponse(null);
    setMode(next);
  };

  // Délai de frappe et annulation logique : une réponse ancienne ne remplace jamais la recherche courante.
  useEffect(() => {
    if (mode !== 'search' || !searchable) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void api.searchSpecies(query, 8, 0).then((data) => {
        if (!cancelled) setResponse({ query, items: summaries(data.results), unavailable: data.degraded === true });
      }, () => {
        if (!cancelled) setResponse({ query, items: [], unavailable: true });
      });
    }, 350);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [mode, query, searchable]);

  const results = response?.query === query ? response : null;
  const listClass = 'm-0 list-none p-0 divide-y divide-line';
  const linkClass = 'flex min-h-11 flex-col justify-center gap-1 py-2 text-ink hover:text-accent-text focus-visible:outline-2';

  return (
    <div className="quick-navigation">
      {showMenu && (
        <button type="button" className="theme-toggle" aria-label={t('home.openMenu')} title={t('home.openMenu')}
          aria-haspopup="dialog" aria-expanded={mode === 'menu'} onClick={() => open('menu')}>
          <Menu size={20} aria-hidden="true" />
        </button>
      )}
      <button type="button" className="theme-toggle" aria-label={t('nav.quick.search')} title={t('nav.quick.search')}
        aria-haspopup="dialog" aria-expanded={mode === 'search'} onClick={() => open('search')}>
        <Search size={20} aria-hidden="true" />
      </button>
      <Modal open={mode === 'menu'} onClose={close} title={t('home.mainNavigation')}>
        <ul className={listClass}>
          {entries.map((entry) => <li key={entry.href}><Link className={linkClass} href={entry.href} onClick={close}>{t(entry.labelKey)}</Link></li>)}
          {createAccountHref && <li><Link className={linkClass} href={createAccountHref} onClick={close}>{t('nav.createAccount')}</Link></li>}
          {onLogout && <li><button type="button" className={`${linkClass} w-full text-left`} onClick={() => { close(); onLogout(); }}>{t('common.logout')}</button></li>}
        </ul>
      </Modal>
      <Modal open={mode === 'search'} onClose={close} title={t('nav.quick.search')} description={t('nav.quick.hint')} initialFocusRef={inputRef}>
        <label htmlFor={id} className="sr-only">{t('nav.quick.hint')}</label>
        <input ref={inputRef} id={id} type="search" value={text} onChange={(event) => { setText(event.target.value); setResponse(null); }}
          maxLength={100} placeholder={t('nav.quick.placeholder')} className="w-full min-h-11 mb-4" />
        {features.length > 0 && <section>
          <h3 className="m-0 text-meta text-ink-2">{t('nav.quick.features')}</h3>
          <ul className={listClass}>
            {features.map((entry) => <li key={entry.href}><Link className={linkClass} href={entry.href} onClick={close}>{t(entry.labelKey)}</Link></li>)}
          </ul>
        </section>}
        {searchable && <section className="mt-4">
          <h3 className="m-0 text-meta text-ink-2">{t('nav.species')}</h3>
          <div role="status" aria-live="polite" className="text-meta text-ink-2">
            {!results ? t('common.loading') : results.unavailable ? t('nav.quick.unavailable') : results.items.length === 0 ? t('nav.quick.noSpecies') : null}
          </div>
          {results && results.items.length > 0 && <ul className={listClass}>
            {results.items.map((species) => {
              const display = speciesDisplayName(locale, species.commonNameFr, species.latin, species.names);
              return <li key={species.id}><Link className={linkClass} href={speciesPath(species.id)} onClick={close}>
                <span lang={display.lang}>{display.name}</span>
                {!display.isLatin && <span lang="la" className="text-meta italic text-ink-2">{display.latin}</span>}
              </Link></li>;
            })}
          </ul>}
          <Link className={linkClass} href={`/especes?q=${encodeURIComponent(query)}`} onClick={close}>{t('nav.quick.allSpecies')}</Link>
        </section>}
      </Modal>
    </div>
  );
}
