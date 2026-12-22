'use client';

import { useLocale, useTranslations } from 'next-intl';
import { ROUTINE_FREQUENCIES, ROUTINE_TYPES, WEEK_DAYS, routineTypeKey, type RoutineDraft, type RoutineDraftError } from '@/lib/routines';
import { formatDay } from '@/lib/zoned-time';
import { Field, cx } from '@/components/ui';

interface Props {
  draft: RoutineDraft;
  onChange: (patch: Partial<RoutineDraft>) => void;
  error: RoutineDraftError | null;
  /** Préfixe des identifiants : deux formulaires peuvent coexister dans la page. */
  idPrefix: string;
}

interface RhythmProps extends Props {
  /** Un seul jour par semaine (rappels personnels). */
  singleDay?: boolean;
}

/** 7 janvier 2024 : un dimanche, pour nommer les jours dans la langue de la personne. */
const dayName = (day: number, locale: string, weekday: 'long' | 'short') =>
  formatDay(`2024-01-${String(7 + day).padStart(2, '0')}`, locale, { weekday });

/** Champs d'une routine : ce qu'il y a à faire, son rythme et son heure. */
export function RoutineFields(props: Props) {
  const t = useTranslations();
  const { draft, onChange, idPrefix } = props;
  return (
    <>
      <div className="grid items-start gap-4 sm:grid-cols-2 *:min-w-0">
        <Field label={t('routines.type')} id={`${idPrefix}-type`}>
          <select value={draft.type} onChange={(e) => onChange({ type: e.target.value })}>
            {ROUTINE_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(routineTypeKey(type) ?? type)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('animals.sheet.routineName')} id={`${idPrefix}-name`}>
          <input
            type="text"
            value={draft.name}
            onChange={(e) => onChange({ name: e.target.value })}
            placeholder={t('routines.namePlaceholder')}
            autoComplete="off"
            maxLength={100}
          />
        </Field>
      </div>
      <RhythmFields {...props} />
    </>
  );
}

/** Quand revient un soin ou un rappel : fréquence, heure, jours, début. */
export function RhythmFields({ draft, onChange, error, idPrefix, singleDay = false }: RhythmProps) {
  const t = useTranslations();
  const locale = useLocale();
  const { frequency } = draft;
  const message = (field: RoutineDraftError) => (error === field ? t(`care.form.errors.${field}`) : undefined);

  return (
    <>
      <div className="grid items-start gap-4 sm:grid-cols-2 *:min-w-0">
        <Field label={t('routines.frequency')} id={`${idPrefix}-frequency`}>
          <select value={frequency} onChange={(e) => onChange({ frequency: e.target.value })}>
            {ROUTINE_FREQUENCIES.map((value) => (
              <option key={value} value={value}>
                {t(`routines.frequencies.${value}`)}
              </option>
            ))}
            {frequency === 'custom' ? <option value="custom">{t('routines.frequencies.custom')}</option> : null}
          </select>
        </Field>
        {frequency !== 'custom' ? (
          <Field label={t(frequency === 'hourly' ? 'care.form.firstTime' : 'notifications.time')} required error={message('time')} id={`${idPrefix}-time`}>
            <input type="time" className="font-mono" value={draft.time} onChange={(e) => onChange({ time: e.target.value })} />
          </Field>
        ) : null}
      </div>

      {frequency === 'weekly' ? (
        <fieldset className="m-0 min-w-0 border-0 p-0" aria-describedby={error === 'days' ? `${idPrefix}-days-error` : undefined}>
          <legend className="mb-1.5 p-0 text-ui font-medium text-ink">{t(singleDay ? 'notifications.weekDay' : 'care.form.days')}</legend>
          <div className="flex flex-wrap gap-1.5">
            {WEEK_DAYS.map((day) => {
              const checked = draft.days.includes(day);
              return (
                <label
                  key={day}
                  className={cx(
                    'relative inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-control border px-2 text-ui font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus',
                    checked ? 'border-accent bg-accent text-on-accent' : 'border-line-field bg-surface text-ink hover:bg-sunken',
                  )}
                >
                  <input
                    type={singleDay ? 'radio' : 'checkbox'}
                    name={singleDay ? `${idPrefix}-day` : undefined}
                    className="absolute inset-0 size-full cursor-pointer opacity-0"
                    checked={checked}
                    onChange={() => onChange({ days: singleDay ? [day] : checked ? draft.days.filter((d) => d !== day) : [...draft.days, day] })}
                    aria-label={dayName(day, locale, 'long')}
                  />
                  <span aria-hidden="true">{dayName(day, locale, 'short')}</span>
                </label>
              );
            })}
          </div>
          {error === 'days' ? (
            <p id={`${idPrefix}-days-error`} role="alert" className="m-0 mt-1.5 text-meta font-medium text-danger">
              {message('days')}
            </p>
          ) : null}
        </fieldset>
      ) : null}

      <div className="grid items-start gap-4 sm:grid-cols-2 *:min-w-0 empty:hidden">
        {frequency === 'hourly' ? (
          <Field label={t('animals.sheet.everyHours')} hint={t('notifications.intervalHint')} required error={message('intervalHours')} id={`${idPrefix}-interval`}>
            <input
              type="text"
              inputMode="numeric"
              className="font-mono"
              maxLength={2}
              value={draft.intervalHours}
              onChange={(e) => onChange({ intervalHours: e.target.value })}
            />
          </Field>
        ) : null}
        {frequency === 'monthly' ? (
          <Field label={t('animals.sheet.dayOfMonth')} hint={t('care.form.dayOfMonthHint')} required error={message('dayOfMonth')} id={`${idPrefix}-day-of-month`}>
            <input
              type="text"
              inputMode="numeric"
              className="font-mono"
              maxLength={2}
              value={draft.dayOfMonth}
              onChange={(e) => onChange({ dayOfMonth: e.target.value })}
            />
          </Field>
        ) : null}
        {frequency === 'once' ? (
          <Field label={t('notifications.date')} required error={message('date')} id={`${idPrefix}-date`}>
            <input type="date" className="font-mono" value={draft.date} onChange={(e) => onChange({ date: e.target.value })} />
          </Field>
        ) : frequency !== 'custom' ? (
          <Field label={t('care.form.startDate')} hint={t('care.form.startDateHint')} id={`${idPrefix}-start`}>
            <input type="date" className="font-mono" value={draft.startDate} onChange={(e) => onChange({ startDate: e.target.value })} />
          </Field>
        ) : null}
      </div>
    </>
  );
}
