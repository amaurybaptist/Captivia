'use client';

import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useLocale } from 'next-intl';
import { ChevronDown, Printer, Share2, X } from 'lucide-react';
import { Alert, Button, Field, SectionHeader, buttonClasses } from '@/components/ui';
import { buildCarnetHtml, isShareCancelled, shareCarnetFile } from '@/lib/carnet-share';
import { DANGER_ITEMS, DANGER_KINDS, SHOWN_LEVELS, breakdown, dangerLocale, worstLevel, type DangerItem, type DangerKind, type ShownLevel } from '@/lib/dangers/data';
import { DANGER_GROUPS, dangersPath, isDangerGroup, parseGroups, type DangerGroup } from '@/lib/dangers/groups';
import { buildIndex, searchDangers } from '@/lib/dangers/search';
import { useIsNative } from '@/lib/platform';
import { DangerAnswer, DangerRow } from './DangerEntry';
import { EmergencyCall } from './EmergencyCall';
import { FridgeList } from './FridgeList';
import { LevelMark } from './LevelMark';
import { FRIDGE_CSS, FRIDGE_PAGE_CSS } from './fridge-styles';
import type { DangerTexts } from './texts';
import { onScreen } from './early';
import { DangerWords, useDangerWords, useMakeDangerWords } from './useDangerWords';
import { useMyDangerAnimals } from './useMyDangerAnimals';
import './dangers.css';

const GROUP_KEY = 'captivia.dangers-group';
/** Rubriques qui ont au moins une fiche : un filtre vide ne se propose pas. */
const KINDS = DANGER_KINDS.filter((kind) => DANGER_ITEMS.some((item) => item.kinds.includes(kind)));
const CHIP = buttonClasses({ size: 'sm', variant: 'secondary', className: 'min-h-11 aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent-text' });

/** `null` : choix pas encore fait par la personne ; `[]` : elle veut voir tous les animaux. */
type Choice = { value: string; groups: DangerGroup[] } | null;

const storedGroup = (): DangerGroup | null => {
  try {
    const value = localStorage.getItem(GROUP_KEY);
    return isDangerGroup(value) ? value : null;
  } catch {
    return null;
  }
};

function storeGroup(group: DangerGroup | null) {
  try {
    if (group) localStorage.setItem(GROUP_KEY, group);
    else localStorage.removeItem(GROUP_KEY);
  } catch {
    // Sans stockage, le choix tient le temps de la visite.
  }
}

export default function DangersExplorer({ texts }: { texts: DangerTexts }) {
  return (
    <DangerWords value={useMakeDangerWords()}>
      <Explorer texts={texts} />
    </DangerWords>
  );
}

