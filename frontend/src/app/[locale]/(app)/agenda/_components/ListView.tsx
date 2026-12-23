'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { condenseDays, groupByDay, type AgendaItem } from '@/lib/agenda';
import { DaySpan } from '@/components/care/DaySpan';
import { CareRow, type CareRowProps } from '@/components/care/CareRow';
import { Card } from '@/components/ui';

interface Props extends Omit<CareRowProps, 'item' | 'checkable' | 'locked'> {
  title: string;
  items: AgendaItem[];
  today: string;
}

/** Aujourd'hui à cocher, puis les jours suivants, où l'habituel est résumé et le rare mis en avant. */
export function ListView({ title, items, today, ...row }: Props) {
  const t = useTranslations();
  const { now, spans } = useMemo(() => {
    const groups = groupByDay(items);
    return {
      now: groups.find(({ day }) => day === today)?.items ?? [],
      spans: condenseDays(groups.filter(({ day }) => day > today)),
    };
  }, [items, today]);

  return (
    <Card
      as="section"
      title={title}
      titleId="agenda-list-title"
      actions={<span className="font-mono text-meta text-ink-2">{t('agenda.countShort', { count: items.length })}</span>}
    >
      {now.length > 0 ? (
        <div className="pb-4">
          <h3 className="m-0 mb-1 text-ui font-semibold text-ink">{t('agenda.today')}</h3>
          <ul className="m-0 grid list-none p-0">
            {now.map((item) => (
              <CareRow key={item.id} item={item} {...row} />
            ))}
          </ul>
        </div>
      ) : null}
      {spans.length > 0 ? (
        <ol className={`m-0 grid list-none p-0 ${now.length > 0 ? 'border-t border-line pt-4' : ''}`}>
          {spans.map((span) => (
            <DaySpan key={span.from} span={span} today={today} {...row} />
          ))}
        </ol>
      ) : null}
    </Card>
  );
}
