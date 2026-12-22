'use client';

import { memo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ChevronDown, Link2 } from 'lucide-react';
import { Button, ExternalLink } from '@/components/ui';
import { DANGER_SOURCES, breakdown, dangerLocale, levelFor, sourceName, type DangerItem } from '@/lib/dangers/data';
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
  const url = webPageUrl(locale, dangersPath(selection, item.id));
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
      await navigator.clipboard.writeText(url);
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

/** Signes, délai, autres animaux et sources : le même contenu dans la réponse et dans la liste. */
function EntryBody({ item, selection, texts, via, answered = false }: DangerEntryProps & { answered?: boolean }) {
  const t = useTranslations('dangers');
  const { answer } = useDangerWords();
  const shown = breakdown(item, selection);
  const risky = shown.some(({ level }) => level === 'dangerous' || level === 'caution');
  const others = selection.length > 0 ? breakdown(item, []).map(({ level, groups }) => ({ level, groups: groups.filter((g) => !selection.includes(g)) })).filter(({ groups }) => groups.length > 0) : [];
  const elsewhere = others.some(({ level }) => level === 'dangerous' || level === 'caution');
  const groups = selection.length > 0 ? selection.filter((g) => item.levels[g]) : (Object.keys(item.levels) as DangerGroup[]);
  const cited = [
    ...groups.map((g) => item.levels[g]![1]),
    ...(risky || elsewhere ? item.signsSources : []),
    ...(risky && item.delaySource !== undefined ? [item.delaySource] : []),
    ...others.flatMap(({ groups: list }) => list.map((g) => item.levels[g]![1])),
  ];
  const sources = [...new Set(cited)].map((at) => DANGER_SOURCES[at]);
  const plant = item.kinds.includes('plant');
  const rabbitRule = plant && selection.includes('rabbit') && ['unknown', 'caution'].includes(levelFor(item, 'rabbit'));
  const delay = item.delaySource === undefined ? undefined : texts.delays[item.id];

  return (
    <div className="danger-body">
      {via ? <p className="text-ink-2">{t('details.via', { name: via })}</p> : null}
      {answered || selection.length > 0 ? null : (
        <ul className="danger-levels">
          {shown.map(({ level, groups: list }) => (
            <li key={level}>
              <LevelMark level={level} size={18} />
              {answer(level, list)}
            </li>
          ))}
        </ul>
      )}
      {shown.some(({ level }) => level === 'unknown') ? <p>{t('unknownAdvice')}</p> : null}
      {rabbitRule ? (
        <p>
          {t('notes.rabbitPlants')} <ExternalLink href={RABBIT_RULE}>{sourceName(RABBIT_RULE)}</ExternalLink>
        </p>
      ) : null}
      {plant && shown.some(({ level }) => level === 'safe') ? <p>{t('notes.safePlants')}</p> : null}
      {selection.includes('rodent') && item.levels.rodent ? <p>{t('notes.rodents')}</p> : null}
      {risky || elsewhere ? (
        <dl>
          <div>
            <dt>{t('details.signs')}</dt>
            <dd>{item.signs.length > 0 ? `${item.signs.map((sign) => texts.signs[sign]).join(', ')}.` : t('details.noSigns')}</dd>
          </div>
          {delay ? (
            <div>
              <dt>{t('details.delay')}</dt>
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
                  <li key={level}>
                    <LevelMark level={level} size={16} />
                    {answer(level, list)}
                  </li>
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
      <ShareEntry item={item} selection={selection} />
    </div>
  );
}

/** Une ligne de la liste. `<details>` natif : lisible sans script, par les moteurs et par la recherche du navigateur. */
export const DangerRow = memo(function DangerRow(props: DangerEntryProps & { anchored?: boolean }) {
  const { item, selection, anchored } = props;
  const t = useTranslations('dangers');
  const { answer } = useDangerWords();
  const [worst, ...rest] = breakdown(item, selection);
  return (
    <li>
      <details id={anchored ? item.id : undefined} className="danger-row">
        <summary>
          <LevelMark level={worst.level} />
          <span className="danger-row__name">
            <ItemName item={item} />
          </span>
          <span className="danger-row__level" data-level={worst.level}>
            {selection.length === 1 ? t(`level.${worst.level}`) : answer(worst.level, worst.groups)}
            {selection.length > 1 && rest.length > 0 ? <span>{rest.map(({ level, groups }) => answer(level, groups)).join(' · ')}</span> : null}
          </span>
          <ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" className="danger-row__chevron" />
        </summary>
        <EntryBody {...props} />
      </details>
    </li>
  );
});

/** Réponse à une recherche exacte : le niveau d'abord, en toutes lettres. */
export function DangerAnswer(props: DangerEntryProps) {
  const { item, selection } = props;
  const { answer } = useDangerWords();
  const [worst, ...rest] = breakdown(item, selection);
  return (
    <article className="danger-answer" data-level={worst.level} aria-labelledby="danger-answer">
      <h2 id="danger-answer">
        <ItemName item={item} />
      </h2>
      <p className="danger-answer__verdict" data-level={worst.level}>
        <LevelMark level={worst.level} size={28} />
        {answer(worst.level, worst.groups)}
      </p>
      {rest.length > 0 ? (
        <ul className="danger-levels">
          {rest.map(({ level, groups }) => (
            <li key={level}>
              <LevelMark level={level} size={18} />
              {answer(level, groups)}
            </li>
          ))}
        </ul>
      ) : null}
      <EntryBody {...props} answered />
    </article>
  );
}

