'use client';

import { useId } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import TimeChart, { type TimePoint } from '@/components/charts/TimeChart';
import { Card } from '@/components/ui';
import type { ReadingField } from '@/lib/habitat/readings/api';
import {
  METRICS,
  READING_RULES,
  assess,
  formatNumber,
  formatRangeText,
  formatReading,
  holdsWater,
  isOutside,
  type HabitatKind,
  type MetricRange,
  type ReadingStatus,
} from '@/lib/habitat/readings/metrics';
import type { SeriesPoint } from '@/lib/habitat/readings/series';
import { daysFrom, formatRelativeDays } from '@/lib/today';
import { Note, Sources, StatusBadge, StatusIcon } from './shared';

/** « 24–26 °C » d'un seul tenant : la ligne ne se coupe pas après le tiret. */
const unbroken = (range: string) => range.replace('–', '–\u2060');

/** Ce que disent les règles publiées quand un composé azoté dépasse son repère ; rien d'autre. */
function WaterAdvice({ field, kind, fish }: { field: ReadingField; kind: HabitatKind; fish: boolean }) {
  const t = useTranslations('habitatReadings.advice');
  const locale = useLocale();
  const weekly = READING_RULES[kind === 'marine' ? 'waterChangeMarine' : 'waterChangeFreshwater'];
  // Consigne écrite pour des poissons d'eau douce : ni une crevette ni une tortue ne la reçoit.
  const half = field !== 'nitrate' && kind === 'freshwater' && fish;
  const rule = half ? READING_RULES.halfWaterDaily : weekly;
  return (
    <p className="m-0 rounded-control bg-warn-soft px-3 py-2.5 text-ui text-ink">
      {half ? t('halfDaily') : t('weekly', { range: unbroken(formatRangeText(locale, 'waterChangePercent', rule)) })} <Sources urls={rule.sources} />
    </p>
  );
}

