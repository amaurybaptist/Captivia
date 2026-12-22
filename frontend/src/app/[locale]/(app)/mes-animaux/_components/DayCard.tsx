'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Check, Plus } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { byTime, type AgendaItem } from '@/lib/agenda';
import { dayProgress } from '@/lib/day';
import { formatDay, formatTime, shiftDay } from '@/lib/zoned-time';
import { Alert, Button, Card, Skeleton, SkeletonGroup, buttonClasses, cx } from '@/components/ui';
import { CareRow, type CareRowProps } from '@/components/care/CareRow';

interface Props extends Pick<CareRowProps, 'actions' | 'snoozeMinutes' | 'onEdit' | 'onVaccine'> {
  status: 'loading' | 'ready' | 'error';
  items: AgendaItem[];
  /** Premier soin après aujourd'hui, pour savoir quand revenir. */
  next: AgendaItem | null;
  today: string;
  timeZone: string;
  showAnimal: boolean;
  onAdd: () => void;
  onRetry: () => void;
}

/** Les soins du jour, à cocher : la première chose de l'écran, sur tous les appareils. */
export function DayCard({ status, items, next, today, timeZone, showAnimal, onAdd, onRetry, ...row }: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const { total, settled, left, complete } = dayProgress(items);

  const nextText = next
    ? t(next.allDay ? 'care.day.nextAllDay' : 'care.day.next', {
        day: next.day === shiftDay(today, 1) ? t('care.day.tomorrow') : formatDay(next.day, locale, { weekday: 'long', day: 'numeric', month: 'long' }),
        time: next.allDay ? '' : formatTime(next.date, locale, timeZone),
        title: next.title,
      })
    : null;

  const add = (
    <Button variant="quiet" size="sm" className="-mr-3 max-w-none! min-h-11" onClick={onAdd}>
      <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
      {t('care.add')}
    </Button>
  );

  return (
    <Card as="section" id="day" tabIndex={-1} title={t('care.day.title')} titleId="day-title" actions={status === 'ready' ? add : undefined}>
      {status === 'loading' ? (
        <SkeletonGroup label={t('agenda.loading')} className="grid gap-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-3">
              <Skeleton height={28} />
              <Skeleton width={`${70 - i * 12}%`} height={28} />
            </div>
          ))}
        </SkeletonGroup>
      ) : status === 'error' ? (
        <Alert
          severity="warning"
          title={t('care.day.error')}
          action={
            <Button variant="secondary" size="sm" className="min-h-11" onClick={onRetry}>
              {t('common.retry')}
            </Button>
          }
        />
      ) : total === 0 ? (
        <div className="grid gap-3">
          <p className="m-0 text-body text-ink">{t(next ? 'care.day.free' : 'care.day.empty')}</p>
          <p className="m-0 max-w-prose text-ui text-ink-2">{nextText ?? t('care.day.emptyHint')}</p>
          <div className="flex flex-wrap gap-2">
            {next ? (
              <Link href="/agenda" className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'min-h-11' })}>
                {t('today.fullAgenda')}
              </Link>
            ) : (
              <Button onClick={onAdd}>{t('care.day.emptyAction')}</Button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div aria-live="polite" className="mb-2">
            {complete ? (
              <div className="flex items-start gap-3 rounded-control bg-ok-soft px-4 py-3 shadow-[inset_3px_0_0_var(--ok)]">
                <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-ok text-surface motion-safe:animate-[cv-rise_240ms_cubic-bezier(0.2,0.6,0.2,1)]">
                  <Check size={16} strokeWidth={2.5} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="m-0 font-medium text-ink">{t('care.day.complete')}</p>
                  {nextText ? <p className="m-0 text-ui text-ink-2">{nextText}</p> : null}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <p className="m-0 shrink-0 text-ui text-ink-2">{t('care.day.left', { count: left })}</p>
                <span aria-hidden="true" className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-sunken">
                  <span
                    className={cx('block h-full rounded-full bg-accent transition-[width] duration-300 motion-reduce:transition-none')}
                    style={{ width: `${Math.round((settled / total) * 100)}%` }}
                  />
                </span>
                <span className="shrink-0 font-mono text-meta text-ink-2" aria-label={t('care.day.progressLabel', { done: settled, total })}>
                  {settled} / {total}
                </span>
              </div>
            )}
          </div>
          <ul className="m-0 grid list-none p-0">
            {[...items].sort(byTime).map((item) => (
              <CareRow key={item.id} item={item} timeZone={timeZone} showAnimal={showAnimal} {...row} />
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
