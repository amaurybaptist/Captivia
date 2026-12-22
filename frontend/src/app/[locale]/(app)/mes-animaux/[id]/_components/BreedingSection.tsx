'use client';

import { useTranslations } from 'next-intl';
import { Pencil, Trash2 } from 'lucide-react';
import { api, type Animal, type BreedingEventType, type BreedingRecord } from '@/lib/api';
import { COUNTED_EVENTS, breedingCounted, breedingEventKey, breedingEventsFor } from '@/lib/breeding';
import { sortByDateDesc } from '@/lib/carnet';
import { dayKey, localDayKey } from '@/lib/dates';
import { Badge, Field } from '@/components/ui';
import type { AnimalClass } from '@/lib/animal-class';
import RecordSection from './RecordSection';
import { ConfirmDelete, FieldRow, FormDialog, Mono, RecordItem, RecordMenu } from './parts';
import { DATE_ERROR_KEYS, MAX_OFFSPRING_COUNT, checkDate, optionalText, parseOffspringCount } from './formValues';
import { useFormatters } from './useFormatters';
import { useCreateRequest, useRecordForm, useRemoval, type Notify } from './useRecordForm';
import type { Records } from './useRecords';

/** L'API exige le nombre pour ces deux événements. */
const COUNT_REQUIRED: BreedingEventType[] = ['birth', 'hatching'];

interface Values {
  eventType: BreedingEventType;
  date: string;
  partnerName: string;
  count: string;
  notes: string;
}

const valuesOf = (r: BreedingRecord): Values => ({
  eventType: r.eventType,
  date: dayKey(r.date) ?? '',
  partnerName: r.partnerName ?? '',
  count: r.offspringCount != null ? String(r.offspringCount) : '',
  notes: r.notes ?? '',
});

interface Props {
  animal: Animal;
  token: string | null;
  records: Records<BreedingRecord>;
  now: Date;
  notify: Notify;
  kind: AnimalClass;
  /** Sans Premium : lire et supprimer, pas ajouter ni modifier. */
  premium: boolean;
  readOnly?: boolean;
  createRequest?: number;
}