/** Une mesure : dernière valeur, plage et source, courbe de la période, valeurs en tableau. */
export default function MetricPanel({
  field,
  label,
  kind,
  fish,
  range,
  latest,
  points,
  from,
  now,
  recent,
}: {
  field: ReadingField;
  label: string;
  kind: HabitatKind;
  fish: boolean;
  range: MetricRange | null;
  latest: SeriesPoint;
  /** Points de la période, du plus ancien au plus récent. */
  points: SeriesPoint[];
  /** Début de la période ; `null` : depuis le premier relevé. */
  from: Date | null;
  now: Date;
  /** Mesure assez récente pour qu'un conseil ait un sens aujourd'hui. */
  recent: boolean;
}) {
  const t = useTranslations('habitatReadings');
  const locale = useLocale();
  const titleId = useId();
  const events = field === 'waterChangePercent';
  const statusOf = (p: SeriesPoint): ReadingStatus | null => assess(p.value, range, p.at);
  const status = statusOf(latest);
  const format = (value: number) => formatReading(locale, field, value);
  const sameYear = points.every((p) => p.at.getFullYear() === now.getFullYear());
  const dateFormat = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
    hour: '2-digit',
    minute: '2-digit',
  });
  const values = points.map((p) => p.value);
  const weekly = holdsWater(kind) ? READING_RULES[kind === 'marine' ? 'waterChangeMarine' : 'waterChangeFreshwater'] : null;

  return (
    <Card as="section" aria-labelledby={titleId} className="grid content-start gap-3">
      <div className="grid gap-1">
        <h3 id={titleId} className="m-0 font-sans text-ui font-medium text-ink-2">
          {label}
        </h3>
        <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-mono text-h3 leading-tight font-semibold text-ink">{format(latest.value)}</span>
          {status ? <StatusBadge status={status} /> : null}
          <span className="text-ui text-ink-2">{formatRelativeDays(daysFrom(latest.at, now), locale)}</span>
        </p>
      </div>

      {range ? (
        <div className="grid gap-1">
          <Note>
            <span aria-hidden="true" className="mr-2 inline-block h-3 w-4 translate-y-px border-y-[1.5px] border-dashed border-ink-2 bg-accent-soft" />
            {t(range.general ? 'rangeGeneral' : range.broad ? 'rangeBroad' : 'rangeSpecies', { range: unbroken(formatRangeText(locale, field, range)) })} <Sources urls={range.sources} />
          </Note>
          {range.tolerated ? (
            <Note>
              {t('rangeTolerated', { range: unbroken(formatRangeText(locale, field, range.tolerated)) })} <Sources urls={range.tolerated.sources} />
            </Note>
          ) : null}
          {range.night?.min != null ? (
            <Note>
              {range.night.max === null ? t('night', { value: format(range.night.min) }) : t('nightRange', { range: unbroken(formatRangeText(locale, field, range.night)) })} <Sources urls={range.night.sources} />
            </Note>
          ) : null}
          {range.dayOnly ? <Note>{t('dayOnly')}</Note> : null}
          {range.dayOnly || range.night?.min != null ? <Note>{t('dawn')}</Note> : null}
          {range.aboveTap ? <Note>{t('tapWater')}</Note> : null}
        </div>
      ) : events && weekly ? (
        <Note>
          {t('weeklyRule', { range: unbroken(formatRangeText(locale, field, weekly)) })} <Sources urls={weekly.sources} />
        </Note>
      ) : (
        <Note>{t('noRange')}</Note>
      )}

      {recent && status === 'above' && (field === 'ammonia' || field === 'nitrite' || field === 'nitrate') ? <WaterAdvice field={field} kind={kind} fish={fish} /> : null}

      {points.length >= 2 ? (
        <>
          <TimeChart
            points={points.map((p): TimePoint => ({ ...p, outside: isOutside(statusOf(p)) }))}
            from={from ?? points[0].at}
            to={from ? now : points[points.length - 1].at}
            band={range}
            floor={events ? 0 : METRICS[field].min}
            ceil={METRICS[field].max}
            locale={locale}
            variant={events ? 'stems' : 'line'}
            label={t('chartLabel', { metric: label })}
            summary={t('chartSummary', { count: points.length, min: formatNumber(locale, field, Math.min(...values)), max: format(Math.max(...values)) })}
            formatTick={(v) => formatNumber(locale, field, v)}
            describe={(p) => {
              const found = points.find((point) => point.id === p.id) ?? latest;
              const word = statusOf(found);
              const date = dateFormat.format(found.at);
              const detail = [date, word ? t(`status.${word}`) : null].filter(Boolean).join(' · ');
              return { value: format(found.value), detail, text: `${format(found.value)}, ${detail}` };
            }}
          />
          <details className="group text-ui">
            <summary className="flex min-h-11 w-fit cursor-pointer items-center text-accent-text underline decoration-1 underline-offset-2">{t('table.open')}</summary>
            <div className="max-h-72 overflow-auto border-t border-line" tabIndex={0} role="region" aria-label={t('table.caption', { metric: label })}>
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-line text-meta text-ink-2">
                    <th scope="col" className="py-2 pr-3 font-medium">
                      {t('table.date')}
                    </th>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      {t('table.value')}
                    </th>
                    {range ? (
                      <th scope="col" className="py-2 font-medium">
                        {t('table.status')}
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {[...points].reverse().map((p) => {
                    const word = statusOf(p);
                    return (
                      <tr key={p.id} className="border-b border-line last:border-b-0">
                        <td className="py-2 pr-3 whitespace-nowrap">{dateFormat.format(p.at)}</td>
                        <td className="py-2 pr-3 font-mono whitespace-nowrap">{format(p.value)}</td>
                        {range ? (
                          <td className="py-2">
                            {word ? (
                              <span className="inline-flex items-center gap-1">
                                <StatusIcon status={word} />
                                {t(`status.${word}`)}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </details>
        </>
      ) : (
        <Note>{points.length === 1 ? t('onePoint') : t('noneInPeriod')}</Note>
      )}
    </Card>
  );
}
