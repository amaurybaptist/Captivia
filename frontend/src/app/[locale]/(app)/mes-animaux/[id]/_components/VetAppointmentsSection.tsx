'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { CalendarClock, Check, Pencil, Trash2, X } from 'lucide-react';
import { api, type Animal, type VetAppointment } from '@/lib/api';
import { Badge, Field } from '@/components/ui';
import ClinicalSource from './ClinicalSource';
import RecordSection from './RecordSection';
import type { MenuAction } from './ActionMenu';
import { ConfirmDelete, FieldRow, FormDialog, Mono, RecordItem, RecordMenu } from './parts';
import { checkDate, optionalText } from './formValues';
import { useFormatters } from './useFormatters';
import { useCreateRequest, useDirectAction, useRecordForm, useRemoval, type Notify } from './useRecordForm';
import type { Records } from './useRecords';

/** Rappels du jour même proposés, en heures avant le rendez-vous (l'API accepte de 1 à 24). */
const REMINDER_HOURS = [1, 2, 3, 6, 12, 24];
const DEFAULT_REMINDER_DAYS = [7, 1];
/** Valeur du champ : l'API propose 2 heures par défaut. */
const DEFAULT_REMINDER_HOURS = '2';

interface Values {
  vetName: string;
  reason: string;
  date: string;
  location: string;
  notes: string;
  reminderDays: number[];
  /** Vide : pas de rappel le jour même. */
  reminderHours: string;
}

const blank = (): Values => ({
  vetName: '',
  reason: '',
  date: '',
  location: '',
  notes: '',
  reminderDays: DEFAULT_REMINDER_DAYS,
  reminderHours: DEFAULT_REMINDER_HOURS,
});

