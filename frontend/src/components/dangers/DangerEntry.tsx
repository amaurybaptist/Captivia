'use client';

import { memo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ChevronDown, Link2 } from 'lucide-react';
import { Button, ExternalLink } from '@/components/ui';
import { copyText } from '@/lib/clipboard';
import { DANGER_SOURCES, aboutWhom, breakdown, dangerLocale, isDisputed, levelFor, signsFor, sourceName, type DangerItem, type LevelGroups, type SignsFor } from '@/lib/dangers/data';
import { dangersPath, type DangerGroup } from '@/lib/dangers/groups';
import { webPageUrl } from '@/lib/site-url';
import { LevelMark } from './LevelMark';
import type { DangerTexts } from './texts';
import { useDangerWords } from './useDangerWords';

/** Règle générale pour le lapin, quand la plante n'a pas de source propre à lui. */
const RABBIT_RULE = 'https://rabbitwelfare.co.uk/poisonous-plants';

export interface DangerEntryProps {
  item: DangerItem;
  selection: readonly DangerGroup[];
  texts: DangerTexts;
  /** Synonyme par lequel la fiche a été trouvée. */
  via?: string;
}

function ItemName({ item }: { item: DangerItem }) {
  const locale = dangerLocale(useLocale());
  return (
    <>
      <span className="danger-name">{item.names[locale]}</span>
      {item.latin ? ' ' : null}
      {item.latin ? (
        <i lang="la" className="latin danger-latin">
          {item.latin}
        </i>
      ) : null}
    </>
  );
}

/** Adresse stable d'une fiche, la même dans les six langues ; partage du système, sinon copie. */
function ShareEntry({ item, selection }: { item: DangerItem; selection: readonly DangerGroup[] }) {
  const t = useTranslations('dangers.details');
  const locale = useLocale();
  const [notice, setNotice] = useState('');
  const url = webPageUrl(locale, dangersPath(selection, undefined, item.id));
  const share = async () => {
    const title = item.names[dangerLocale(locale)];
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return;
      }
    }
    try {
      await copyText(url);
      setNotice(t('copied'));
    } catch {
      setNotice(t('copyFailed', { url }));
    }
  };
  return (
    <div className="danger-share">
      <Button size="sm" variant="quiet" iconStart={<Link2 size={16} strokeWidth={1.75} />} onClick={() => void share()}>
        {t('share')}
      </Button>
      <span role="status" className="text-meta text-ink-2">
        {notice}
      </span>
    </div>
  );
}

/** Un niveau en toutes lettres, avec le désaccord des sources quand il y en a un. */
function LevelLine({ item, level, groups, size }: LevelGroups & { item: DangerItem; size: number }) {
  const { answer, dispute } = useDangerWords();
  const disputed = dispute(item, groups);
  return (
    <li>
      <LevelMark level={level} size={size} />
      <span>
        {answer(level, groups, item)}
        {disputed ? <span className="danger-disputed">{disputed}</span> : null}
      </span>
    </li>
  );
}

