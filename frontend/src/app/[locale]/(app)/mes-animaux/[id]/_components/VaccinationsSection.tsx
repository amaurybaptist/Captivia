'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Pencil, Syringe, Trash2 } from 'lucide-react';
import { api, type Animal, type Vaccination } from '@/lib/api';
import { currentBoosters, sortByDateDesc } from '@/lib/carnet';
import { dayKey, localDayKey } from '@/lib/dates';
import { VACCINE_SOON_DAYS, daysFrom, formatRelativeDays } from '@/lib/today';
import { readOwnerLabel } from '@/lib/vaccination-visit';
import { VaccineLabel } from '@/components/vaccination-visit/VaccineLabel';
import { Badge, Field } from '@/components/ui';
import RecordSection from './RecordSection';
import { ConfirmDelete, FieldRow, FormDialog, Mono, RecordItem, RecordMenu } from './parts';
import { DATE_ERROR_KEYS, checkDate, optionalText } from './formValues';
import { useFormatters } from './useFormatters';
import { useCreateRequest, useRecordForm, useRemoval, type Notify } from './useRecordForm';
import type { Records } from './useRecords';

interface Values {
  name: string;
  date: string;
  nextDueDate: string;
  batchNumber: string;
  vetName: string;
  notes: string;
  barcode: string;
  labelPhoto: string;
}

const blank = (): Values => ({ name: '', date: localDayKey(new Date()), nextDueDate: '', batchNumber: '', vetName: '', notes: '', barcode: '', labelPhoto: '' });

const valuesOf = (v: Vaccination): Values => ({
  name: v.name,
  date: dayKey(v.date) ?? '',
  nextDueDate: dayKey(v.nextDueDate) ?? '',
  batchNumber: v.batchNumber ?? '',
  vetName: v.vetName ?? '',
  notes: v.notes ?? '',
  barcode: v.barcode ?? '',
  labelPhoto: v.labelPhoto ?? '',
});

interface Props {
  animal: Animal;
  token: string | null;
  records: Records<Vaccination>;
  now: Date;
  notify: Notify;
  readOnly?: boolean;
  createRequest?: number;
  /** Vaccin dont on note le rappel fait, quand la demande vient d'une alerte. */
  renewName?: string | null;
}

