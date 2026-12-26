'use client';

import { useTranslations } from 'next-intl';
import { Pencil, Trash2 } from 'lucide-react';
import { api, type Animal } from '@/lib/api';
import { sortByDateDesc } from '@/lib/carnet';
import { dayKey, localDayKey } from '@/lib/dates';
import { Field, cx } from '@/components/ui';
import ClinicalSource from './ClinicalSource';
import RecordSection from './RecordSection';
import { ConfirmDelete, FormDialog, Mono, RecordItem, RecordMenu } from './parts';
import { DATE_ERROR_KEYS, checkDate, optionalText } from './formValues';
import { useFormatters } from './useFormatters';
import type { HealthRecord } from './types';
import { useCreateRequest, useRecordForm, useRemoval, type Notify } from './useRecordForm';
import type { Records } from './useRecords';

/**
 * Types proposés à la saisie. « Vaccin » n'en fait plus partie : une injection se note dans
 * Vaccinations, où son rappel est suivi. Les anciennes entrées de ce type restent lisibles.
 */
const RECORD_TYPES = ['medical_history', 'surgery', 'specific_food', 'analysis', 'document'] as const;
const LEGACY_VACCINE = 'vaccine';

interface Values {
  type: string;
  title: string;
  date: string;
  notes: string;
}

const blank = (): Values => ({ type: 'medical_history', title: '', date: localDayKey(new Date()), notes: '' });
const valuesOf = (r: HealthRecord): Values => ({ type: r.type, title: r.title, date: dayKey(r.date) ?? '', notes: r.notes ?? '' });

interface Props {
  animal: Animal;
  token: string | null;
  records: Records<HealthRecord>;
  now: Date;
  notify: Notify;
  readOnly?: boolean;
  createRequest?: number;
}

export default function HealthRecordsSection({ animal, token, records, now, notify, readOnly = false, createRequest = 0 }: Props) {
  const t = useTranslations();
  const { formatDate } = useFormatters();
  const today = localDayKey(now);
  const { reload } = records;
  const form = useRecordForm<Values>({ blank, reload, notify });
  const removal = useRemoval({ remove: (id) => api.deleteAnimalHealthRecord(animal.id, id, token ?? ''), reload, notify });
  useCreateRequest(createRequest, () => form.create());
  const { values, set } = form;

  const typeName = (type: string): string =>
    ([...RECORD_TYPES, LEGACY_VACCINE] as string[]).includes(type) ? t(`animals.healthRecordTypes.${type}`) : type;
  const types: string[] = (RECORD_TYPES as readonly string[]).includes(values.type) ? [...RECORD_TYPES] : [...RECORD_TYPES, values.type];

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token) return;
    const date = checkDate(values.date, { required: true, past: true, today });
    const valid = form.validate({
      title: values.title.trim() ? undefined : t('animals.healthRecordTitleRequired'),
      date: date ? t(DATE_ERROR_KEYS[date]) : undefined,
    });
    if (!valid) return;
    const { id } = form;
    const base = { type: values.type, title: values.title.trim(), date: values.date };
    await form.save(() =>
      id
        ? api.updateAnimalHealthRecord(animal.id, id, { ...base, notes: optionalText(values.notes, true) }, token)
        : api.createAnimalHealthRecord(animal.id, { ...base, notes: values.notes.trim() || undefined }, token),
    );
  };

  return (
    <>
      <RecordSection
        id="sante"
        title={t('animals.sheet.healthTitle')}
        records={records}
        sorted={sortByDateDesc(records.items, (r) => r.date)}
        renderItem={(record) => (
          <RecordItem
            key={record.id}
            eyebrow={typeName(record.type)}
            title={record.title}
            meta={<><Mono>{formatDate(record.date)}</Mono><ClinicalSource record={record} /></>}
            notes={record.notes}
            actions={
              readOnly ? null : (
                <RecordMenu
                  subject={record.title}
                  actions={[
                    { key: 'edit', label: t('common.edit'), icon: Pencil, onSelect: () => form.edit(record.id, valuesOf(record)) },
                    { key: 'delete', label: t('common.delete'), icon: Trash2, tone: 'danger', onSelect: () => removal.ask(record.id, record.title) },
                  ]}
                />
              )
            }
          />
        )}
        addLabel={t('animals.healthRecordAdd')}
        onAdd={() => form.create()}
        emptyText={t('animals.sheet.healthBenefit')}
        readOnly={readOnly}
      />

      <FormDialog
        open={form.open}
        title={form.editing ? t('animals.healthRecordEdit') : t('animals.healthRecordAdd')}
        description={form.editing ? undefined : t('animals.healthRecordFormIntro')}
        onClose={form.close}
        onSubmit={handleSave}
        submitting={form.submitting}
        error={form.error}
        ownErrors
      >
        {records.items.some((r) => r.id === form.id && r.professionalVerifiedAt) ? <p role="status" className="m-0 text-ui text-ink-2">{t('vaccinationVisit.editLosesVerification')}</p> : null}
        <fieldset className="m-0 grid min-w-0 gap-2 border-0 p-0">
          <legend className="mb-1 p-0 text-ui font-medium text-ink">{t('animals.healthRecordType')}</legend>
          {types.map((type) => (
            <label
              key={type}
              className={cx(
                'flex min-h-11 cursor-pointer items-center gap-3 rounded-control border px-3 py-2 text-ui transition-colors',
                values.type === type ? 'border-accent bg-accent-soft text-ink' : 'border-line-field text-ink hover:bg-sunken',
              )}
            >
              <input type="radio" name="health-type" value={type} checked={values.type === type} onChange={() => set({ type })} className="size-4 shrink-0" />
              {typeName(type)}
            </label>
          ))}
        </fieldset>
        <Field label={t('animals.healthRecordTitle')} hint={t('animals.healthRecordTitleHelp')} required error={form.errors.title} id="health-title">
          <input type="text" value={values.title} onChange={(e) => set({ title: e.target.value })} autoComplete="off" maxLength={200} />
        </Field>
        <Field label={t('animals.healthRecordDate')} required error={form.errors.date} id="health-date">
          <input type="date" className="font-mono" value={values.date} max={today} onChange={(e) => set({ date: e.target.value })} />
        </Field>
        <Field label={t('animals.healthRecordNotes')} hint={t('animals.healthRecordNotesHelp')} id="health-notes">
          <textarea value={values.notes} onChange={(e) => set({ notes: e.target.value })} rows={3} maxLength={5000} />
        </Field>
      </FormDialog>

      <ConfirmDelete {...removal.dialog} />
    </>
  );
}
