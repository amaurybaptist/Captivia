'use client';

import { useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Pencil, Trash2 } from 'lucide-react';
import { api, type Animal, type AnimalMeasurement } from '@/lib/api';
import { sortByDateDesc } from '@/lib/carnet';
import { dayKey, localDayKey } from '@/lib/dates';
import { formatWeight, fromKilograms, toKilograms, type WeightUnit } from '@/lib/weight';
import { Field, cx } from '@/components/ui';
import type { AnimalClass } from '@/lib/animal-class';
import WeightChart from '@/components/WeightChart';
import ClinicalSource from './ClinicalSource';
import RecordSection from './RecordSection';
import { ConfirmDelete, FormDialog, Mono, RecordItem, RecordMenu } from './parts';
import { DATE_ERROR_KEYS, checkDate, isSuspiciousChange, isUnlikelyFirstWeight, optionalText, parseDecimal } from './formValues';
import { useFormatters } from './useFormatters';
import { useCreateRequest, useRecordForm, useRemoval, type Notify } from './useRecordForm';
import type { Records } from './useRecords';

/** Borne du DTO : 10 000 kg, 10 000 cm. */
const MAX_VALUE = 10_000;

interface Values {
  weight: string;
  height: string;
  date: string;
  notes: string;
}

const blank = (): Values => ({ weight: '', height: '', date: localDayKey(new Date()), notes: '' });

interface Props {
  animal: Animal;
  token: string | null;
  records: Records<AnimalMeasurement>;
  now: Date;
  notify: Notify;
  /** Classe de l'animal : repère une première pesée saisie dans la mauvaise unité. */
  kind: AnimalClass;
  unit: WeightUnit;
  onUnitChange: (unit: WeightUnit) => void;
  readOnly?: boolean;
  /** Incrémenté par le menu « Ajouter » de la fiche : ouvre le formulaire. */
  createRequest?: number;
}

