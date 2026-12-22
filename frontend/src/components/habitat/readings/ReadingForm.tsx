'use client';

import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ChevronDown, Clock, CopyCheck, NotebookPen } from 'lucide-react';
import { Button, Field, cx } from '@/components/ui';
import { READING_FIELDS, type Reading, type ReadingField, type ReadingInput, type ReadingValues } from '@/lib/habitat/readings/api';
import {
  GRAMS_PER_LITRE,
  METRICS,
  OUT_OF_BOUNDS,
  assess,
  boundsAt,
  fieldsFor,
  formatNumber,
  formatRangeText,
  formatReading,
  holdsWater,
  parseReading,
  rangeFor,
  type HabitatKind,
  type HabitatProfile,
} from '@/lib/habitat/readings/metrics';
import { latestOf } from '@/lib/habitat/readings/series';
import { daysFrom, formatRelativeDays } from '@/lib/today';
import { StatusIcon, useFieldLabel } from './shared';

/** Changements d'eau les plus courants ; le champ voisin accepte les autres. */
const WATER_CHANGES = [10, 20, 30, 50];
const NOTES_MAX = 500;

const pad = (n: number) => String(n).padStart(2, '0');
/** Valeur d'un `datetime-local`, à l'heure de l'appareil. */
const toLocalInput = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;

const isFuture = (date: Date) => date.getTime() > Date.now() + 60_000;

/** Valeur entière, sans séparateur de milliers : elle doit se relire à l'identique. */
const toDraft = (locale: string, value: number) => new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 4 }).format(value);

type Draft = Record<ReadingField, string>;

/**
 * Saisie d'un relevé, pensée pour le pouce : clavier numérique, dernière valeur reprise d'un appui,
 * comparaison à la plage dès la frappe, date « maintenant » sauf avis contraire. Rien n'est
 * obligatoire, sauf une mesure au moins.
 */