/** Signes, délai, autres animaux et sources : le même contenu dans la réponse et dans la liste. */
function EntryBody({ item, selection, texts, via, answered = false, share = true }: DangerEntryProps & { answered?: boolean; share?: boolean }) {
  const { t, and, among } = useDangerWords();
  const shown = breakdown(item, selection);
  const risky = shown.some(({ level }) => level === 'dangerous' || level === 'caution');
  const others = selection.length > 0 ? breakdown(item, []).map(({ level, groups }) => ({ level, groups: groups.filter((g) => !selection.includes(g)) })).filter(({ groups }) => groups.length > 0) : [];
  const elsewhere = others.some(({ level }) => level === 'dangerous' || level === 'caution');
  const groups = selection.length > 0 ? selection.filter((g) => item.levels[g]) : (Object.keys(item.levels) as DangerGroup[]);
  const cited = [
    ...groups.map((g) => item.levels[g]![1]),
    ...groups.flatMap((g) => item.disputed?.[g] ?? []),
    ...(risky || elsewhere ? item.signs.map(({ source }) => source) : []),
    ...(risky && item.delay ? [item.delay.source, ...(item.delay.later === undefined ? [] : [item.delay.later])] : []),
    ...others.flatMap(({ groups: list }) => list.map((g) => item.levels[g]![1])),
  ];
  const sources = [...new Set(cited)].map((at) => DANGER_SOURCES[at]);
  const plant = item.kinds.includes('plant');
  const rabbitRule = plant && selection.includes('rabbit') && ['unknown', 'caution'].includes(levelFor(item, 'rabbit'));
  // La règle générale ne dit rien de cette plante ; un danger connu ailleurs fait de « prudence » un plancher.
  const rabbitFloor = item.rabbitRule && Object.values(item.levels).some(([level]) => level === 'dangerous');
  const disputed = groups.filter((g) => isDisputed(item, g));
  const contradicted = disputed.filter((g) => item.disputed?.[g] !== null);
  const doubted = disputed.filter((g) => item.disputed?.[g] === null);
  const signs = signsFor(item, selection);
  const delay = item.delay ? texts.delays[item.id] : undefined;
  const heading = (what: 'signs' | 'delay', { about, groups: list }: Omit<SignsFor, 'signs'>) => t(`details.${what}.${about}`, { among: among(list), mine: among(selection) });

  return (
    <div className="danger-body">
      {via ? <p className="text-ink-2">{t('details.via', { name: via })}</p> : null}
      {answered || selection.length > 0 ? null : (
        <ul className="danger-levels">
          {shown.map(({ level, groups: list }) => (
            <LevelLine key={level} item={item} level={level} groups={list} size={18} />
          ))}
        </ul>
      )}
      {contradicted.length > 0 ? <p className="danger-doubt">{t('notes.disputed', { animal: and(contradicted) })}</p> : null}
      {doubted.length > 0 ? <p className="danger-doubt">{t('notes.doubted', { animal: and(doubted) })}</p> : null}
      {shown.some(({ level }) => level === 'unknown') ? <p>{t('unknownAdvice')}</p> : null}
      {rabbitRule ? (
        <p>
          {item.rabbitRule ? `${t('notes.rabbitRule')} ` : null}
          {t('notes.rabbitPlants')}
          {rabbitFloor ? ` ${t('notes.rabbitFloor')}` : null} <ExternalLink href={RABBIT_RULE}>{sourceName(RABBIT_RULE)}</ExternalLink>
        </p>
      ) : null}
      {plant && shown.some(({ level }) => level === 'safe') ? <p>{t('notes.safePlants')}</p> : null}
      {shown.some(({ level }) => level === 'safe_small') ? <p>{t('notes.small')}</p> : null}
      {selection.includes('rodent') && item.levels.rodent ? (
        <p>{item.subjects ? t('notes.rodentSpecies', { species: item.subjects.map((name) => t(`rodents.${name}`)).join(', ') }) : t('notes.rodents')}</p>
      ) : null}
      {risky || elsewhere ? (
        <dl>
          {signs.map((entry) => (
            <div key={`${entry.about}-${entry.groups.join('-')}`}>
              <dt>{heading('signs', entry)}</dt>
              <dd>{entry.signs.map((sign) => texts.signs[sign]).join(', ')}.</dd>
            </div>
          ))}
          {signs.length === 0 ? (
            <div>
              <dt>{t('details.signsTitle')}</dt>
              <dd>{t('details.noSigns')}</dd>
            </div>
          ) : null}
          {delay ? (
            <div>
              <dt>{heading('delay', aboutWhom(item.delay!.groups, selection))}</dt>
              <dd>{delay}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      {others.length > 0 ? (
        <dl>
          <div>
            <dt>{t('details.others')}</dt>
            <dd>
              <ul className="danger-levels">
                {others.map(({ level, groups: list }) => (
                  <LevelLine key={level} item={item} level={level} groups={list} size={16} />
                ))}
              </ul>
            </dd>
          </div>
        </dl>
      ) : null}
      <p className="danger-sources">
        <span>{t('details.sources', { count: sources.length })}</span>
        {sources.map((url) => (
          <ExternalLink key={url} href={url}>
            {sourceName(url)}
          </ExternalLink>
        ))}
      </p>
      {share ? <ShareEntry item={item} selection={selection} /> : null}
    </div>
  );
}

/**
 * Le détail d'une ligne. Le serveur l'écrit en entier, pour les moteurs et la lecture sans script. Dans le
 * navigateur, une ligne fermée garde ce texte tel quel : reprendre d'un coup le détail des 252 fiches
 * retardait la réponse de plusieurs secondes sur un téléphone lent. Il est repris à l'ouverture.
 */
function RowBody({ open, ...props }: DangerEntryProps & { open: boolean }) {
  if (open || typeof window === 'undefined') return <div><EntryBody {...props} share={open} /></div>;
  return <div suppressHydrationWarning dangerouslySetInnerHTML={{ __html: '' }} />;
}

/** Une ligne de la liste. `<details>` natif : lisible sans script, par les moteurs et par la recherche du navigateur. */
export const DangerRow = memo(function DangerRow(props: DangerEntryProps & { anchored?: boolean }) {
  const { item, selection, anchored } = props;
  const { t, answer, dispute } = useDangerWords();
  const [open, setOpen] = useState(false);
  const [worst, ...rest] = breakdown(item, selection);
  const disputed = dispute(item, selection.length > 0 ? selection : worst.groups);
  // Le niveau seul suffit pour un animal choisi, sauf quand la source ne parle que d'une espèce de rongeur.
  const short = selection.length === 1 && !(selection[0] === 'rodent' && item.subjects && worst.level.startsWith('safe'));
  return (
    <li>
      <details id={anchored ? item.id : undefined} className="danger-row" onToggle={(event) => event.currentTarget.open && setOpen(true)}>
        <summary>
          <LevelMark level={worst.level} />
          <span className="danger-row__name">
            <ItemName item={item} />
          </span>
          <span className="danger-row__level" data-level={worst.level}>
            {short ? t(`level.${worst.level}`) : answer(worst.level, worst.groups, item)}
            {disputed ? <span className="danger-disputed">{selection.length === 1 ? t('level.disputed') : disputed}</span> : null}
            {selection.length > 1 && rest.length > 0 ? <span>{rest.map(({ level, groups }) => answer(level, groups, item)).join(' · ')}</span> : null}
          </span>
          <ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" className="danger-row__chevron" />
        </summary>
        <RowBody {...props} open={open} />
      </details>
    </li>
  );
});

/** Réponse à une recherche exacte : le niveau d'abord, en toutes lettres. */
export function DangerAnswer(props: DangerEntryProps) {
  const { item, selection } = props;
  const { answer, dispute } = useDangerWords();
  const [worst, ...rest] = breakdown(item, selection);
  const disputed = dispute(item, worst.groups);
  return (
    <article className="danger-answer" data-level={worst.level} aria-labelledby="danger-answer">
      <h2 id="danger-answer">
        <ItemName item={item} />
      </h2>
      <p className="danger-answer__verdict" data-level={worst.level}>
        <LevelMark level={worst.level} size={28} />
        <span>
          {answer(worst.level, worst.groups, item)}
          {disputed ? <span className="danger-disputed">{disputed}</span> : null}
        </span>
      </p>
      {rest.length > 0 ? (
        <ul className="danger-levels">
          {rest.map(({ level, groups }) => (
            <LevelLine key={level} item={item} level={level} groups={groups} size={18} />
          ))}
        </ul>
      ) : null}
      <EntryBody {...props} answered />
    </article>
  );
}

