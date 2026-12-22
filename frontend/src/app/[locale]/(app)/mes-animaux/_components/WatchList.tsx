'use client';

import { useId, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { AgendaItem } from '@/lib/agenda';
import { vaccineItem, type WatchPoint, type WatchedAnimal } from '@/lib/day';
import { formatRelativeDays } from '@/lib/today';
import { formatDay } from '@/lib/zoned-time';
import { Button, Card } from '@/components/ui';

/** Points montrés d'emblée ; les suivants restent à un geste. */
const SHOWN = 3;

interface Props {
  points: WatchPoint[];
  onAppointment: (animalId: string, reason: string) => void;
  onVaccine: (item: AgendaItem) => void;
  onWeigh: (animals: WatchedAnimal[]) => void;
}

/** Ce qui mérite un geste cette semaine, avec le geste à côté. */
export function WatchList({ points, onAppointment, onVaccine, onWeigh }: Props) {
  const t = useTranslations('care.watch');
  const locale = useLocale();
  const titleId = useId();
  const [expanded, setExpanded] = useState(false);
  if (points.length === 0) return null;

  const shown = expanded ? points : points.slice(0, SHOWN);
  const names = (animals: WatchedAnimal[]) => new Intl.ListFormat(locale, { type: 'conjunction' }).format(animals.map(({ name }) => name));

  return (
    <Card as="section" title={t('title')} titleId={titleId}>
      <ul className="m-0 grid list-none p-0">
        {shown.map((point) => {
          if (point.kind === 'weighing') {
            const [first] = point.animals;
            const single = point.animals.length === 1;
            return (
              <li key="weighing" className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-3 first:border-t-0 first:pt-0">
                <div className="min-w-0 flex-[1_1_14rem]">
                  <p className="m-0 font-medium text-ink">
                    {single && first.days !== undefined
                      ? t('weighingOld', { name: first.name, when: formatRelativeDays(-first.days, locale) })
                      : t('weighing', { names: names(point.animals), count: point.animals.length })}
                  </p>
                  <p className="m-0 text-ui text-ink-2">{t('weighingText')}</p>
                </div>
                <Button size="sm" variant="secondary" className="min-h-11" onClick={() => onWeigh(point.animals)}>
                  {t('weigh')}
                </Button>
              </li>
            );
          }
          const { animal, vaccine, day, days } = point;
          const late = point.kind === 'vaccineOverdue';
          return (
            <li key={vaccine.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-3 first:border-t-0 first:pt-0">
              <div className="min-w-0 flex-[1_1_14rem]">
                <p className="m-0 font-medium wrap-anywhere text-ink">
                  {late ? (
                    <>
                      <span className="text-danger">{t('overdue')}</span>{' '}
                    </>
                  ) : null}
                  {t('vaccine', { subject: vaccine.name, name: animal.name })}
                </p>
                <p className="m-0 text-ui text-ink-2">
                  {t(late ? 'vaccineWas' : 'vaccineIs', {
                    when: formatRelativeDays(days, locale),
                    date: formatDay(day, locale, { day: 'numeric', month: 'long', ...(Math.abs(days) > 180 ? { year: 'numeric' } : {}) }),
                  })}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" className="min-h-11" onClick={() => onAppointment(animal.id, t('vaccineReason', { subject: vaccine.name }))}>
                  {t('book')}
                </Button>
                <Button size="sm" variant="quiet" className="min-h-11" onClick={() => onVaccine(vaccineItem(point))}>
                  {t('vaccinated')}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      {points.length > shown.length ? (
        <div className="border-t border-line pt-3">
          <Button size="sm" variant="quiet" className="min-h-11" onClick={() => setExpanded(true)}>
            {t('more', { count: points.length - shown.length })}
          </Button>
        </div>
      ) : null}
    </Card>
  );
}