/** Instant de l'API → valeur d'un champ `datetime-local`, dans le fuseau de l'appareil. */
export function toLocalInput(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const valuesOf = (a: VetAppointment): Values => ({
  vetName: a.vetName,
  reason: a.reason ?? '',
  date: toLocalInput(a.date),
  location: a.location ?? '',
  notes: a.notes ?? '',
  reminderDays: a.reminderDays ?? [],
  reminderHours: a.reminderHours ? String(a.reminderHours) : '',
});

interface Props {
  animal: Animal;
  token: string | null;
  records: Records<VetAppointment>;
  now: Date;
  notify: Notify;
  readOnly?: boolean;
  createRequest?: number;
}

export default function VetAppointmentsSection({ animal, token, records, now, notify, readOnly = false, createRequest = 0 }: Props) {
  const t = useTranslations();
  const { formatDate, formatDateTime } = useFormatters();
  const { reload } = records;
  const form = useRecordForm<Values>({ blank, reload, notify });
  const report = useRecordForm<{ notes: string }>({ blank: () => ({ notes: '' }), reload, notify });
  const removal = useRemoval({ remove: (id) => api.deleteVetAppointment(animal.id, id, token ?? ''), reload, notify });
  const action = useDirectAction({ reload, notify });
  /** Date passée d'un rendez-vous « à venir » : à confirmer par un second envoi. */
  const [pastConfirmed, setPastConfirmed] = useState<string | null>(null);
  useCreateRequest(createRequest, () => form.create());
  const { values, set } = form;
  const nowMs = now.getTime();

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token) return;
    const at = new Date(values.date);
    const date = Number.isNaN(at.getTime()) ? (values.date ? 'invalid' : 'required') : checkDate(values.date.slice(0, 10), { required: true, today: '' });
    const valid = form.validate({
      vetName: values.vetName.trim() ? undefined : t('animals.vetAppointments.nameRequired'),
      date: date ? t(date === 'required' ? 'animals.vetAppointments.dateRequired' : 'animals.forms.dateInvalid') : undefined,
    });
    if (!valid) return;

    const { editing, id } = form;
    const original = records.items.find((a) => a.id === id);
    const unchanged = original && toLocalInput(original.date) === values.date;
    if (at.getTime() < Date.now() && !unchanged && pastConfirmed !== values.date) {
      setPastConfirmed(values.date);
      form.setError(t('animals.vetAppointments.confirmPast'));
      return;
    }

    const payload: Partial<VetAppointment> = {
      vetName: values.vetName.trim(),
      reason: optionalText(values.reason, editing),
      date: at.toISOString(),
      location: optionalText(values.location, editing),
      notes: optionalText(values.notes, editing),
      reminderDays: values.reminderDays,
      reminderHours: values.reminderHours ? Number(values.reminderHours) : null,
    };
    await form.save(() => (id ? api.updateVetAppointment(animal.id, id, payload, token) : api.createVetAppointment(animal.id, payload, token)));
  };

  const handleReport = async (event: React.FormEvent) => {
    event.preventDefault();
    const { id, values: written } = report;
    if (!token || !id) return;
    await report.save(
      () => api.updateVetAppointment(animal.id, id, { status: 'done', notes: optionalText(written.notes, true) }, token),
      t('animals.vetAppointments.markedDone'),
    );
  };

  const setStatus = (a: VetAppointment, status: VetAppointment['status'], message: string) =>
    action.run(a.id, () => api.updateVetAppointment(animal.id, a.id, { status }, token ?? ''), message);

  // À venir d'abord (le plus proche en tête), puis l'historique (le plus récent en tête).
  const time = (a: VetAppointment) => new Date(a.date).getTime();
  const isAhead = (a: VetAppointment) => !readOnly && a.status === 'scheduled' && time(a) >= nowMs;
  const sorted = [...records.items].sort((a, b) => {
    if (isAhead(a) !== isAhead(b)) return isAhead(a) ? -1 : 1;
    return isAhead(a) ? time(a) - time(b) : time(b) - time(a);
  });

  const statusBadge = (a: VetAppointment) => {
    // Animal archivé : une visite restée « prévue » n'attend plus rien.
    if (readOnly && a.status === 'scheduled') return null;
    // Rendez-vous prévu mais date passée : ni « à venir » ni « fait » tant qu'il n'est pas confirmé.
    if (a.status === 'scheduled' && time(a) < nowMs) {
      return (
        <Badge tone="warn" dot>
          {t('animals.vetAppointments.statusToConfirm')}
        </Badge>
      );
    }
    if (a.status === 'done') return <Badge tone="ok">{t('animals.vetAppointments.statusDone')}</Badge>;
    if (a.status === 'cancelled') return <Badge tone="neutral">{t('animals.vetAppointments.statusCancelled')}</Badge>;
    return (
      <Badge tone="info" dot>
        {t('animals.vetAppointments.statusScheduled')}
      </Badge>
    );
  };

  const actionsOf = (a: VetAppointment): MenuAction[] => [
    ...(a.status === 'scheduled'
      ? [{ key: 'done', label: t('animals.vetAppointments.markDone'), icon: Check, onSelect: () => report.edit(a.id, { notes: a.notes ?? '' }) }]
      : []),
    { key: 'edit', label: t('common.edit'), icon: Pencil, onSelect: () => form.edit(a.id, valuesOf(a)) },
    a.status === 'scheduled'
      ? { key: 'cancel', label: t('animals.vetAppointments.cancelVisit'), icon: X, onSelect: () => void setStatus(a, 'cancelled', t('animals.vetAppointments.cancelled')) }
      : { key: 'reopen', label: t('animals.vetAppointments.reopen'), icon: CalendarClock, onSelect: () => void setStatus(a, 'scheduled', t('animals.vetAppointments.reopened')) },
    { key: 'delete', label: t('common.delete'), icon: Trash2, tone: 'danger', onSelect: () => removal.ask(a.id, a.vetName) },
  ];

  return (
    <>
      <RecordSection
        id="rendez-vous"
        title={t('animals.sheet.visitsTitle')}
        records={records}
        sorted={sorted}
        renderItem={(a) => (
          <RecordItem
            key={a.id}
            muted={a.status === 'cancelled'}
            title={a.vetName}
            badges={statusBadge(a)}
            meta={
              <>
                <Mono>{a.visitSubmittedAt && a.status === 'done' ? formatDate(a.date) : formatDateTime(a.date)}</Mono>
                {a.reason ? ` · ${a.reason}` : null}
            <ClinicalSource record={a} />
                {a.location ? (
                  <>
                    <br />
                    {a.location}
                  </>
                ) : null}
              </>
            }
            notes={a.notes}
            actions={readOnly ? null : <RecordMenu subject={a.vetName} loading={action.busyId === a.id} actions={actionsOf(a)} />}
          />
        )}
        addLabel={t('animals.vetAppointments.add')}
        onAdd={() => form.create()}
        emptyText={t('animals.sheet.vetBenefit')}
        readOnly={readOnly}
      />

      <FormDialog
        open={form.open}
        title={form.editing ? t('animals.vetAppointments.edit') : t('animals.vetAppointments.add')}
        onClose={form.close}
        onSubmit={handleSave}
        submitting={form.submitting}
        error={form.error}
        ownErrors
      >
        {records.items.some((r) => r.id === form.id && r.professionalVerifiedAt) ? <p role="status" className="m-0 text-ui text-ink-2">{t('vaccinationVisit.editLosesVerification')}</p> : null}
        <Field label={t('animals.vetAppointments.vetName')} required error={form.errors.vetName} id="vet-name">
          <input type="text" value={values.vetName} onChange={(e) => set({ vetName: e.target.value })} autoComplete="off" maxLength={100} />
        </Field>
        <FieldRow>
          <Field label={t('animals.vetAppointments.date')} required error={form.errors.date} id="vet-date">
            <input type="datetime-local" className="font-mono" value={values.date} onChange={(e) => set({ date: e.target.value })} />
          </Field>
          <Field label={t('animals.vetAppointments.reason')} id="vet-reason">
            <input type="text" value={values.reason} onChange={(e) => set({ reason: e.target.value })} autoComplete="off" maxLength={200} />
          </Field>
        </FieldRow>
        <Field label={t('animals.vetAppointments.location')} id="vet-location">
          <input type="text" value={values.location} onChange={(e) => set({ location: e.target.value })} autoComplete="off" maxLength={200} />
        </Field>
        <fieldset className="m-0 grid min-w-0 gap-2 border-0 p-0">
          <legend className="mb-1 p-0 text-ui font-medium text-ink">{t('animals.vetAppointments.reminders')}</legend>
          <div className="flex flex-wrap gap-x-6">
            {[...new Set([...DEFAULT_REMINDER_DAYS, ...values.reminderDays])]
              .sort((a, b) => b - a)
              .map((days) => (
                <label key={days} className="flex min-h-11 items-center gap-2 text-ui text-ink">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={values.reminderDays.includes(days)}
                    onChange={(e) => set({ reminderDays: e.target.checked ? [...values.reminderDays, days] : values.reminderDays.filter((d) => d !== days) })}
                  />
                  {t('animals.vetAppointments.daysBefore', { count: days })}
                </label>
              ))}
          </div>
          <Field label={t('animals.vetAppointments.sameDay')} id="vet-reminder-hours">
            <select value={values.reminderHours} onChange={(e) => set({ reminderHours: e.target.value })}>
              <option value="">{t('animals.vetAppointments.noSameDay')}</option>
              {[...new Set([...REMINDER_HOURS, ...(values.reminderHours ? [Number(values.reminderHours)] : [])])]
                .sort((a, b) => a - b)
                .map((hours) => (
                  <option key={hours} value={String(hours)}>
                    {t('animals.vetAppointments.hoursBefore', { count: hours })}
                  </option>
                ))}
            </select>
          </Field>
        </fieldset>
        <Field label={t('animals.vetAppointments.notes')} id="vet-notes">
          <textarea value={values.notes} onChange={(e) => set({ notes: e.target.value })} rows={3} maxLength={1000} />
        </Field>
      </FormDialog>

      <FormDialog
        open={report.open}
        title={t('animals.vetAppointments.reportTitle')}
        description={t('animals.vetAppointments.reportText')}
        onClose={report.close}
        onSubmit={handleReport}
        submitting={report.submitting}
        error={report.error}
        ownErrors
      >
        <Field label={t('animals.vetAppointments.report')} hint={t('animals.vetAppointments.reportHint')} id="vet-report">
          <textarea value={report.values.notes} onChange={(e) => report.set({ notes: e.target.value })} rows={5} maxLength={1000} />
        </Field>
      </FormDialog>

      <ConfirmDelete {...removal.dialog} />
    </>
  );
}