function Explorer({ texts }: { texts: DangerTexts }) {
  const locale = useLocale();
  const language = dangerLocale(locale);
  const { t, or, answer } = useDangerWords();
  const native = useIsNative();
  const { list: animals, complete } = useMyDangerAnimals();

  const [query, setQuery] = useState('');
  const [choice, setChoice] = useState<Choice>(null);
  /** Fiche ouverte par un lien : elle reste affichée tant que son nom n'est pas modifié. */
  const [linked, setLinked] = useState<DangerItem | null>(null);
  /** Dernier groupe choisi sur cet appareil : il ne sert que sans animaux connus, qui passent avant lui. */
  const [remembered, setRemembered] = useState<DangerGroup | null>(null);
  const [kind, setKind] = useState<DangerKind | null>(null);
  const [ready, setReady] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shareFailed, setShareFailed] = useState(false);
  const form = useRef<HTMLDivElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const fridge = useRef<HTMLDivElement>(null);
  const [early] = useState(() => ({ animal: onScreen('.danger-form__animal select'), query: onScreen('.danger-form__search input') }));

  // À l'ouverture : l'adresse partagée d'abord, puis le dernier animal choisi sur cet appareil.
  // `window.location` plutôt que `useSearchParams`, qui viderait la page rendue pour les moteurs.
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const params = new URLSearchParams(window.location.search);
      const wanted = params.get('fiche') ?? window.location.hash.slice(1);
      const item = DANGER_ITEMS.find((entry) => entry.id === wanted);
      const asked = item?.names[language] ?? params.get('q')?.slice(0, 80);
      const typed = form.current?.querySelector('input')?.value || early.query;
      if (typed) setQuery(typed);
      else if (asked) {
        setQuery(asked);
        setLinked(item ?? null);
      }
      const groups = parseGroups(params.get('groupe'));
      if (isDangerGroup(early.animal)) {
        setChoice({ value: early.animal, groups: [early.animal] });
        storeGroup(early.animal);
      } else if (groups.length > 0) setChoice({ value: groups.length === 1 ? groups[0] : 'shared', groups });
      setRemembered(storedGroup());
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
    // Lue une seule fois : la suite appartient à la personne, pas à l'adresse.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mine = useMemo(() => [...new Set(animals.map((animal) => animal.group))], [animals]);
  // Sans choix explicite, les animaux du compte décident : un seul est présélectionné, plusieurs sont réunis.
  const selected = ((): { value: string; groups: DangerGroup[] } => {
    if (choice) {
      // Après une déconnexion, l'animal choisi n'est plus dans le menu : son groupe y reste, comme dans la réponse.
      const gone = choice.value === 'mine' ? animals.length < 2 : choice.value.startsWith('a:') && !animals.some(({ id }) => `a:${id}` === choice.value);
      return gone ? { value: choice.groups.length === 1 ? choice.groups[0] : 'shared', groups: choice.groups } : choice;
    }
    if (!complete) return { value: '', groups: [] };
    if (animals.length === 0) return remembered ? { value: remembered, groups: [remembered] } : { value: '', groups: [] };
    return animals.length === 1 ? { value: `a:${animals[0].id}`, groups: mine } : { value: 'mine', groups: mine };
  })();
  const key = selected.groups.join(',');
  const selection = useMemo(() => parseGroups(key), [key]);

  const choose = (value: string) => {
    if (value === 'mine') {
      setChoice({ value, groups: mine });
      storeGroup(null);
      return;
    }
    const animal = value.startsWith('a:') ? animals.find((entry) => `a:${entry.id}` === value) : undefined;
    const group = animal?.group ?? (isDangerGroup(value) ? value : null);
    setChoice({ value, groups: group ? [group] : [] });
    storeGroup(group);
  };

  const opened = linked && query === linked.names[language] ? linked : null;

  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      const path = opened ? dangersPath(selection, undefined, opened.id) : dangersPath(selection, query.trim());
      window.history.replaceState(window.history.state, '', window.location.pathname + (path.includes('?') ? path.slice(path.indexOf('?')) : ''));
    }, 400);
    return () => clearTimeout(timer);
  }, [ready, query, selection, opened]);

  const index = useMemo(() => buildIndex(DANGER_ITEMS, language), [language]);
  // Sans attente : la réponse passe avant la liste, qui peut encore s'installer.
  const searched = query.trim();
  const found = useMemo(() => searchDangers(index, searched, selection), [index, searched, selection]);
  const searching = searched.length >= 2;
  const best = !searching ? null : opened ? { item: opened, via: undefined } : found.answer;
  // La rubrique trie les listes ; elle ne cache jamais la réponse à ce qui a été cherché.
  const others = best ? found.matches.filter(({ item }) => item !== best.item) : found.matches;
  const rest = kind ? others.filter((match) => match.item.kinds.includes(kind)) : others;

  // La liste cachée par une recherche n'est pas refaite pour un nouvel animal : la réponse passe avant elle.
  const [listed, setListed] = useState(selection);
  if (!searching && listed !== selection) setListed(selection);
  const listSelection = useDeferredValue(listed);
  const listKind = useDeferredValue(kind);
  // Une liste déjà rangée pour un autre animal ne reste pas sous les yeux.
  const stale = listSelection.length > 0 && listSelection !== selection;
  const fridgeSelection = useDeferredValue(selection);
  const printed = useMemo(() => fridgeSelection.length > 0 && DANGER_ITEMS.some((item) => worstLevel(item, fridgeSelection) === 'dangerous'), [fridgeSelection]);
  const printable = useMemo(() => selection.length > 0 && DANGER_ITEMS.some((item) => worstLevel(item, selection) === 'dangerous'), [selection]);

  // Lu à voix haute dès la réponse : le verdict d'abord, ou ce qu'il faut faire quand il n'y en a pas.
  const announced = !searching
    ? ''
    : best
      ? `${best.item.names[language]}. ${breakdown(best.item, selection).map(({ level, groups }) => answer(level, groups, best.item)).join('. ')}`
      : found.matches.length === 0
        ? `${t('results.none', { query: searched })}. ${t('results.noneAdvice')}`
        : [
            `${t(found.approximate ? 'results.close' : 'results.title', { query: searched })} ${t('results.count', { count: found.matches.length })}`,
            found.approximate ? t('results.closeAdvice') : found.ambiguous ? t('results.ambiguous') : '',
          ]
            .filter(Boolean)
            .join('. ');

  const filters = (
    <div role="group" aria-label={t('filter')} className="danger-kinds">
      <button type="button" className={CHIP} aria-pressed={kind === null} onClick={() => setKind(null)}>
        {t('kinds.all')}
      </button>
      {KINDS.map((value) => (
        <button key={value} type="button" className={CHIP} aria-pressed={kind === value} onClick={() => setKind(value)}>
          {t(`kinds.${value}`)}
        </button>
      ))}
    </div>
  );

  const shareFridge = async () => {
    if (!fridge.current) return;
    const title = t('print.title', { animal: or(selection) });
    setSharing(true);
    setShareFailed(false);
    try {
      await shareCarnetFile({ fileName: `captivia-${selection.join('-')}.html`, html: buildCarnetHtml({ lang: locale, title, css: FRIDGE_CSS + FRIDGE_PAGE_CSS, bodyHtml: fridge.current.outerHTML }), title });
    } catch (error) {
      if (!isShareCancelled(error)) setShareFailed(true);
    } finally {
      setSharing(false);
    }
  };

  return (
    <>
      {/* Sans liste à imprimer, l'impression garde la page : ni feuille vide, ni liste vide qui rassurerait. */}
      <div className={`cv-container dangers-page${printed ? ' noprint' : ''}`}>
        <SectionHeader title={t('title')} />
        <EmergencyCall texts={texts} />

        <div ref={form} role="search" className="danger-form">
          <Field label={t('search')} hint={t('searchHint')} className="danger-form__search">
            {(control) => (
              <span className="danger-form__box">
                <input
                  {...control}
                  type="search"
                  enterKeyHint="search"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={80}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  // Petit écran : la recherche monte en haut, la réponse tient au-dessus du clavier.
                  onFocus={() => {
                    if (window.matchMedia('(max-width: 767px)').matches) form.current?.scrollIntoView({ block: 'start' });
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter') return;
                    event.currentTarget.blur();
                    results.current?.scrollIntoView({ block: 'start' });
                  }}
                />
                {query ? (
                  <button type="button" aria-label={t('clear')} onClick={() => setQuery('')}>
                    <X size={18} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                ) : null}
              </span>
            )}
          </Field>
          <Field label={t('animal')} className="danger-form__animal">
            <select value={selected.value} onChange={(event) => choose(event.target.value)}>
              <option value="">{t('anyAnimal')}</option>
              {selected.value === 'shared' ? <option value="shared">{selection.map((group) => t(`groups.${group}`)).join(', ')}</option> : null}
              {animals.length > 0 ? (
                <optgroup label={t('myAnimals')}>
                  {animals.length > 1 && complete ? <option value="mine">{t('myAnimalsAll', { names: namesOf(animals, locale) })}</option> : null}
                  {animals.map((animal) => (
                    <option key={animal.id} value={`a:${animal.id}`}>
                      {animal.name}
                    </option>
                  ))}
                </optgroup>
              ) : null}
              <optgroup label={t('byGroup')}>
                {[...DANGER_GROUPS, 'other' as const].map((group) => (
                  <option key={group} value={group}>
                    {t(`groups.${group}`)}
                  </option>
                ))}
              </optgroup>
            </select>
          </Field>
          {selection.length === 0 ? <p className="danger-form__hint">{t('chooseAnimal')}</p> : null}
        </div>

        <div ref={results} className="danger-results">
          <p role="status" className="sr-only">
            {announced}
          </p>
          {searching ? (
            <>
              {best ? <DangerAnswer key={best.item.id} item={best.item} via={best.via} selection={selection} texts={texts} /> : null}
              {others.length > 0 ? (
                <section aria-labelledby="danger-rest" className="grid gap-3">
                  <h2 id="danger-rest" className="m-0 text-h4">
                    {best ? t('results.others') : t(found.approximate ? 'results.close' : 'results.title', { query: searched })}
                  </h2>
                  {found.ambiguous && !best ? <p className="m-0 text-ink-2">{t('results.ambiguous')}</p> : null}
                  {found.approximate && !best ? <p className="m-0 text-ink-2">{t('results.closeAdvice')}</p> : null}
                  {others.length > 5 || kind ? filters : null}
                  {rest.length > 0 ? <DangerRows items={rest} selection={selection} texts={texts} /> : <p className="m-0 text-ink-2">{t('results.noneInKind')}</p>}
                </section>
              ) : null}
              {found.matches.length === 0 && !best ? (
                <Alert severity="warning" title={t('results.none', { query: searched })}>
                  {t('results.noneAdvice')}
                </Alert>
              ) : null}
            </>
          ) : null}
          {/* Cachée plutôt que retirée : effacer la recherche rend la liste aussitôt, dans l'état où elle était. */}
          <section aria-labelledby="danger-browse" className="danger-browse" hidden={searching}>
            <SectionHeader
              level={2}
              id="danger-browse"
              title={t('results.browse')}
              actions={
                printable && fridgeSelection === selection ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={sharing}
                    iconStart={native ? <Share2 size={16} strokeWidth={1.75} /> : <Printer size={16} strokeWidth={1.75} />}
                    onClick={() => (native ? void shareFridge() : window.print())}
                  >
                    {t(native ? 'print.share' : 'print.button')}
                  </Button>
                ) : null
              }
            />
            {filters}
            {shareFailed ? <Alert severity="warning" title={t('print.shareFailed')} /> : null}
            <div hidden={stale}>
              <DangerBrowse selection={listSelection} kind={listKind} texts={texts} />
            </div>
          </section>
        </div>

        <section aria-labelledby="danger-about" className="danger-about">
          <h2 id="danger-about">{t('about.title')}</h2>
          <p>{t('about.levels')}</p>
          <p>{t('about.signs')}</p>
          <p>{t('about.plants')}</p>
        </section>
      </div>
      {printed ? (
        <div className="fridge-print">
          <style>{`${FRIDGE_CSS}@media print{${FRIDGE_PAGE_CSS}}`}</style>
          <FridgeList ref={fridge} selection={fridgeSelection} texts={texts} />
        </div>
      ) : null}
    </>
  );
}

