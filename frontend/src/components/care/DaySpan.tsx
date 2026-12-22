'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { AgendaSpan } from '@/lib/agenda';
import { formatDay, formatTime, shiftDay } from '@/lib/zoned-time';
import { CareRow, type CareRowProps } from './CareRow';

interface Props extends Omit<CareRowProps, 'item' | 'checkable'> {
  span: AgendaSpan;
  today: string;
  headingLevel?: 2 | 3;
}

/**
 * Un jour à venir, ou plusieurs jours pareils : les visites, vaccins et soins rares sont écrits,
 * les soins qui reviennent chaque jour tiennent sur une ligne à déplier.
 */
export function DaySpan({ span, today, headingLevel = 3, ...row }: Props) {
  const t = useTranslations('care.span');
  const locale = useLocale();
  const { from, to, items, usual } = span;
  const Heading = `h${headingLevel}` as const;
  const name = (day: string) =>
    day === today
      ? t('today')
      : day === shiftDay(today, 1)
        ? t('tomorrow')
        : formatDay(day, locale, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            ...(day.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}),
          });
  const title = from === to ? name(from) : t('range', { from: name(from), to: name(to) });
  const digest = usual
    .slice(0, 3)
    .map((item) => (item.allDay ? item.title : `${item.title} ${formatTime(item.date, locale, row.timeZone)}`));

  return (
    <li className="min-w-0 border-t border-line pt-4 pb-2 first:border-t-0 first:pt-0">
      <Heading className="m-0 mb-1 text-ui font-semibold text-ink first-letter:capitalize">
        <time dateTime={from}>{title}</time>
      </Heading>
      {items.length > 0 ? (
        <ul className="m-0 grid list-none p-0">
          {items.map((item) => (
            <CareRow key={item.id} item={item} checkable={false} {...row} />
          ))}
        </ul>
      ) : null}
      {usual.length > 0 ? (
        <details className="group border-t border-line first-of-type:border-t-0">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-control text-ui text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden">
            <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3.5 shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none">
              <path d="m5.5 3 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="min-w-0 truncate">
              <span className="font-medium text-ink">{t(from === to ? 'usual' : 'usualEach', { count: usual.length })}</span>
              <span className="group-open:hidden">
                {' · '}
                {digest.join(', ')}
                {usual.length > digest.length ? '…' : ''}
              </span>
            </span>
          </summary>
          <ul className="m-0 grid list-none p-0">
            {usual.map((item) => (
              <CareRow key={item.id} item={item} checkable={false} {...row} />
            ))}
          </ul>
        </details>
      ) : null}
    </li>
  );
}
