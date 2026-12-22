'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { api, ApiError, type Medication, type Vaccination, type VetAppointment } from '@/lib/api';
import type { AgendaItem } from '@/lib/agenda';
import { errorKey } from '@/lib/api-errors';
import { animalDetailPath } from '@/lib/platform';
import { draftFromRoutine, newRoutineDraft, routineDraftError, routineSchedule, type RoutineDraft, type RoutineSource } from '@/lib/routines';
import { LocalTimeError, shiftDay, zonedInput, zonedInstant } from '@/lib/zoned-time';
import { Alert, Button, Field, Modal, Skeleton, SkeletonGroup, buttonClasses, cx } from '@/components/ui';
import { RoutineFields } from './RoutineFields';

export type CareFormKind = 'routine' | 'vet_appointment' | 'medication' | 'vaccination';
const KINDS: CareFormKind[] = ['routine', 'vet_appointment', 'medication', 'vaccination'];

export interface CareFormRequest {
  /** Soin à modifier ; absent : ajout. */
  item?: AgendaItem;
  kind?: CareFormKind;
  animalId?: string;
  /** Jour proposé (vue Mois). */
  day?: string;
  /** Motif proposé pour un rendez-vous (rappel de vaccin à prendre). */
  reason?: string;
}

export interface SavedCare {
  kind: CareFormKind;
  id: string;
  title: string;
  /** Jour concerné, quand le formulaire le connaît (tout sauf une routine qui revient). */
  day?: string;
  /** Instant d'un rendez-vous. */
  at?: string;
  action: 'created' | 'updated' | 'deleted';
}

interface Props {
  request: CareFormRequest;
  token: string;
  animals: { id: string; name: string }[];
  today: string;
  timeZone: string;
  onClose: () => void;
  onSaved: (saved: SavedCare) => void;
}

interface Values {
  title: string;
  date: string;
  time: string;
  reason: string;
  location: string;
  dose: string;
  unit: string;
  frequency: Medication['frequency'];
  interval: string;
  endDate: string;
  nextDueDate: string;
}

type Source =
  | { kind: 'routine'; value: RoutineSource }
  | { kind: 'vet_appointment'; value: VetAppointment }
  | { kind: 'medication'; value: Medication }
  | { kind: 'vaccination'; value: Vaccination };

const MEDICATION_FREQUENCIES: Medication['frequency'][] = ['daily', 'weekly', 'every_x_hours'];
const day10 = (value: string | null | undefined) => value?.slice(0, 10) ?? '';

async function loadSource(kind: CareFormKind, animalId: string, id: string, token: string, locale: string): Promise<Source | null> {
  const find = <T extends { id?: string }>(list: unknown) => (Array.isArray(list) ? (list as T[]).find((entry) => entry.id === id) : undefined);
  switch (kind) {
    case 'routine': {
      const value = find<RoutineSource>(await api.getAnimalRoutines(animalId, token, locale));
      return value ? { kind, value } : null;
    }
    case 'vet_appointment': {
      const value = find<VetAppointment>(await api.getVetAppointments(animalId, token));
      return value ? { kind, value } : null;
    }
    case 'medication': {
      const value = find<Medication>(await api.getMedications(animalId, token));
      return value ? { kind, value } : null;
    }
    default: {
      const value = find<Vaccination>(await api.getVaccinations(animalId, token));
      return value ? { kind: 'vaccination', value } : null;
    }
  }
}

