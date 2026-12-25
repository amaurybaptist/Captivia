'use client';

import { useEffect, useMemo, useRef, type KeyboardEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { byTime, type AgendaItem } from '@/lib/agenda';
import { daysBetween, formatDay, monthCells, shiftDay, shiftDayByMonths } from '@/lib/zoned-time';
import { Button, Card, cx } from '@/components/ui';
import { CareRow, type CareRowProps } from '@/components/care/CareRow';

/** L'API ne note plus un soin au-delà. */
const EDITABLE_DAYS = 90;
/** Titres écrits dans une case, sur grand écran. */
const TITLES = 3;

interface Props extends Omit<CareRowProps, 'item' | 'checkable' | 'locked'> {
  items: AgendaItem[];
  loading: boolean;
  day: string;
  today: string;
  onDay: (day: string) => void;
  onAdd: (day: string) => void;
}

const isVisit = ({ type }: AgendaItem) => type === 'vet_appointment' || type === 'vaccination';

/**
 * Un mois en grille, un jour choisi à côté. Au clavier, la grille ne prend qu'un arrêt de
 * tabulation : flèches d'un jour ou d'une semaine, Début et Fin de semaine, Page pour le mois.
 */
export function MonthView({ items, loading, day, today, onDay, onAdd, ...row }: Props) {
  const t = useTranslations('agenda.month');
  const tCare = useTranslations('care');
  const locale = useLocale();
  const month = day.slice(0, 7);
  const weeks = useMemo(() => {
    const cells = monthCells(month);
    return Array.from({ length: 6 }, (_, index) => cells.slice(index * 7, index * 7 + 7)).filter((week) => week.some((d) => d.startsWith(month)));
  }, [month]);
  const byDay = useMemo(() => {
    const map = new Map<string, AgendaItem[]>();
    for (const item of [...items].sort(byTime)) map.set(item.day, [...(map.get(item.day) ?? []), item]);
    return map;
  }, [items]);

  // Après une flèche, le focus suit le jour, même quand le mois change.
  const grid = useRef<HTMLTableElement>(null);
  const follow = useRef(false);
  useEffect(() => {
    if (!follow.current) return;
    follow.current = false;
    const cell = grid.current?.querySelector<HTMLElement>(`[data-day="${day}"]`);
    cell?.focus();
    cell?.scrollIntoView?.({ block: 'nearest' });
  }, [day]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const column = weeks.flat().indexOf(day) % 7;
    const target: Record<string, string> = {
      ArrowLeft: shiftDay(day, -1),
      ArrowRight: shiftDay(day, 1),
      ArrowUp: shiftDay(day, -7),
      ArrowDown: shiftDay(day, 7),
      Home: shiftDay(day, -column),
      End: shiftDay(day, 6 - column),
      PageUp: shiftDayByMonths(day, event.shiftKey ? -12 : -1),
      PageDown: shiftDayByMonths(day, event.shiftKey ? 12 : 1),
    };
    const next = target[event.key];
    if (!next) return;
    event.preventDefault();
    if (next === day) return;
    follow.current = true;
    onDay(next);
  };

  const label = (cell: string, list: AgendaItem[]) => {
    const visits = list.filter(isVisit).length;
    return [
      formatDay(cell, locale, { weekday: 'long', day: 'numeric', month: 'long' }),
      cell === today ? t('today') : null,
      t('cellCares', { count: list.length }),
      visits > 0 ? t('cellVisits', { count: visits }) : null,
      list.some(({ late }) => late) ? t('cellLate') : null,
      list.length > 0 && list.every(({ status }) => status !== 'pending') ? t('cellDone') : null,
    ]
      .filter(Boolean)
      .join(', ');
  };

  const selected = byDay.get(day) ?? [];
  const nav = (next: string, name: string, icon: 'left' | 'right') => (
    <button
      type="button"
      onClick={() => onDay(next)}
      aria-label={name}
      title={name}
      className="inline-flex size-11 items-center justify-center rounded-control border border-line-field bg-surface text-ink transition-colors hover:bg-sunken"
    >
      {icon === 'left' ? <ChevronLeft size={20} strokeWidth={1.75} aria-hidden="true" /> : <ChevronRight size={20} strokeWidth={1.75} aria-hidden="true" />}
    </button>
  );

  return (
    <div className="grid items-start gap-6 *:min-w-0 lg:grid-cols-12">
      <section aria-labelledby="month-title" className="lg:col-span-8">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 id="month-title" aria-live="polite" className="m-0 mr-auto font-display text-h3 text-ink first-letter:capitalize">
            {formatDay(`${month}-01`, locale, { month: 'long', year: 'numeric' })}
          </h2>
          {month !== today.slice(0, 7) ? (
            <Button variant="quiet" size="sm" className="min-h-11" onClick={() => onDay(today)}>
              {t('backToToday')}
            </Button>
          ) : null}
          {nav(shiftDayByMonths(day, -1), t('previous'), 'left')}
          {nav(shiftDayByMonths(day, 1), t('next'), 'right')}
        </div>
        <table
          ref={grid}
          role="grid"
          aria-labelledby="month-title"
          aria-describedby="month-keys"
          aria-busy={loading}
          onKeyDown={onKeyDown}
          className="w-full table-fixed border-separate border-spacing-0 overflow-hidden rounded-card border border-line bg-surface"
        >
          <thead>
            <tr>
              {weeks[0].map((d) => (
                <th key={d} scope="col" abbr={formatDay(d, locale, { weekday: 'long' })} className="border-b border-line px-1 py-2 text-center text-meta font-medium text-ink-2">
                  {formatDay(d, locale, { weekday: 'short' })}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week[0]}>
                {week.map((cell) => {
                  const list = byDay.get(cell) ?? [];
                  const active = cell === day;
                  const outside = !cell.startsWith(month);
                  const visits = list.filter(isVisit);
                  const cares = list.length - visits.length;
                  const settled = list.length > 0 && list.every(({ status }) => status !== 'pending');
                  const shown = [...visits, ...list.filter((item) => !isVisit(item))].slice(0, TITLES);
                  return (
                    <td key={cell} role="gridcell" aria-selected={active} className="relative border-t border-l border-line p-0 align-top first:border-l-0">
                      <button
                        type="button"
                        data-day={cell}
                        tabIndex={active ? 0 : -1}
                        aria-current={cell === today ? 'date' : undefined}
                        aria-label={label(cell, list)}
                        onClick={() => onDay(cell)}
                        className={cx(
                          'absolute inset-0 flex flex-col items-stretch p-1 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus lg:p-1.5',
                          active ? 'bg-accent-soft shadow-[inset_0_0_0_2px_var(--accent)]' : 'hover:bg-sunken',
                          outside && !active && 'bg-sunken',
                        )}
                      >
                        <span
                          className={cx(
                            'inline-flex size-7 items-center justify-center self-center rounded-full font-mono text-ui lg:self-start',
                            cell === today ? 'bg-accent font-semibold text-on-accent' : outside ? 'text-ink-2' : 'text-ink',
                          )}
                        >
                          {Number(cell.slice(8))}
                        </span>
                      </button>
                      {/* Repères visuels hors du bouton : son nom, qui les résume, commence ainsi par la date affichée. */}
                      <div aria-hidden="true" className="pointer-events-none relative grid min-h-15 content-start p-1 pt-9 lg:min-h-26 lg:p-1.5 lg:pt-9.5">
                        <span className="flex items-center justify-center gap-1 lg:hidden">
                          {settled ? (
                            <Check size={14} strokeWidth={2.5} className="text-ok" />
                          ) : (
                            <>
                              {visits.length > 0 ? <span className="size-2 rotate-45 bg-warn" /> : null}
                              {cares > 0 ? <span className="font-mono text-meta leading-none text-ink-2">{cares}</span> : null}
                            </>
                          )}
                        </span>
                        <span className="hidden min-w-0 gap-0.5 lg:grid">
                          {shown.map((item) => (
                            <span
                              key={item.id}
                              className={cx(
                                'flex min-w-0 items-center gap-1 text-meta leading-5',
                                item.status === 'pending' ? 'text-ink' : 'text-ink-2',
                                isVisit(item) && 'font-medium',
                              )}
                            >
                              {item.status !== 'pending' ? (
                                <Check size={12} strokeWidth={2.5} className="shrink-0 text-ok" />
                              ) : isVisit(item) ? (
                                <span className="size-1.5 shrink-0 rotate-45 bg-warn" />
                              ) : null}
                              <span className="truncate">{item.title}</span>
                            </span>
                          ))}
                          {list.length > shown.length ? <span className="text-meta text-ink-2">{t('more', { count: list.length - shown.length })}</span> : null}
                        </span>
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="m-0 mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-ink-2">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2 rotate-45 bg-warn" />
            {t('legendVisit')}
          </span>
          <span className="inline-flex items-center gap-1.5 lg:hidden">
            <span aria-hidden="true" className="font-mono">
              3
            </span>
            {t('legendCount')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Check size={14} strokeWidth={2.5} aria-hidden="true" className="text-ok" />
            {t('legendDone')}
          </span>
        </p>
        <p id="month-keys" className="sr-only">
          {t('keys')}
        </p>
      </section>

      <Card
        as="section"
        title={<span className="inline-block first-letter:capitalize">{formatDay(day, locale, { weekday: 'long', day: 'numeric', month: 'long' })}</span>}
        titleId="month-day-title"
        className="lg:col-span-4"
      >
        {selected.length > 0 ? (
          <ul className="m-0 grid list-none p-0">
            {selected.map((item) => (
              <CareRow
                key={item.id}
                item={item}
                checkable={day <= today && daysBetween(day, today) <= EDITABLE_DAYS}
                locked={daysBetween(day, today) > EDITABLE_DAYS}
                {...row}
              />
            ))}
          </ul>
        ) : (
          <p className="m-0 text-ui text-ink-2">{loading ? t('loading') : t('empty')}</p>
        )}
        {day >= today ? (
          <Button variant="secondary" className="mt-4" onClick={() => onAdd(day)}>
            <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
            {tCare('add')}
          </Button>
        ) : null}
      </Card>
    </div>
  );
}
