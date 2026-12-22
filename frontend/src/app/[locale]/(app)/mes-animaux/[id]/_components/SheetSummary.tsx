import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Skeleton, cx } from '@/components/ui';
import type { Animal, AnimalMeasurement, Medication, Vaccination, VetAppointment } from '@/lib/api';
import { currentBoosters, currentMedications } from '@/lib/carnet';
import { dayKey, formatDay, localDayKey } from '@/lib/dates';
import { nextIntakeText } from '@/lib/medications';
import { ageOf, daysFrom, formatAge, formatRelativeDays, lastWeighing, nextAppointment, weightTrend } from '@/lib/today';
import { formatWeight, type WeightUnit } from '@/lib/weight';
import type { Records } from './useRecords';

interface Fact {
  key: string;
  label: string;
  value: ReactNode;
  note?: ReactNode;
  /** Rien à mesurer ni à dater : le mot reste en romain, plus discret qu'une valeur. */
  blank?: boolean;
}

interface Props {
  animal: Animal;
  measurements: Records<AnimalMeasurement>;
  medications: Records<Medication>;
  vaccinations: Records<Vaccination>;
  appointments: Records<VetAppointment>;
  unit: WeightUnit;
  now: Date;
  locale: string;
}

/** Bandeau « En bref » : âge, poids, prochain rendez-vous, traitement, prochain rappel. */
export default function SheetSummary({ animal, measurements, medications, vaccinations, appointments, unit, now, locale }: Props) {
  const t = useTranslations();
  const archived = !!animal.archivedAt;
  const shortDate = (value: string) => {
    const sameYear = dayKey(value)?.slice(0, 4) === String(now.getFullYear());
    return formatDay(value, locale, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) }) ?? '—';
  };
  /** Valeur d'une rubrique : gabarit pendant la lecture, « Non chargé » en échec, jamais « Aucun » par défaut. */
  const known = <T,>(records: Records<T>, value: () => ReactNode): ReactNode =>
    records.status === 'loading' ? <Skeleton width="60%" /> : records.status === 'ready' ? value() : t('animals.sheet.notLoaded');

  const age = ageOf(animal.birthDate, now);
  const weighing = lastWeighing(measurements.items);
  const trend = weightTrend(measurements.items);
  const appointment = nextAppointment(appointments.items, now);
  const treatments = currentMedications(medications.items, now).filter((m) => daysFrom(m.startDate, now) <= 0);
  const booster = currentBoosters(vaccinations.items)
    .filter((v) => dayKey(v.nextDueDate))
    .sort((a, b) => (dayKey(a.nextDueDate) as string).localeCompare(dayKey(b.nextDueDate) as string))[0];

  const weight: Fact = {
    key: 'weight',
    label: t('today.factWeight'),
    blank: !weighing,
    value: known(measurements, () => (weighing ? formatWeight(weighing.weightKg, locale, false, unit) : t('animals.sheet.noWeighing'))),
    note: weighing ? (
      <>
        {archived ? formatDay(weighing.measuredAt, locale) : formatRelativeDays(daysFrom(weighing.measuredAt, now), locale)}
        {trend !== null && trend !== 0 ? <> · {formatWeight(trend, locale, true, unit)}</> : null}
      </>
    ) : undefined,
  };

  // Animal archivé : ni âge qui avance, ni échéance à venir.
  const facts: Fact[] = archived
    ? [{ key: 'birth', label: t('animals.birthDate'), value: formatDay(animal.birthDate, locale) ?? t('animals.sheet.unknownValue'), blank: !animal.birthDate }, weight]
    : [
        {
          key: 'age',
          label: t('today.factAge'),
          blank: !age,
          value: age ? formatAge(age, locale) : t('animals.sheet.unknownValue'),
          note: animal.birthDate ? t('animals.sheet.bornOn', { date: formatDay(animal.birthDate, locale) ?? '' }) : undefined,
        },
        weight,
        {
          key: 'visit',
          label: t('today.factNextVisit'),
          blank: !appointment,
          value: known(appointments, () =>
            appointment
              ? new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(appointment.date))
              : t('today.factNoVisit'),
          ),
          note: appointment ? [appointment.vetName, appointment.reason].filter(Boolean).join(' · ') : undefined,
        },
        {
          key: 'treatment',
          label: t('animals.sheet.treatments'),
          blank: treatments.length === 0,
          value: known(medications, () => (treatments.length > 0 ? treatments.map((m) => m.name).join(', ') : t('animals.sheet.noTreatment'))),
          note:
            treatments.length === 1
              ? (nextIntakeText(treatments[0], localDayKey(now), t, shortDate) ??
                (treatments[0].endDate ? t('animals.sheet.until', { date: shortDate(treatments[0].endDate) }) : undefined))
              : undefined,
        },
        {
          key: 'vaccine',
          label: t('animals.sheet.nextVaccine'),
          blank: !booster,
          value: known(vaccinations, () => (booster ? shortDate(booster.nextDueDate as string) : t('animals.sheet.noVaccine'))),
          note: booster ? (
            <>
              {booster.name} · {formatRelativeDays(daysFrom(booster.nextDueDate as string, now), locale)}
            </>
          ) : undefined,
        },
      ];

  return (
    <section aria-labelledby="summary-title" className="rounded-card border border-line bg-surface">
      <h2 id="summary-title" className="sr-only">
        {t('animals.sheet.summaryTitle')}
      </h2>
      <dl className="m-0 grid grid-cols-2 gap-px overflow-hidden rounded-card bg-line sm:grid-cols-3 xl:grid-flow-col xl:auto-cols-fr xl:grid-cols-none">
        {facts.map((fact) => (
          <div key={fact.key} className="grid content-start gap-1 bg-surface px-4 py-3 last:odd:col-span-2 sm:last:odd:col-span-1">
            <dt className="text-meta text-ink-2">{fact.label}</dt>
            <dd className={cx('m-0 text-body break-words', fact.blank ? 'text-ink-2' : 'font-medium text-ink', fact.blank || fact.key === 'treatment' ? null : 'font-mono')}>{fact.value}</dd>
            {fact.note ? <dd className="m-0 text-meta text-ink-2">{fact.note}</dd> : null}
          </div>
        ))}
      </dl>
    </section>
  );
}