export default function VaccinationsSection({ animal, token, records, now, notify, readOnly = false, createRequest = 0, renewName = null }: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const { formatDate } = useFormatters();
  const today = localDayKey(now);
  const { reload } = records;
  const form = useRecordForm<Values>({ blank, reload, notify });
  const removal = useRemoval({ remove: (id) => api.deleteVaccination(animal.id, id, token ?? ''), reload, notify });
  /** Rappel fait : même vaccin (son nom relie les injections), même praticien ; la date et la suite restent à dire. */
  const renew = (name: string) => {
    const last = currentBoosters(records.items).find((v) => v.name === name);
    form.create({ name, vetName: last?.vetName ?? '' });
  };
  useCreateRequest(createRequest, () => (renewName ? renew(renewName) : form.create()));
  const { values, set } = form;

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token) return;
    const date = checkDate(values.date, { required: true, past: true, today });
    const nextDue = checkDate(values.nextDueDate, { today });
    const valid = form.validate({
      name: values.name.trim() ? undefined : t('animals.vaccinations.nameRequired'),
      date: date ? t(DATE_ERROR_KEYS[date]) : undefined,
      nextDueDate: nextDue
        ? t(DATE_ERROR_KEYS[nextDue])
        : values.nextDueDate && values.nextDueDate < values.date
          ? t('animals.vaccinations.nextDueBeforeDate')
          : undefined,
    });
    if (!valid) return;

    // En modification, un champ vidé est effacé (null : rappel supprimé…) ; à la création, omis.
    const { editing, id } = form;
    const payload: Partial<Vaccination> = {
      name: values.name.trim(),
      date: values.date,
      nextDueDate: optionalText(values.nextDueDate, editing),
      batchNumber: optionalText(values.batchNumber, editing),
      vetName: optionalText(values.vetName, editing),
      notes: optionalText(values.notes, editing),
      barcode: optionalText(values.barcode, editing),
      labelPhoto: optionalText(values.labelPhoto, editing),
    };
    await form.save(() => (id ? api.updateVaccination(animal.id, id, payload, token) : api.createVaccination(animal.id, payload, token)));
  };

  // Seule la dernière injection d'un vaccin porte une échéance ; les précédentes sont de l'historique.
  const boosters = new Set(currentBoosters(records.items).map((v) => v.id));
  const sorted = sortByDateDesc(records.items, (v) => v.date);

  const boosterBadge = (v: Vaccination) => {
    if (!boosters.has(v.id)) return <Badge tone="neutral">{t('animals.vaccinations.superseded')}</Badge>;
    if (!v.nextDueDate || readOnly) return null;
    const days = daysFrom(v.nextDueDate, now);
    if (Number.isNaN(days) || days > VACCINE_SOON_DAYS) return null;
    const when = formatRelativeDays(days, locale);
    return days < 0 ? (
      <Badge tone="danger" dot>
        {t('animals.sheet.vaccineOverdue', { when })}
      </Badge>
    ) : (
      <Badge tone="warn" dot>
        {t('animals.sheet.vaccineDue', { when })}
      </Badge>
    );
  };

  return (
    <>
      <RecordSection
        id="vaccins"
        title={t('animals.vaccinations.title')}
        records={records}
        sorted={sorted}
        renderItem={(v) => (
          <RecordItem
            key={v.id}
            muted={!boosters.has(v.id)}
            title={v.name}
            badges={<>{boosterBadge(v)}<Badge tone={v.professionalVerifiedAt ? 'ok' : 'neutral'}>{t(v.professionalVerifiedAt ? 'vaccinationVisit.verified' : v.visitSubmittedAt ? 'vaccinationVisit.fromVisit' : 'vaccinationVisit.personal')}</Badge></>}
            meta={
              <>
                <Mono>{formatDate(v.date)}</Mono>
                {v.vetName ? ` · ${v.vetName}` : null}
                {v.professionalVerifiedAt && v.professionalNumber ? <><br />{t('vaccinationVisit.registration')} <Mono>{v.professionalCountry} {v.professionalNumber}</Mono></> : null}
                {v.batchNumber ? (
                  <>
                    {' · '}
                    {t('animals.vaccinations.batchNumber')} <Mono>{v.batchNumber}</Mono>
                  </>
                ) : null}
                {v.barcode ? <><br />{t('vaccinationVisit.barcode')} : <Mono>{v.barcode}</Mono></> : null}
                {v.labelPhoto ? <><br /><a className="underline" href={v.labelPhoto} download="vaccin.jpg">{t('vaccinationVisit.label')}</a></> : null}
                {v.nextDueDate && boosters.has(v.id) && !readOnly ? (
                  <>
                    <br />
                    {t('animals.vaccinations.nextDue')} : <Mono>{formatDate(v.nextDueDate)}</Mono>
                  </>
                ) : null}
              </>
            }
            notes={v.notes}
            actions={
              readOnly ? null : (
                <RecordMenu
                  subject={v.name}
                  actions={[
                    ...(boosters.has(v.id) ? [{ key: 'renew', label: t('animals.vaccinations.renew'), icon: Syringe, onSelect: () => renew(v.name) }] : []),
                    { key: 'edit', label: t('common.edit'), icon: Pencil, onSelect: () => form.edit(v.id, valuesOf(v)) },
                    { key: 'delete', label: t('common.delete'), icon: Trash2, tone: 'danger', onSelect: () => removal.ask(v.id, v.name) },
                  ]}
                />
              )
            }
          />
        )}
        addLabel={t('animals.vaccinations.add')}
        onAdd={() => form.create()}
        emptyText={t('animals.sheet.vaccinationsBenefit')}
        lockedText={t('animals.vaccinations.premiumRequired')}
        readOnly={readOnly}
      />

      <FormDialog
        open={form.open}
        title={form.editing ? t('animals.vaccinations.edit') : t('animals.vaccinations.add')}
        onClose={form.close}
        onSubmit={handleSave}
        submitting={form.submitting}
        error={form.error}
        ownErrors
      >
        <Field label={t('animals.vaccinations.name')} hint={t('animals.vaccinations.nameHint')} required error={form.errors.name} id="vaccination-name">
          <input type="text" value={values.name} onChange={(e) => set({ name: e.target.value })} autoComplete="off" maxLength={100} list="vaccination-names" />
        </Field>
        {/* Reprendre un nom déjà noté : c'est lui qui relie une injection à la précédente. */}
        <datalist id="vaccination-names">
          {currentBoosters(records.items).map((v) => (
            <option key={v.id} value={v.name} />
          ))}
        </datalist>
        <FieldRow>
          <Field label={t('animals.vaccinations.date')} required error={form.errors.date} id="vaccination-date">
            <input type="date" className="font-mono" value={values.date} max={today} onChange={(e) => set({ date: e.target.value })} />
          </Field>
          <Field label={t('animals.vaccinations.nextDue')} error={form.errors.nextDueDate} id="vaccination-next-due">
            <input type="date" className="font-mono" value={values.nextDueDate} min={values.date || undefined} onChange={(e) => set({ nextDueDate: e.target.value })} />
          </Field>
        </FieldRow>
        <FieldRow>
          <Field label={t('animals.vaccinations.batchNumber')} id="vaccination-batch">
            <input type="text" className="font-mono" value={values.batchNumber} onChange={(e) => set({ batchNumber: e.target.value })} autoComplete="off" maxLength={100} />
          </Field>
          <Field label={t('animals.vaccinations.vetName')} id="vaccination-vet">
            <input type="text" value={values.vetName} onChange={(e) => set({ vetName: e.target.value })} autoComplete="off" maxLength={100} />
          </Field>
        </FieldRow>
        <VaccineLabel barcode={values.barcode} photo={values.labelPhoto} batchNumber={values.batchNumber} onChange={set} readText={token ? (photo) => readOwnerLabel(animal.id, token, photo) : undefined} />
        {form.id && records.items.find((v) => v.id === form.id)?.professionalVerifiedAt ? <p className="m-0 text-meta text-warn">{t('vaccinationVisit.editLosesVerification')}</p> : null}
        <p className="m-0 text-meta text-ink-2">{t('vaccinationVisit.reminder')}</p>
        <Field label={t('animals.vaccinations.notes')} id="vaccination-notes">
          <textarea value={values.notes} onChange={(e) => set({ notes: e.target.value })} rows={3} maxLength={500} />
        </Field>
      </FormDialog>

      <ConfirmDelete {...removal.dialog} />
    </>
  );
}