export default function BreedingSection({ animal, token, records, now, notify, kind, premium, readOnly = false, createRequest = 0 }: Props) {
  const t = useTranslations();
  const { formatDate } = useFormatters();
  const today = localDayKey(now);
  const { reload } = records;
  const events = breedingEventsFor(kind);
  const form = useRecordForm<Values>({
    blank: () => ({ eventType: events[0], date: localDayKey(new Date()), partnerName: '', count: '', notes: '' }),
    reload,
    notify,
    lockedKey: 'animals.breeding.premiumRequired',
  });
  const removal = useRemoval({ remove: (id) => api.deleteBreedingRecord(animal.id, id, token ?? ''), reload, notify });
  useCreateRequest(createRequest, () => form.create());
  const { values, set } = form;

  const eventLabel = (type: BreedingEventType): string => t(breedingEventKey(type, kind));
  const counted = COUNTED_EVENTS[values.eventType];
  const countRequired = COUNT_REQUIRED.includes(values.eventType);
  // Une entrée d'un type qui n'est pas proposé pour cette classe garde le sien.
  const options = events.includes(values.eventType) ? events : [values.eventType, ...events];

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token) return;
    const date = checkDate(values.date, { required: true, past: true, today });
    const empty = values.count.trim() === '';
    const count = counted ? parseOffspringCount(values.count) : null;
    const valid = form.validate({
      date: date ? t(DATE_ERROR_KEYS[date]) : undefined,
      count:
        counted && count === null && (!empty || countRequired)
          ? t(empty ? 'animals.breeding.countRequired' : 'animals.breeding.countInvalid', { max: MAX_OFFSPRING_COUNT })
          : undefined,
    });
    if (!valid) return;

    // En modification, un champ facultatif vidé est effacé (null) ; à la création, il est omis.
    const { editing, id } = form;
    const payload: Partial<BreedingRecord> = {
      eventType: values.eventType,
      date: values.date,
      partnerName: optionalText(values.partnerName, editing),
      offspringCount: count ?? (editing ? null : undefined),
      notes: optionalText(values.notes, editing),
    };
    await form.save(() => (id ? api.updateBreedingRecord(animal.id, id, payload, token) : api.createBreedingRecord(animal.id, payload, token)));
  };

  return (
    <>
      <RecordSection
        id="reproduction"
        title={t('animals.breeding.title')}
        records={records}
        sorted={sortByDateDesc(records.items, (r) => r.date)}
        renderItem={(r) => {
          return (
            <RecordItem
              key={r.id}
              title={eventLabel(r.eventType)}
              badges={r.offspringCount != null ? <Badge tone="accent">{t(`animals.breeding.counts.${breedingCounted(r.eventType)}`, { count: r.offspringCount })}</Badge> : null}
              meta={
                <>
                  <Mono>{formatDate(r.date)}</Mono>
                  {r.partnerName ? ` · ${t('animals.breeding.with', { name: r.partnerName })}` : null}
                </>
              }
              notes={r.notes}
              actions={
                readOnly ? null : (
                  <RecordMenu
                    subject={`${eventLabel(r.eventType)}, ${formatDate(r.date)}`}
                    actions={[
                      ...(premium ? [{ key: 'edit', label: t('common.edit'), icon: Pencil, onSelect: () => form.edit(r.id, valuesOf(r)) }] : []),
                      { key: 'delete', label: t('common.delete'), icon: Trash2, tone: 'danger' as const, onSelect: () => removal.ask(r.id, `${eventLabel(r.eventType)} (${formatDate(r.date)})`) },
                    ]}
                  />
                )
              }
            />
          );
        }}
        addLabel={t('animals.breeding.add')}
        onAdd={() => form.create()}
        emptyText={t(kind === 'mammal' ? 'animals.sheet.breedingBenefit' : 'animals.sheet.breedingBenefitEggs')}
        lockedText={t('animals.breeding.premiumRequired')}
        frozenText={premium ? undefined : t('animals.breeding.kept')}
        readOnly={readOnly}
      />

      <FormDialog
        open={form.open}
        title={form.editing ? t('animals.breeding.edit') : t('animals.breeding.add')}
        onClose={form.close}
        onSubmit={handleSave}
        submitting={form.submitting}
        error={form.error}
        ownErrors
      >
        <FieldRow>
          <Field label={t('animals.breeding.eventType')} required id="breeding-event-type">
            <select value={values.eventType} onChange={(e) => set({ eventType: e.target.value as BreedingEventType })}>
              {options.map((type) => (
                <option key={type} value={type}>
                  {eventLabel(type)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('animals.breeding.date')} required error={form.errors.date} id="breeding-date">
            <input type="date" className="font-mono" value={values.date} max={today} onChange={(e) => set({ date: e.target.value })} />
          </Field>
        </FieldRow>
        {counted ? (
          <Field label={t(`animals.breeding.countLabels.${counted}`)} required={countRequired} error={form.errors.count} id="breeding-offspring">
            <input type="text" inputMode="numeric" className="font-mono" value={values.count} onChange={(e) => set({ count: e.target.value })} autoComplete="off" maxLength={6} />
          </Field>
        ) : null}
        <Field label={t('animals.breeding.partnerName')} id="breeding-partner">
          <input type="text" value={values.partnerName} onChange={(e) => set({ partnerName: e.target.value })} placeholder={t('animals.breeding.partnerNamePlaceholder')} autoComplete="off" maxLength={100} />
        </Field>
        <Field label={t('animals.breeding.notes')} id="breeding-notes">
          <textarea value={values.notes} onChange={(e) => set({ notes: e.target.value })} rows={3} maxLength={1000} />
        </Field>
      </FormDialog>

      <ConfirmDelete {...removal.dialog} />
    </>
  );
}