export default function ReadingForm({
  kind,
  profile,
  readings,
  initial,
  now,
  submitting,
  error,
  onSubmit,
  onCancel,
}: {
  kind: HabitatKind;
  profile: HabitatProfile;
  /** Relevés connus, pour rappeler les dernières valeurs. */
  readings: Reading[];
  /** Relevé à modifier ; absent : nouveau relevé. */
  initial?: Reading;
  now: Date;
  submitting: boolean;
  error?: string;
  onSubmit: (input: ReadingInput) => void;
  onCancel?: () => void;
}) {
  const t = useTranslations('habitatReadings');
  const common = useTranslations('common');
  const locale = useLocale();
  const fieldLabel = useFieldLabel();
  const formRef = useRef<HTMLFormElement>(null);
  const waterId = useId();

  const [draft, setDraft] = useState<Draft>(
    () => Object.fromEntries(READING_FIELDS.map((f) => [f, initial?.[f] == null ? '' : toDraft(locale, initial[f])])) as Draft,
  );
  /** `null` : maintenant. Vide pendant la frappe d'une date : la remplir effacerait ce qui est déjà tapé. */
  const [takenAt, setTakenAt] = useState<string | null>(() => (initial ? toLocalInput(new Date(initial.takenAt)) : null));
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [showDate, setShowDate] = useState(Boolean(initial));
  const [showNotes, setShowNotes] = useState(Boolean(initial?.notes));
  const [showMore, setShowMore] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<ReadingField | 'takenAt' | 'form', string>>>({});

  const { main, more } = fieldsFor(kind, profile);
  // Une mesure remplie ou déjà suivie ne se cache pas, même si elle est rare pour ce type d'habitat.
  const known = (field: ReadingField) => draft[field] !== '' || (initial?.[field] ?? latestOf(readings, field)) != null;
  const shown = [...main, ...more.filter((f) => showMore || known(f) || errors[f])];
  const hidden = more.filter((f) => !shown.includes(f));
  // Le type d'habitat a pu changer pendant la saisie : seul ce qui est à l'écran s'enregistre.
  const active: readonly ReadingField[] = initial ? READING_FIELDS : READING_FIELDS.filter((f) => (f === 'waterChangePercent' ? holdsWater(kind) : main.includes(f) || more.includes(f)));
  const at = takenAt ? new Date(takenAt) : now;

  const set = (field: ReadingField, value: string) => {
    setDraft((d) => ({ ...d, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined, form: undefined }));
  };

  /** Au doigt, la touche « Suivant » du clavier passe à la mesure suivante ; au clavier d'ordinateur, Entrée enregistre. */
  const nextOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' || !window.matchMedia?.('(pointer: coarse)').matches) return;
    const inputs = [...(formRef.current?.querySelectorAll<HTMLInputElement>('input[inputmode]') ?? [])];
    const next = inputs[inputs.indexOf(event.currentTarget) + 1];
    if (!next) return;
    event.preventDefault();
    next.focus();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found: typeof errors = {};
    const values: ReadingValues = {};
    for (const field of active) {
      const parsed = parseReading(field, draft[field]);
      if ('error' in parsed) {
        const { min, max } = METRICS[field];
        found[field] =
          parsed.error === OUT_OF_BOUNDS
            ? t('errors.outOfBounds', { min: formatNumber(locale, field, min), max: formatReading(locale, field, max) })
            : t(parsed.error === GRAMS_PER_LITRE ? 'errors.density' : 'errors.unreadable');
      } else if (parsed.value !== null) values[field] = parsed.value;
      // Champ vidé lors d'une modification : la mesure est retirée.
      else if (initial && initial[field] !== null) values[field] = null;
    }
    const filled = active.some((f) => (values[f] === undefined ? initial?.[f] : values[f]) != null);
    if (Object.keys(found).length === 0 && !filled) found.form = t('errors.empty');
    if (takenAt !== null && (!takenAt || Number.isNaN(at.getTime()) || at.getFullYear() < 2000 || isFuture(at))) found.takenAt = t('errors.future');
    setErrors(found);
    const first = [...READING_FIELDS, 'takenAt'].find((key) => found[key as keyof typeof found]);
    if (first || found.form) {
      formRef.current?.querySelector<HTMLInputElement>(first ? `[name="${first}"]` : 'input')?.focus();
      return;
    }
    // La minute seule est saisie : une date inchangée garde ses secondes.
    const sameDate = initial && takenAt === toLocalInput(new Date(initial.takenAt));
    onSubmit({
      ...values,
      ...(takenAt && !sameDate ? { takenAt: at.toISOString() } : {}),
      ...(notes.trim() || initial ? { notes: notes.trim() || null } : {}),
    });
  };

  const lastWaterChange = initial ? undefined : latestOf(readings, 'waterChangePercent');

  /** Sous le champ : la comparaison pendant la frappe, sinon la dernière valeur connue. */
  const hintFor = (field: ReadingField) => {
    const parsed = parseReading(field, draft[field]);
    const range = rangeFor(field, kind, profile);
    if ('value' in parsed && parsed.value !== null) {
      const status = assess(parsed.value, range, at);
      const bounds = range && boundsAt(range, at);
      if (!bounds) return undefined;
      if (!status) return t('expected', { range: formatRangeText(locale, field, bounds) });
      return (
        <span className="inline-flex items-start gap-1">
          <span className="pt-0.5">
            <StatusIcon status={status} />
          </span>
          <span>
            {t(`hint.${status}`, { range: formatRangeText(locale, field, bounds), tolerated: range.tolerated ? formatRangeText(locale, field, range.tolerated) : '' })}
            {status === 'above' && range.aboveTap ? `. ${t('tapWater')}` : null}
          </span>
        </span>
      );
    }
    const last = initial ? undefined : latestOf(readings, field);
    if (last) {
      const text = `${formatReading(locale, field, last.value)}, ${formatRelativeDays(daysFrom(last.at, now), locale)}`;
      return (
        <button
          type="button"
          aria-label={t('reuse', { metric: fieldLabel(field, kind, profile), value: text })}
          onClick={() => set(field, toDraft(locale, last.value))}
          className="inline-flex min-h-11 w-full items-center gap-1.5 rounded-control text-left text-accent-text hover:underline"
        >
          <CopyCheck size={14} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
          {text}
        </button>
      );
    }
    const bounds = range && boundsAt(range, at);
    return bounds ? t('expected', { range: formatRangeText(locale, field, bounds) }) : undefined;
  };

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="grid gap-5">
      <div className="grid grid-cols-2 items-start gap-x-3 gap-y-3 sm:grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] sm:gap-x-4">
        {shown.map((field) => {
          const { unit } = METRICS[field];
          return (
            <Field
              key={field}
              hint={hintFor(field)}
              error={errors[field]}
              label={
                <>
                  {fieldLabel(field, kind, profile)}
                  {unit ? <span className="sr-only"> ({unit})</span> : null}
                </>
              }
            >
              {(control) => (
                <span className="relative block">
                  <input
                    {...control}
                    name={field}
                    type="text"
                    inputMode="decimal"
                    enterKeyHint="next"
                    onKeyDown={nextOnEnter}
                    autoComplete="off"
                    maxLength={8}
                    value={draft[field]}
                    onChange={(e) => set(field, e.target.value)}
                    className={cx('w-full font-mono', unit && 'pr-14')}
                  />
                  {unit ? (
                    <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-ui text-ink-2">
                      {unit}
                    </span>
                  ) : null}
                </span>
              )}
            </Field>
          );
        })}
      </div>

      {hidden.length > 0 ? (
        <Button variant="quiet" size="sm" className="-mt-2 justify-self-start" onClick={() => setShowMore(true)} iconStart={<ChevronDown size={16} strokeWidth={1.75} />}>
          {t('moreFields')}
        </Button>
      ) : null}

      {holdsWater(kind) || initial?.waterChangePercent != null ? (
        <fieldset className="m-0 grid w-full max-w-md min-w-0 gap-1.5 border-0 p-0">
          <legend className="mb-1.5 p-0 text-ui font-medium text-ink">{t('fields.waterChangePercent')}</legend>
          <div className="grid grid-cols-[repeat(4,minmax(0,1fr))_minmax(5rem,1.3fr)] gap-2">
            {WATER_CHANGES.map((percent) => {
              const pressed = draft.waterChangePercent.trim() === String(percent);
              return (
                <button
                  key={percent}
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => set('waterChangePercent', pressed ? '' : String(percent))}
                  className={cx(
                    'min-h-11 rounded-control border font-mono text-ui transition-colors',
                    pressed ? 'border-accent bg-accent text-on-accent' : 'border-line-field bg-surface text-ink hover:bg-sunken',
                  )}
                >
                  {formatReading(locale, 'waterChangePercent', percent)}
                </button>
              );
            })}
            <span className="relative block">
              <input
                name="waterChangePercent"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={3}
                aria-label={t('waterChangeOther')}
                aria-invalid={errors.waterChangePercent ? true : undefined}
                aria-describedby={errors.waterChangePercent ? `${waterId}-error` : undefined}
                value={draft.waterChangePercent}
                onChange={(e) => set('waterChangePercent', e.target.value)}
                className="w-full pr-8 font-mono"
              />
              <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-ui text-ink-2">
                %
              </span>
            </span>
          </div>
          {lastWaterChange ? (
            <p className="m-0 text-meta text-ink-2">
              {t('lastWaterChange', {
                when: formatRelativeDays(daysFrom(lastWaterChange.at, now), locale),
                value: formatReading(locale, 'waterChangePercent', lastWaterChange.value),
              })}
            </p>
          ) : null}
          {errors.waterChangePercent ? (
            <p id={`${waterId}-error`} className="m-0 text-meta font-medium text-danger">
              {errors.waterChangePercent}
            </p>
          ) : null}
        </fieldset>
      ) : null}

      {showDate ? (
        <Field label={t('takenAt')} error={errors.takenAt}>
          <input
            type="datetime-local"
            name="takenAt"
            className="w-full font-mono"
            value={takenAt ?? toLocalInput(now)}
            max={toLocalInput(now)}
            onChange={(e) => {
              setTakenAt(e.target.value);
              setErrors((all) => ({ ...all, takenAt: undefined }));
            }}
          />
        </Field>
      ) : null}
      {showNotes ? (
        <Field label={t('notes')}>
          <textarea rows={2} maxLength={NOTES_MAX} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full" />
        </Field>
      ) : null}
      {!showDate || !showNotes ? (
        <div className="-my-2 -ml-3 flex flex-wrap gap-x-1">
          {!showDate ? (
            <Button variant="quiet" size="sm" onClick={() => setShowDate(true)} iconStart={<Clock size={16} strokeWidth={1.75} />}>
              {t('changeDate')}
            </Button>
          ) : null}
          {!showNotes ? (
            <Button variant="quiet" size="sm" onClick={() => setShowNotes(true)} iconStart={<NotebookPen size={16} strokeWidth={1.75} />}>
              {t('addNotes')}
            </Button>
          ) : null}
        </div>
      ) : null}

      {errors.form || error ? (
        <p role="alert" className="m-0 text-ui font-medium text-danger">
          {errors.form ?? error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={submitting} className={initial ? undefined : 'w-full sm:w-auto'}>
          {initial ? common('save') : t('submit')}
        </Button>
        {onCancel ? (
          <Button variant="secondary" onClick={onCancel} disabled={submitting}>
            {common('cancel')}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
