'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { Link } from '@/i18n/navigation';
import { Card, Skeleton, buttonClasses } from '@/components/ui';
import { listReadings, type Reading } from '@/lib/habitat/readings/api';
import { assess, fieldsFor, formatReading, habitatProfile, holdsWater, isOutside, rangeFor } from '@/lib/habitat/readings/metrics';
import { kindOf, storedKind } from '@/lib/habitat/readings/kind';
import { latestOf } from '@/lib/habitat/readings/series';
import { animalReadingsPath } from '@/lib/platform';
import { daysFrom, formatRelativeDays } from '@/lib/today';
import { StatusBadge, useFieldLabel } from './shared';

/** Relevés lus pour retrouver la dernière valeur de chaque mesure. */
const RECENT = 100;

export default function HabitatReadingsCardContent({ animalId, scientificName, animalClass, readOnly }: { animalId: string; scientificName?: string; animalClass?: string; readOnly?: boolean }) {
  const t = useTranslations('habitatReadings');
  const locale = useLocale();
  const { token } = useAuth();
  const fieldLabel = useFieldLabel();
  const [readings, setReadings] = useState<Reading[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [now] = useState(() => new Date());

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    listReadings(animalId, token, { limit: RECENT })
      .then((page) => {
        if (!cancelled) setReadings(page.items);
      })
      .catch(() => {
        // La fiche reste entière : la carte garde son lien, sans valeurs.
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [animalId, token]);

  const profile = habitatProfile(scientificName, animalClass);
  if (!profile || (readOnly && !readings?.length)) return null;
  const kind = kindOf(profile, storedKind(animalId));
  const { main, more } = fieldsFor(kind, profile);
  const latest = readings
    ? [...new Set([...main, ...more, 'salinity' as const])].flatMap((field) => {
        const point = latestOf(readings, field);
        return point ? [{ field, point, status: assess(point.value, rangeFor(field, kind, profile), point.at) }] : [];
      })
    : [];
  // Ce qui sort de la plage passe devant ; quatre valeurs au plus, la page a le reste.
  const shown = [...latest].sort((a, b) => Number(isOutside(b.status)) - Number(isOutside(a.status))).slice(0, 4);

  const waterChange = readings && holdsWater(kind) ? latestOf(readings, 'waterChangePercent') : undefined;

  return (
    <Card
      as="section"
      title={t('title')}
      titleId="habitat-readings-title"
      actions={
        <Link href={animalReadingsPath(animalId)} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
          {t(readings?.length ? 'cardOpen' : 'cardAdd')}
        </Link>
      }
    >
      {readings === null && !failed ? (
        <Skeleton width="60%" />
      ) : readings?.length ? (
        <div className="grid gap-3">
          {shown.length > 0 ? (
          <dl className="m-0 grid gap-2">
            {shown.map(({ field, point, status }) => (
              <div key={field} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <dt className="text-ui text-ink-2">{fieldLabel(field, kind, profile)}</dt>
                <dd className="m-0 ml-auto flex items-center gap-2">
                  <span className="font-mono text-ink">{formatReading(locale, field, point.value)}</span>
                  {status ? <StatusBadge status={status} /> : null}
                </dd>
              </div>
            ))}
          </dl>
          ) : null}
          <p className="m-0 text-meta text-ink-2">
            {t('cardLast', { when: formatRelativeDays(daysFrom(readings[0].takenAt, now), locale) })}
            {waterChange ? <> {t('lastWaterChange', { when: formatRelativeDays(daysFrom(waterChange.at, now), locale), value: formatReading(locale, 'waterChangePercent', waterChange.value) })}</> : null}
          </p>
        </div>
      ) : (
        <p className="m-0 text-ui text-ink-2">{t('cardEmpty')}</p>
      )}
    </Card>
  );
}
