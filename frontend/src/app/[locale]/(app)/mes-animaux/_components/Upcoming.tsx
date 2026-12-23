'use client';

import { useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { condenseDays, groupByDay, type AgendaItem, type OverviewAnimal } from '@/lib/agenda';
import { animalDetailPath } from '@/lib/platform';
import { dayInZone, formatDay, formatTime } from '@/lib/zoned-time';
import { Card, buttonClasses } from '@/components/ui';
import { DaySpan } from '@/components/care/DaySpan';
import type { CareRowProps } from '@/components/care/CareRow';

/** Rendez-vous lointains rappelés sous la semaine. */
const LATER = 3;

interface Props extends Omit<CareRowProps, 'item' | 'checkable'> {
  items: AgendaItem[];
  animals: OverviewAnimal[];
  today: string;
  /** Dernier jour montré : au-delà, seuls les rendez-vous sont rappelés. */
  lastDay: string;
}

/** Ce qui arrive dans les sept jours, puis les rendez-vous plus lointains. */
export function Upcoming({ items, animals, today, lastDay, ...row }: Props) {
  const t = useTranslations('care.upcoming');
  const tToday = useTranslations('today');
  const locale = useLocale();
  const spans = useMemo(() => condenseDays(groupByDay(items)), [items]);
  const later = useMemo(
    () =>
      animals
        .flatMap(({ id, name, nextAppointment }) => (nextAppointment ? [{ animalId: id, name, ...nextAppointment, day: dayInZone(nextAppointment.date, row.timeZone) }] : []))
        .filter(({ day }) => day > lastDay)
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, LATER),
    [animals, lastDay, row.timeZone],
  );

  return (
    <Card
      as="section"
      title={t('title')}
      titleId="upcoming-title"
      actions={
        <Link href="/agenda" className={buttonClasses({ variant: 'quiet', size: 'sm', className: '-mr-3 max-w-none! min-h-11' })}>
          {tToday('fullAgenda')}
        </Link>
      }
    >
      {spans.length > 0 ? (
        <ol className="m-0 grid list-none p-0">
          {spans.map((span) => (
            <DaySpan key={span.from} span={span} today={today} {...row} />
          ))}
        </ol>
      ) : (
        <p className="m-0 text-ui text-ink-2">{t('empty')}</p>
      )}
      {later.length > 0 ? (
        <div className="mt-2 border-t border-line pt-4">
          <h3 className="m-0 mb-2 text-ui font-semibold text-ink">{t('later')}</h3>
          <ul className="m-0 grid list-none gap-2 p-0">
            {later.map((visit) => (
              <li key={visit.id} className="text-ui text-ink-2">
                <Link href={`${animalDetailPath(visit.animalId)}#rendez-vous`} className="font-medium">
                  {visit.vetName}
                </Link>
                {' · '}
                {visit.name}
                {' · '}
                <time dateTime={visit.date} className="font-mono">
                  {formatDay(visit.day, locale, {
                    day: 'numeric',
                    month: 'long',
                    ...(visit.day.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}),
                  })}{' '}
                  {formatTime(visit.date, locale, row.timeZone)}
                </time>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}