export default function MeasurementsSection({ animal, token, records, now, notify, kind, unit, onUnitChange, readOnly = false, createRequest = 0 }: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const { formatDate } = useFormatters();
  const today = localDayKey(now);
  const { reload } = records;
  const weightRef = useRef<HTMLInputElement>(null);
  const form = useRecordForm<Values>({ blank, reload, notify });
  const removal = useRemoval({ remove: (id) => api.deleteMeasurement(animal.id, id, token ?? ''), reload, notify });
  /** Poids inattendu déjà signalé : enregistré au second envoi. */
  const [confirmedKg, setConfirmedKg] = useState<number | null>(null);
  /** Unité dans laquelle le nombre a été tapé : la fiche peut en suggérer une autre entre-temps (espèce lue après coup). */
  const [typedUnit, setTypedUnit] = useState<WeightUnit | null>(null);
  const formUnit = typedUnit ?? unit;
  const openCreate = () => {
    setTypedUnit(null);
    setConfirmedKg(null);
    form.create();
  };
  useCreateRequest(createRequest, openCreate);
  const { values, set } = form;

  const sorted = sortByDateDesc(records.items, (m) => m.measuredAt);
  const weight = (kg: number, shown = unit) => formatWeight(kg, locale, false, shown);

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token) return;
    // Virgule ou point décimal acceptés (« 4,25 ») ; valeurs strictement positives.
    const typed = parseDecimal(values.weight);
    const kg = typed === null ? null : toKilograms(typed, formUnit);
    const height = parseDecimal(values.height);
    const date = checkDate(values.date, { required: true, past: true, today });
    const valid = form.validate({
      weight:
        kg !== null && !(kg > 0 && kg <= MAX_VALUE)
          ? t('animals.measurements.weightInvalid')
          : kg === null && height === null
            ? t('animals.measurements.valueRequired')
            : undefined,
      height: height !== null && !(height > 0 && height <= MAX_VALUE) ? t('animals.measurements.heightInvalid') : undefined,
      date: date ? t(DATE_ERROR_KEYS[date]) : undefined,
    });
    if (!valid) return;

    const { editing, id } = form;
    if (kg !== null && kg !== confirmedKg) {
      const previous = sorted.find((m) => m.id !== id && m.weightKg != null)?.weightKg;
      const question = isSuspiciousChange(previous, kg)
        ? t('animals.measurements.confirmWeight', { previous: weight(previous as number, formUnit), next: weight(kg, formUnit) })
        : previous == null && isUnlikelyFirstWeight(kg, kind)
          ? t('animals.measurements.confirmFirstWeight', { next: weight(kg, formUnit), name: animal.name })
          : null;
      if (question) {
        setConfirmedKg(kg);
        form.setError(question);
        return;
      }
    }

    const payload: Partial<AnimalMeasurement> = {
      measuredAt: values.date,
      weightKg: kg ?? (editing ? null : undefined),
      heightCm: height ?? (editing ? null : undefined),
      notes: optionalText(values.notes, editing),
    };
    await form.save(() => (id ? api.updateMeasurement(animal.id, id, payload, token) : api.createMeasurement(animal.id, payload, token)));
  };

  const decimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 4, useGrouping: false });
  const valuesOf = (m: AnimalMeasurement): Values => ({
    weight: typeof m.weightKg === 'number' ? decimal.format(fromKilograms(m.weightKg, unit)) : '',
    height: typeof m.heightCm === 'number' ? decimal.format(m.heightCm) : '',
    date: dayKey(m.measuredAt) ?? '',
    notes: m.notes ?? '',
  });
  const openEdit = (m: AnimalMeasurement) => {
    setTypedUnit(unit);
    // Poids déjà au carnet : corriger une note ne le remet pas en question.
    setConfirmedKg(m.weightKg ?? null);
    form.edit(m.id, valuesOf(m));
  };
  const height = new Intl.NumberFormat(locale, { style: 'unit', unit: 'centimeter', maximumFractionDigits: 1 });

  return (
    <>
      <RecordSection
        id="mesures"
        title={t('animals.measurements.title')}
        records={records}
        sorted={sorted}
        lead={<WeightChart measurements={records.items} unit={unit} />}
        renderItem={(m) => {
          const figures = [
            m.weightKg != null ? weight(m.weightKg) : null,
            m.heightCm != null ? height.format(m.heightCm) : null,
          ].filter(Boolean);
          return (
            <RecordItem
              key={m.id}
              title={<Mono>{figures.join(' · ')}</Mono>}
              meta={<><Mono>{formatDate(m.measuredAt)}</Mono><ClinicalSource record={m} /></>}
              notes={m.notes}
              actions={
                readOnly ? null : (
                  <RecordMenu
                    subject={`${figures.join(' · ')}, ${formatDate(m.measuredAt)}`}
                    actions={[
                      { key: 'edit', label: t('common.edit'), icon: Pencil, onSelect: () => openEdit(m) },
                      { key: 'delete', label: t('common.delete'), icon: Trash2, tone: 'danger', onSelect: () => removal.ask(m.id, `${figures.join(' · ')} (${formatDate(m.measuredAt)})`) },
                    ]}
                  />
                )
              }
            />
          );
        }}
        addLabel={t('animals.measurements.add')}
        onAdd={openCreate}
        emptyText={t('animals.sheet.measurementsBenefit')}
        lockedText={t('animals.measurements.premiumRequired')}
        readOnly={readOnly}
      />

      <FormDialog
        open={form.open}
        title={form.editing ? t('animals.measurements.edit') : t('animals.measurements.add')}
        onClose={form.close}
        onSubmit={handleSave}
        submitting={form.submitting}
        error={form.error}
        initialFocusRef={weightRef}
        ownErrors
      >
        {records.items.some((r) => r.id === form.id && r.professionalVerifiedAt) ? <p role="status" className="m-0 text-ui text-ink-2">{t('vaccinationVisit.editLosesVerification')}</p> : null}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
          <Field label={t('animals.measurements.weight')} error={form.errors.weight} id="measurement-weight">
            <input
              ref={weightRef}
              type="text"
              inputMode="decimal"
              className="font-mono"
              value={values.weight}
              onChange={(e) => {
                set({ weight: e.target.value });
                setTypedUnit(e.target.value.trim() ? formUnit : null);
                setConfirmedKg(null);
              }}
              autoComplete="off"
              maxLength={12}
            />
          </Field>
          <fieldset className="m-0 grid min-w-0 gap-1.5 border-0 p-0">
            <legend className="mb-1.5 p-0 text-ui font-medium text-ink">{t('animals.measurements.unit')}</legend>
            <div className="grid h-11 grid-cols-2 gap-1 rounded-control border border-line-field p-1">
              {(['g', 'kg'] as const).map((option) => (
                <label
                  key={option}
                  className={cx(
                    'flex w-12 cursor-pointer items-center justify-center rounded-[4px] font-mono text-ui font-medium transition-colors',
                    'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-focus',
                    formUnit === option ? 'bg-accent text-on-accent' : 'text-ink hover:bg-sunken',
                  )}
                >
                  <input
                    type="radio"
                    name="measurement-unit"
                    value={option}
                    checked={formUnit === option}
                    onChange={() => {
                      setTypedUnit(option);
                      onUnitChange(option);
                      setConfirmedKg(null);
                      form.setError('');
                    }}
                    className="sr-only"
                  />
                  {option}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <Field label={t('animals.measurements.date')} required error={form.errors.date} id="measurement-date">
          <input type="date" className="font-mono" value={values.date} max={today} onChange={(e) => set({ date: e.target.value })} />
        </Field>
        <Field label={t('animals.measurements.heightCm')} error={form.errors.height} id="measurement-height">
          <input type="text" inputMode="decimal" className="font-mono" value={values.height} onChange={(e) => set({ height: e.target.value })} autoComplete="off" maxLength={12} />
        </Field>
        <Field label={t('animals.measurements.notes')} id="measurement-notes">
          <textarea value={values.notes} onChange={(e) => set({ notes: e.target.value })} rows={2} maxLength={500} />
        </Field>
      </FormDialog>

      <ConfirmDelete {...removal.dialog} />
    </>
  );
}