/** Quatre noms au plus ; au-delà, le nombre des autres : la liste ne laisse pas croire qu'elle est entière. */
const namesOf = (animals: { name: string }[], locale: string) => {
  const names = animals.map((animal) => animal.name);
  return new Intl.ListFormat(locale).format(names.length > 4 ? [...names.slice(0, 3), `+${names.length - 3}`] : names);
};

function DangerRows({ items, selection, texts, anchored = false }: { items: { item: DangerItem; via?: string }[]; selection: readonly DangerGroup[]; texts: DangerTexts; anchored?: boolean }) {
  return (
    <ul className="danger-list">
      {items.map(({ item, via }) => (
        <DangerRow key={item.id} item={item} via={via} selection={selection} texts={texts} anchored={anchored} />
      ))}
    </ul>
  );
}

type BrowseProps = { selection: DangerGroup[]; kind: DangerKind | null; texts: DangerTexts };

/** Toutes les fiches, de la plus grave à celle dont on ne sait rien. */
const DangerBrowse = memo(function DangerBrowse({ selection, kind, texts }: BrowseProps) {
  const locale = useLocale();
  const language = dangerLocale(locale);
  const { t, answer } = useDangerWords();
  const sections = useMemo(() => {
    const collator = new Intl.Collator(locale);
    const items = DANGER_ITEMS.filter((item) => !kind || item.kinds.includes(kind)).sort((a, b) => collator.compare(a.names[language], b.names[language]));
    return SHOWN_LEVELS.map((level) => ({ level, items: items.filter((item) => worstLevel(item, selection) === level) })).filter((section) => section.items.length > 0);
  }, [kind, language, locale, selection]);
  const sectionTitle = (level: ShownLevel) => (selection.length === 1 ? answer(level, selection) : t(`anyLevel.${level}`));
  const key = selection.join(',');
  return (
    <>
      {sections.map(({ level, items }, at) => (
        <details key={`${key}-${level}`} className="danger-section" open={at === 0}>
          <summary>
            <LevelMark level={level} />
            <h3>{sectionTitle(level)}</h3>
            <span className="font-mono text-ui text-ink-2">{items.length}</span>
            <ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" className="danger-row__chevron" />
          </summary>
          {level === 'unknown' ? <p className="danger-section__note">{t('unknownAdvice')}</p> : null}
          <DangerRows items={items.map((item) => ({ item }))} selection={selection} texts={texts} anchored />
        </details>
      ))}
    </>
  );
});