/** Ajouter ou modifier un soin sans quitter l'agenda. Les heures sont celles du compte. */
export function CareFormDialog({ request, token, animals, today, timeZone, onClose, onSaved }: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const ids = useId();
  const { item } = request;
  const editing = Boolean(item);
  const firstDay = request.day ?? today;

  const firstKind = item ? (item.type as CareFormKind) : (request.kind ?? 'routine');
  const [kind, setKind] = useState<CareFormKind>(firstKind);
  const [animalId, setAnimalId] = useState(item?.animalId ?? request.animalId ?? animals[0]?.id ?? '');
  const [draft, setDraft] = useState<RoutineDraft>(() =>
    newRoutineDraft(firstDay, { frequency: request.day ? 'once' : 'daily', startDate: firstDay > today ? firstDay : '' }),
  );
  /** Un jour à venir est celui du prochain rappel d'un vaccin, jamais celui d'une injection. */
  const datesFor = (option: CareFormKind, { date, nextDueDate }: Pick<Values, 'date' | 'nextDueDate'>) => {
    if (option === 'vaccination') return date > today ? { date: '', nextDueDate: nextDueDate || date } : {};
    return !date && request.day ? { date: request.day } : {};
  };
  const [values, setValues] = useState<Values>(() => {
    const date = firstKind === 'vet_appointment' && !request.day ? '' : firstDay;
    return {
      title: '',
      date,
      time: '',
      reason: request.reason ?? '',
      location: '',
      dose: '',
      unit: '',
      frequency: 'daily',
      interval: '8',
      endDate: '',
      nextDueDate: '',
      ...datesFor(firstKind, { date, nextDueDate: '' }),
    };
  });
  const [source, setSource] = useState<Source | null>(null);
  const [loading, setLoading] = useState(editing);
  const [missing, setMissing] = useState(false);
  const [unread, setUnread] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [errors, setErrors] = useState<Partial<Record<keyof Values, string>>>({});
  const [checked, setChecked] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  const set = (patch: Partial<Values>) => {
    setValues((previous) => ({ ...previous, ...patch }));
    setErrors((previous) => {
      const next = { ...previous };
      for (const key of Object.keys(patch)) delete next[key as keyof Values];
      return next;
    });
  };

  useEffect(() => {
    if (!item?.animalId) return;
    let cancelled = false;
    loadSource(item.type as CareFormKind, item.animalId, item.sourceId, token, locale)
      .then((found) => {
        if (cancelled) return;
        setSource(found);
        setMissing(!found);
        if (found?.kind === 'routine') setDraft(draftFromRoutine(found.value, item.day));
        else if (found) {
          const value = found.value;
          const at = found.kind === 'vet_appointment' ? zonedInput(found.value.date, timeZone) : '';
          setValues((previous) => ({
            ...previous,
            title: 'vetName' in value && found.kind === 'vet_appointment' ? found.value.vetName : 'name' in value ? value.name : '',
            ...(found.kind === 'vet_appointment'
              ? { date: at.slice(0, 10), time: at.slice(11), reason: found.value.reason ?? '', location: found.value.location ?? '' }
              : {}),
            ...(found.kind === 'medication'
              ? {
                  dose: found.value.dose,
                  unit: found.value.unit ?? '',
                  frequency: found.value.frequency,
                  date: day10(found.value.startDate),
                  endDate: day10(found.value.endDate),
                }
              : {}),
            ...(found.kind === 'vaccination' ? { date: day10(found.value.date), nextDueDate: day10(found.value.nextDueDate) } : {}),
          }));
        }
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) setMissing(true);
        else setUnread(errorKey(err));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item, token, locale, timeZone, attempt]);

  const retry = () => {
    setUnread(null);
    setLoading(true);
    setAttempt((n) => n + 1);
  };

  /** Champs à revoir, avec leur message ; vide : prêt à envoyer. */
  const validate = (): Partial<Record<keyof Values, string>> => {
    const next: Partial<Record<keyof Values, string>> = {};
    const required = t('care.form.errors.required');
    if (kind === 'routine') return next;
    if (!values.title.trim()) next.title = required;
    if (!values.date) next.date = required;
    if (kind === 'vet_appointment') {
      if (!values.time) next.time = required;
    } else if (kind === 'medication') {
      if (!values.dose.trim()) next.dose = required;
      if (values.endDate && values.endDate < values.date) next.endDate = t('care.form.errors.endDate');
      if (!editing && values.frequency === 'every_x_hours' && !/^([1-9]|1\d|2[0-4])$/.test(values.interval.trim())) {
        next.interval = t('care.form.errors.intervalHours');
      }
    } else {
      if (values.date > today) next.date = t('care.form.errors.futureInjection');
      if (values.nextDueDate && values.nextDueDate <= values.date) next.nextDueDate = t('care.form.errors.nextDueDate');
    }
    return next;
  };

  const save = async (): Promise<SavedCare> => {
    const title = values.title.trim();
    const text = (value: string) => (value.trim() ? value.trim() : editing ? null : undefined);
    const action = editing ? 'updated' : 'created';
    const idOf = (result: unknown) => source?.value.id ?? (result as { id?: string } | null)?.id ?? '';

    if (kind === 'routine') {
      const original = source?.kind === 'routine' ? source.value : undefined;
      const data = {
        name: draft.name.trim() || (editing ? null : undefined),
        type: draft.type,
        frequency: draft.frequency,
        schedule: routineSchedule(draft, original),
      };
      const result = original?.id
        ? await api.updateRoutine(animalId, original.id, data, token)
        : await api.createRoutine(animalId, { ...data, active: true }, token);
      return {
        kind,
        id: idOf(result),
        title: draft.name.trim() || (result as { name?: string } | null)?.name || '',
        ...(draft.frequency === 'once' ? { day: draft.date } : {}),
        action,
      };
    }
    if (kind === 'vet_appointment') {
      const original = source?.kind === 'vet_appointment' ? source.value : undefined;
      const wall = `${values.date}T${values.time}`;
      // Heure doublée à l'automne : un rendez-vous dont l'heure n'a pas bougé garde son instant.
      const at = original && zonedInput(original.date, timeZone) === wall ? original.date : zonedInstant(wall, timeZone);
      const data = { vetName: title, date: at, reason: text(values.reason), location: text(values.location) };
      const result = original
        ? await api.updateVetAppointment(animalId, original.id, data, token)
        : await api.createVetAppointment(animalId, { ...data, reminderDays: [7, 1] }, token);
      return { kind, id: idOf(result), title, day: values.date, at, action };
    }
    if (kind === 'medication') {
      const data = {
        name: title,
        dose: values.dose.trim(),
        unit: text(values.unit),
        startDate: values.date,
        endDate: values.endDate || (editing ? null : undefined),
      };
      const result = source
        ? await api.updateMedication(animalId, source.value.id ?? '', data, token)
        : await api.createMedication(
            animalId,
            {
              ...data,
              frequency: values.frequency,
              ...(values.frequency === 'every_x_hours' ? { intervalHours: Number(values.interval) } : {}),
            },
            token,
          );
      return { kind, id: idOf(result), title, action };
    }
    const data = { name: title, date: values.date, nextDueDate: values.nextDueDate || (editing ? null : undefined) };
    const result = source
      ? await api.updateVaccination(animalId, source.value.id ?? '', data, token)
      : await api.createVaccination(animalId, data, token);
    return { kind, id: idOf(result), title, ...(values.nextDueDate ? { day: values.nextDueDate } : {}), action };
  };

  const draftError = checked && kind === 'routine' ? routineDraftError(draft) : null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || loading) return;
    const invalid = validate();
    setErrors(invalid);
    setChecked(true);
    setFailure(null);
    if (Object.keys(invalid).length > 0 || (kind === 'routine' && routineDraftError(draft))) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [aria-describedby$="-days-error"] input')?.focus());
      return;
    }
    setBusy(true);
    try {
      onSaved(await save());
    } catch (err) {
      if (err instanceof LocalTimeError) {
        setErrors({ time: t(err.reason === 'skipped' ? 'care.form.errors.skippedTime' : 'care.form.errors.time') });
      } else {
        setFailure(t(errorKey(err, { fallback: 'care.form.errors.failed' })));
      }
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!item?.animalId) return;
    setBusy(true);
    setFailure(null);
    try {
      if (kind === 'routine') await api.deleteRoutine(item.animalId, item.sourceId, token);
      else await api.deleteVetAppointment(item.animalId, item.sourceId, token);
      onSaved({ kind, id: item.sourceId, title: item.title, action: 'deleted' });
    } catch (err) {
      setFailure(t(errorKey(err, { fallback: 'care.form.errors.failed' })));
      setBusy(false);
    }
  };

  const row = 'grid items-start gap-4 sm:grid-cols-2 *:min-w-0';
  const dateField = (label: string, hint?: string) => (
    <Field label={label} hint={hint} required error={errors.date} id={`${ids}-date`}>
      <input type="date" className="font-mono" value={values.date} onChange={(e) => set({ date: e.target.value })} />
    </Field>
  );

  return (
    <Modal
      open
      onClose={onClose}
      title={t(editing ? 'care.form.editTitle' : 'care.form.addTitle')}
      dismissible={!busy}
      closeOnOverlayClick={false}
    >
      {loading ? (
        <SkeletonGroup label={t('common.loading')} className="grid gap-4">
          <Skeleton height={44} />
          <Skeleton height={44} />
          <Skeleton height={44} width="60%" />
        </SkeletonGroup>
      ) : unread ? (
        <Alert
          severity="urgent"
          title={t(unread)}
          action={
            <Button size="sm" variant="secondary" className="min-h-11" onClick={retry}>
              {t('common.retry')}
            </Button>
          }
        />
      ) : missing && item ? (
        <Alert
          severity="warning"
          title={t('care.form.missing')}
          action={
            item.animalId ? (
              <Link href={animalDetailPath(item.animalId)} className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'min-h-11' })}>
                {t('today.openSheet', { name: item.animalName ?? '' })}
              </Link>
            ) : undefined
          }
        />
      ) : (
        <form ref={form} onSubmit={(event) => void submit(event)} noValidate className="grid gap-4">
          {!editing ? (
            <fieldset className="m-0 min-w-0 border-0 p-0">
              <legend className="mb-1.5 p-0 text-ui font-medium text-ink">{t('care.form.kind')}</legend>
              <div className="grid grid-cols-2 gap-2">
                {KINDS.map((option) => (
                  <label
                    key={option}
                    className={cx(
                      'relative flex min-h-11 cursor-pointer items-center rounded-control border px-3 py-1.5 text-ui font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus',
                      kind === option ? 'border-accent bg-accent-soft text-ink shadow-[inset_0_0_0_1px_var(--accent)]' : 'border-line-field bg-surface text-ink hover:bg-sunken',
                    )}
                  >
                    <input
                      type="radio"
                      name={`${ids}-kind`}
                      value={option}
                      checked={kind === option}
                      onChange={() => {
                        setKind(option);
                        setValues((previous) => ({ ...previous, ...datesFor(option, previous) }));
                        setErrors({});
                        setChecked(false);
                        setFailure(null);
                      }}
                      className="absolute inset-0 size-full cursor-pointer opacity-0"
                    />
                    <span className="min-w-0 hyphens-auto wrap-anywhere">{t(`care.form.kinds.${option}`)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}

          {editing || animals.length > 1 ? (
            <Field label={t('agenda.animalFilter')} id={`${ids}-animal`}>
              <select value={animalId} disabled={editing} onChange={(e) => setAnimalId(e.target.value)}>
                {(animals.some((a) => a.id === animalId) ? animals : [{ id: animalId, name: item?.animalName ?? '' }, ...animals]).map((animal) => (
                  <option key={animal.id} value={animal.id}>
                    {animal.name}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}

          {kind === 'routine' ? (
            <RoutineFields draft={draft} onChange={(patch) => setDraft((previous) => ({ ...previous, ...patch }))} error={draftError} idPrefix={ids} />
          ) : null}

          {kind === 'vet_appointment' ? (
            <>
              <Field label={t('care.form.vetName')} required error={errors.title} id={`${ids}-title`}>
                <input type="text" value={values.title} onChange={(e) => set({ title: e.target.value })} autoComplete="off" maxLength={100} />
              </Field>
              <div className={row}>
                {dateField(t('notifications.date'))}
                <Field label={t('notifications.time')} required error={errors.time} id={`${ids}-time`}>
                  <input type="time" className="font-mono" value={values.time} onChange={(e) => set({ time: e.target.value })} />
                </Field>
              </div>
              <div className={row}>
                <Field label={t('care.form.reason')} id={`${ids}-reason`}>
                  <input type="text" value={values.reason} onChange={(e) => set({ reason: e.target.value })} autoComplete="off" maxLength={200} />
                </Field>
                <Field label={t('care.form.location')} id={`${ids}-location`}>
                  <input type="text" value={values.location} onChange={(e) => set({ location: e.target.value })} autoComplete="off" maxLength={200} />
                </Field>
              </div>
              {!editing ? <p className="m-0 text-meta text-ink-2">{t('care.form.appointmentHint')}</p> : null}
            </>
          ) : null}

          {kind === 'medication' ? (
            <>
              <Field label={t('care.form.medicationName')} required error={errors.title} id={`${ids}-title`}>
                <input type="text" value={values.title} onChange={(e) => set({ title: e.target.value })} autoComplete="off" maxLength={100} />
              </Field>
              <div className="grid grid-cols-2 items-start gap-4 *:min-w-0">
                <Field label={t('animals.medications.dose')} required error={errors.dose} id={`${ids}-dose`}>
                  <input type="text" className="font-mono" value={values.dose} onChange={(e) => set({ dose: e.target.value })} autoComplete="off" maxLength={50} />
                </Field>
                <Field label={t('animals.medications.unit')} id={`${ids}-unit`}>
                  <input
                    type="text"
                    value={values.unit}
                    onChange={(e) => set({ unit: e.target.value })}
                    placeholder={t('animals.medicationUnitPlaceholder')}
                    autoComplete="off"
                    maxLength={20}
                  />
                </Field>
              </div>
              {!editing ? (
                <div className={row}>
                  <Field label={t('animals.medications.frequency')} id={`${ids}-frequency`}>
                    <select value={values.frequency} onChange={(e) => set({ frequency: e.target.value as Medication['frequency'] })}>
                      {MEDICATION_FREQUENCIES.map((value) => (
                        <option key={value} value={value}>
                          {t(`care.form.medicationFrequencies.${value}`)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {values.frequency === 'every_x_hours' ? (
                    <Field label={t('animals.sheet.everyHours')} hint={t('notifications.intervalHint')} required error={errors.interval} id={`${ids}-interval`}>
                      <input type="text" inputMode="numeric" className="font-mono" maxLength={2} value={values.interval} onChange={(e) => set({ interval: e.target.value })} />
                    </Field>
                  ) : null}
                </div>
              ) : null}
              <div className={row}>
                {dateField(t('care.form.medicationStart'))}
                <Field label={t('care.form.medicationEnd')} hint={t('care.form.medicationEndHint')} error={errors.endDate} id={`${ids}-end`}>
                  <input type="date" className="font-mono" min={values.date || undefined} value={values.endDate} onChange={(e) => set({ endDate: e.target.value })} />
                </Field>
              </div>
              <p className="m-0 text-meta text-ink-2">{t('care.form.medicationHint')}</p>
            </>
          ) : null}

          {kind === 'vaccination' ? (
            <>
              <Field label={t('care.form.vaccineName')} required error={errors.title} id={`${ids}-title`}>
                <input type="text" value={values.title} onChange={(e) => set({ title: e.target.value })} autoComplete="off" maxLength={100} />
              </Field>
              <div className={row}>
                {dateField(t('care.form.injectionDate'))}
                <Field label={t('care.form.nextDueDate')} error={errors.nextDueDate} id={`${ids}-next`}>
                  <input
                    type="date"
                    className="font-mono"
                    min={values.date ? shiftDay(values.date, 1) : undefined}
                    value={values.nextDueDate}
                    onChange={(e) => set({ nextDueDate: e.target.value })}
                  />
                </Field>
              </div>
            </>
          ) : null}

          {editing && kind === 'routine' ? <p className="m-0 text-meta text-ink-2">{t('care.form.editAll')}</p> : null}

          {failure ? <Alert severity="urgent" title={failure} /> : null}

          {confirmDelete ? (
            <div role="group" aria-labelledby={`${ids}-delete`} className="grid gap-3 rounded-control bg-warn-soft p-4 shadow-[inset_3px_0_0_var(--warn)]">
              <p id={`${ids}-delete`} className="m-0 text-ui font-medium text-ink">
                {t(`care.form.deleteConfirm.${kind === 'routine' ? 'routine' : 'vet_appointment'}`)}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="danger" className="min-h-11" loading={busy} onClick={() => void remove()}>
                  {t('common.delete')}
                </Button>
                <Button size="sm" variant="quiet" className="min-h-11" disabled={busy} onClick={() => setConfirmDelete(false)}>
                  {t('common.cancel')}
                </Button>
              </div>
            </div>
          ) : (
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
              {editing && (kind === 'routine' || kind === 'vet_appointment') ? (
                <Button variant="quiet" className="mr-auto text-danger" disabled={busy} onClick={() => setConfirmDelete(true)}>
                  {t('common.delete')}
                </Button>
              ) : null}
              {/* Sur téléphone, « Supprimer » prend la place : la croix de la fenêtre suffit pour renoncer. */}
              <Button variant="quiet" className={editing ? 'max-sm:hidden' : undefined} disabled={busy} onClick={onClose}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" loading={busy} disabled={!animalId}>
                {t('common.save')}
              </Button>
            </div>
          )}
        </form>
      )}
    </Modal>
  );
}
