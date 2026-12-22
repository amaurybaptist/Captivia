'use client';

import { useTranslations } from 'next-intl';
import { AGENDA_PERIOD_MAX, AGENDA_TYPES, type AgendaItemType, type AgendaPeriodUnit } from '@/lib/agenda';
import { Field, NumberWheel, cx } from '@/components/ui';
import { periodParam, type AgendaParams } from './useAgendaParams';

const UNITS: AgendaPeriodUnit[] = ['hours', 'days', 'months'];
const FIRST_VALUE: Record<AgendaPeriodUnit, number> = { hours: 24, days: 7, months: 1 };

interface Props {
  params: AgendaParams;
  animals: { id: string; name: string }[];
}

/** L'animal toujours en vue ; la période et le type, plus rares, repliés. */
export function AgendaFilters({ params, animals }: Props) {
  const t = useTranslations('agenda');
  const { view, animalId, type, period, update } = params;
  const list = view === 'liste';

  const typeField = (
    <Field label={t('typeFilter')} id="agenda-type">
      <select value={type} onChange={(e) => update({ type: (e.target.value as AgendaItemType) || null })}>
        <option value="">{t('allTypes')}</option>
        {AGENDA_TYPES.map((value) => (
          <option key={value} value={value}>
            {t(`types.${value}`)}
          </option>
        ))}
      </select>
    </Field>
  );

  return (
    <div role="group" aria-label={t('filtersLabel')} className={cx('grid items-start gap-4 *:min-w-0 sm:grid-cols-2', !list && 'grid-cols-2')}>
      {animals.length > 1 ? (
        <Field label={t('animalFilter')} id="agenda-animal">
          <select value={animalId} onChange={(e) => update({ animal: e.target.value || null })}>
            <option value="">{t('allAnimals')}</option>
            {animals.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      {list ? (
        <details className="group rounded-control border border-line sm:self-end sm:open:col-span-2">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-control px-3 text-ui hover:bg-sunken [&::-webkit-details-marker]:hidden">
            <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3.5 shrink-0 text-ink-2 transition-transform group-open:rotate-90 motion-reduce:transition-none">
              <path d="m5.5 3 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="font-medium text-ink">{t('options')}</span>
            <span className="min-w-0 truncate text-ink-2">
              {t(`period.values.${period.unit}`, { count: period.value })} · {type ? t(`types.${type}`) : t('allTypes')}
            </span>
          </summary>
          <div className="grid gap-4 border-t border-line p-3 *:min-w-0">
            <div className="grid gap-3">
              <span id="agenda-range-label" className="text-ui font-medium text-ink">
                {t('rangeLabel')}
              </span>
              <div role="group" aria-labelledby="agenda-range-label" className="flex rounded-control border border-line-field bg-surface p-0.5">
                {UNITS.map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    aria-pressed={period.unit === unit}
                    onClick={() => update({ periode: periodParam({ unit, value: FIRST_VALUE[unit] }) })}
                    className={cx(
                      'min-h-11 min-w-0 flex-1 rounded-[4px] px-3 text-ui font-medium transition-colors',
                      period.unit === unit ? 'bg-accent text-on-accent' : 'text-ink hover:bg-sunken',
                    )}
                  >
                    {t(`period.units.${unit}`)}
                  </button>
                ))}
              </div>
              <NumberWheel
                key={period.unit}
                id="agenda-period-wheel"
                label={t('period.duration')}
                hint={t('period.hint', { max: AGENDA_PERIOD_MAX[period.unit] })}
                max={AGENDA_PERIOD_MAX[period.unit]}
                value={period.value}
                valueText={(count) => t(`period.values.${period.unit}`, { count })}
                onChange={(value) => update({ periode: periodParam({ unit: period.unit, value }) })}
              />
              {period.unit === 'hours' ? <p className="m-0 text-meta text-ink-2">{t('period.hourHint')}</p> : null}
            </div>
            {typeField}
          </div>
        </details>
      ) : (
        typeField
      )}
    </div>
  );
}
