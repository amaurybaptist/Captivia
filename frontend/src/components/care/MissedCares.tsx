'use client';

import { useId, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { groupMissed, type AgendaItem } from '@/lib/agenda';
import { formatDay, formatTime } from '@/lib/zoned-time';
import { Button, Card } from '@/components/ui';
import type { CareActions } from './useCareActions';

/** Lignes montrées d'emblée ; les suivantes restent à un geste. */
const SHOWN = 3;

interface Props {
  items: AgendaItem[];
  timeZone: string;
  showAnimal: boolean;
  actions: CareActions;
}

/**
 * Soins des sept derniers jours restés sans réponse, à part de la journée : fait ou
 * passé, sans reproche. Un soin manqué plusieurs fois ne prend qu'une ligne.
 */
export function MissedCares({ items, timeZone, showAnimal, actions }: Props) {
  const t = useTranslations('care.missed');
  const tCare = useTranslations('care');
  const locale = useLocale();
  const titleId = useId();
  const sectionId = useId();
  const [expanded, setExpanded] = useState(false);
  const groups = useMemo(() => groupMissed(items), [items]);
  if (groups.length === 0) return null;

  // La ligne traitée disparaît : le focus passe à la section, ou à la page si c'était la dernière.
  const mark = (list: AgendaItem[], status: 'done' | 'skipped') => {
    const section = document.getElementById(sectionId);
    const last = items.every((item) => item.status !== 'pending' || list.includes(item));
    (last ? section?.closest('main') : section)?.focus({ preventScroll: true });
    void actions.mark(list, status);
  };
  const shown = expanded ? groups : groups.slice(0, SHOWN);
  const when = (item: AgendaItem) => {
    const day = formatDay(item.day, locale, { weekday: 'long', day: 'numeric' });
    return item.allDay ? day : tCare('saved.dayTime', { day, time: formatTime(item.date, locale, timeZone) });
  };

  return (
    <Card as="section" id={sectionId} tabIndex={-1} title={t('title')} titleId={titleId}>
      <p className="m-0 mb-2 max-w-prose text-ui text-ink-2">{t('text')}</p>
      <ul className="m-0 grid list-none p-0">
        {shown.map(({ key, items: group }) => {
          const [first] = group;
          return (
            <li key={key} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-3 first:border-t-0">
              <div className="min-w-0 flex-[1_1_12rem]">
                <p className="m-0 font-medium wrap-anywhere text-ink">{first.title}</p>
                <p className="m-0 text-ui text-ink-2">
                  {[
                    showAnimal ? first.animalName : null,
                    group.length === 1 ? when(first) : t('times', { count: group.length, last: when(first) }),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  className="min-h-11"
                  aria-label={t('doneLabel', { title: first.title })}
                  onClick={() => mark(group, 'done')}
                >
                  {t('done')}
                </Button>
                <Button
                  size="sm"
                  variant="quiet"
                  className="min-h-11"
                  aria-label={t('skipLabel', { title: first.title })}
                  onClick={() => mark(group, 'skipped')}
                >
                  {t('skip')}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      {groups.length > 1 ? (
        <div className="flex flex-wrap gap-2 border-t border-line pt-3 *:first:-ml-3">
          {!expanded && groups.length > SHOWN ? (
            <Button size="sm" variant="quiet" className="min-h-11" onClick={() => setExpanded(true)}>
              {t('more', { count: groups.length - SHOWN })}
            </Button>
          ) : null}
          <Button size="sm" variant="quiet" className="min-h-11" onClick={() => mark(groups.flatMap((g) => g.items), 'skipped')}>
            {t('skipAll')}
          </Button>
        </div>
      ) : null}
    </Card>
  );
}
