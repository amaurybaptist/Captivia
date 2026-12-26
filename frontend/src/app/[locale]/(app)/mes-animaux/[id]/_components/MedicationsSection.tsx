'use client';

import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Pencil, Play, Plus, Square, Trash2, X } from 'lucide-react';
import { api, type Animal, type Medication, type MedicationFrequency, type MedicationKind } from '@/lib/api';
import { dayKey, localDayKey } from '@/lib/dates';
import { FREQUENCY_KEYS, frequencyText, nextIntakeText, treatmentState, type TreatmentState } from '@/lib/medications';
import { Badge, Button, Field } from '@/components/ui';
import ClinicalSource from './ClinicalSource';
import RecordSection from './RecordSection';
import { ConfirmDelete, FieldRow, FormDialog, Mono, RecordItem, RecordMenu } from './parts';
import { DATE_ERROR_KEYS, MAX_INTERVAL, checkDate, optionalText, parseCount, parseIntervalHours } from './formValues';
import { useFormatters } from './useFormatters';
import { useCreateRequest, useDirectAction, useRecordForm, useRemoval, type Notify } from './useRecordForm';
import type { Records } from './useRecords';

const MEDICATION_KINDS: MedicationKind[] = ['treatment', 'dewormer', 'antiparasitic', 'supplement'];
const FREQUENCIES: MedicationFrequency[] = ['daily', 'every_x_hours', 'every_x_days', 'weekly', 'every_x_months'];
/** Limite du DTO : douze heures de prise par jour. */
const MAX_TIMES = 12;

const STATE_RANK: Record<TreatmentState, number> = { current: 0, upcoming: 1, ended: 2, stopped: 2 };
const STATE_TONE = { current: 'ok', upcoming: 'info', ended: 'neutral', stopped: 'neutral' } as const;

interface Values {
  kind: MedicationKind;
  name: string;
  dose: string;
  unit: string;
  frequency: MedicationFrequency;
  interval: string;
  times: string[];
  startDate: string;
  endDate: string;
  notes: string;
}

const blank = (): Values => ({
  kind: 'treatment',
  name: '',
  dose: '',
  unit: '',
  frequency: 'daily',
  interval: '',
  times: [],
  startDate: localDayKey(new Date()),
  endDate: '',
  notes: '',
});

const valuesOf = (m: Medication): Values => ({
  kind: m.kind ?? 'treatment',
  name: m.name,
  dose: m.dose,
  unit: m.unit ?? '',
  frequency: m.frequency,
  interval: String((m.frequency === 'every_x_hours' ? m.intervalHours : m.intervalCount) ?? ''),
  times: m.times ?? [],
  startDate: dayKey(m.startDate) ?? '',
  endDate: dayKey(m.endDate) ?? '',
  notes: m.notes ?? '',
});

/** Vermifuges et antiparasitaires se donnent rarement chaque jour : le rythme passe aux mois, leur nombre reste à saisir. */
const SPACED_KINDS: MedicationKind[] = ['dewormer', 'antiparasitic'];

interface Props {
  animal: Animal;
  token: string | null;
  records: Records<Medication>;
  now: Date;
  notify: Notify;
  readOnly?: boolean;
  createRequest?: number;
}

export default function MedicationsSection({ animal, token, records, now, notify, readOnly = false, createRequest = 0 }: Props) {
  const t = useTranslations();
  const { formatDate } = useFormatters();
  // Animal archivé : le carnet se lit au jour de l'archivage, ce qui était prévu ensuite n'a pas eu lieu.
  const today = localDayKey(readOnly && animal.archivedAt ? new Date(animal.archivedAt) : now);
  const { reload } = records;
  const form = useRecordForm<Values>({ blank, reload, notify });
  const removal = useRemoval({ remove: (id) => api.deleteMedication(animal.id, id, token ?? ''), reload, notify });
  const action = useDirectAction({ reload, notify });
  useCreateRequest(createRequest, () => form.create());

  const { values, set } = form;
  const everyHours = values.frequency === 'every_x_hours';
  const counted = values.frequency === 'every_x_days' || values.frequency === 'every_x_months' ? values.frequency : null;

  const chooseKind = (kind: MedicationKind) => {
    const spaced = SPACED_KINDS.includes(kind);
    const untouched = !form.editing && !values.interval && values.frequency === (spaced ? 'daily' : 'every_x_months');
    set(untouched ? { kind, frequency: spaced ? 'every_x_months' : 'daily' } : { kind });
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token) return;
    const start = checkDate(values.startDate, { required: true, today });
    const end = checkDate(values.endDate, { today });
    const hours = parseIntervalHours(values.interval);
    const count = counted ? parseCount(values.interval, 1, MAX_INTERVAL[counted]) : null;
    // Une seule heure à l'écran, la première de la liste : c'est elle qui part, pas la plus matinale.
    const times = everyHours ? values.times.slice(0, 1).filter(Boolean) : [...new Set(values.times.filter(Boolean))].sort();
    const valid = form.validate({
      name: values.name.trim() ? undefined : t('animals.medications.nameRequired'),
      dose: values.dose.trim() ? undefined : t('animals.medications.doseRequired'),
      interval:
        everyHours && hours === null
          ? t('animals.medications.intervalInvalid')
          : counted && count === null
            ? t(counted === 'every_x_days' ? 'animals.medications.intervalDaysInvalid' : 'animals.medications.intervalMonthsInvalid', { max: MAX_INTERVAL[counted] })
            : undefined,
      startDate: start ? t(DATE_ERROR_KEYS[start]) : undefined,
      endDate: end ? t(DATE_ERROR_KEYS[end]) : values.endDate && values.endDate < values.startDate ? t('animals.medications.endBeforeStart') : undefined,
    });
    if (!valid) return;

    const { editing, id } = form;
    const payload: Partial<Medication> = {
      kind: values.kind,
      name: values.name.trim(),
      dose: values.dose.trim(),
      unit: optionalText(values.unit, editing),
      frequency: values.frequency,
      // L'intervalle d'une autre fréquence est effacé : il fausserait le rythme des rappels.
      intervalHours: everyHours ? hours : editing ? null : undefined,
      intervalCount: counted ? count : editing ? null : undefined,
      times,
      startDate: values.startDate,
      endDate: optionalText(values.endDate, editing),
      notes: optionalText(values.notes, editing),
    };
    await form.save(() => (id ? api.updateMedication(animal.id, id, payload, token) : api.createMedication(animal.id, payload, token)));
  };

  /** Fins prévues, remplacées par le jour d'arrêt : un arrêt par erreur se reprend tel quel. */
  const plannedEnds = useRef(new Map<string, { planned: string; stoppedOn: string }>());
  const stop = (m: Medication) => {
    const planned = dayKey(m.endDate);
    if (planned && planned > today) plannedEnds.current.set(m.id, { planned, stoppedOn: today });
    else plannedEnds.current.delete(m.id);
    // Jour d'arrêt gardé au carnet ; un traitement pas encore commencé n'a pas de fin à noter.
    const started = (dayKey(m.startDate) ?? today) <= today;
    return action.run(
      m.id,
      () => api.updateMedication(animal.id, m.id, started ? { active: false, endDate: today } : { active: false }, token ?? ''),
      t('animals.medications.stopped', { name: m.name }),
    );
  };
  const resume = (m: Medication) => {
    const end = dayKey(m.endDate);
    const past = !!end && end <= today;
    const held = plannedEnds.current.get(m.id);
    // Fin corrigée à la main depuis l'arrêt : l'ancienne prévision ne vaut plus.
    const planned = held && held.stoppedOn === end ? held.planned : null;
    return action.run(
      m.id,
      () => api.updateMedication(animal.id, m.id, past ? { active: true, endDate: planned } : { active: true }, token ?? ''),
      t(past && !planned ? 'animals.medications.resumedNoEnd' : 'animals.medications.resumed', { name: m.name }),
    );
  };

  const sorted = [...records.items].sort(
    (a, b) =>
      STATE_RANK[treatmentState(a, today)] - STATE_RANK[treatmentState(b, today)] ||
      (dayKey(b.startDate) ?? '').localeCompare(dayKey(a.startDate) ?? ''),
  );

  const renderItem = (m: Medication) => {
    const state = treatmentState(m, today);
    const closed = state === 'ended' || state === 'stopped';
    const next = readOnly ? null : nextIntakeText(m, today, t, formatDate);
    return (
      <RecordItem
        key={m.id}
        muted={closed}
        eyebrow={m.kind && m.kind !== 'treatment' ? t(`animals.medications.kinds.${m.kind}`) : undefined}
        title={m.name}
        badges={
          // Animal archivé : plus rien n'est en cours ni à venir.
          readOnly && state === 'upcoming' ? (
            <Badge tone="neutral">{t('animals.medications.states.notStarted')}</Badge>
          ) : readOnly && !closed ? null : (
            <Badge tone={STATE_TONE[state]} dot={state === 'current'}>
              {t(`animals.medications.states.${state}`)}
            </Badge>
          )
        }
        meta={
          <>
            <Mono>{[m.dose, m.unit].filter(Boolean).join(' ')}</Mono>
            {' · '}
            {frequencyText(m, t)}
            {m.times?.length ? (
              <>
                {' · '}
                <Mono>{m.times.join(', ')}</Mono>
              </>
            ) : null}
            <br />
            {m.endDate && !(readOnly && (dayKey(m.endDate) ?? '') > today) ? (
              <>
                <Mono>{formatDate(m.startDate)}</Mono>
                {' → '}
                <Mono>{formatDate(m.endDate)}</Mono>
              </>
            ) : readOnly ? (
              <Mono>{formatDate(m.startDate)}</Mono>
            ) : (
              t(state === 'upcoming' ? 'animals.medications.from' : 'animals.medications.since', { date: formatDate(m.startDate) })
            )}
            {next ? <span className="block font-medium text-ink">{next}</span> : null}
            <ClinicalSource record={m} />
          </>
        }
        notes={m.notes}
        actions={
          readOnly ? null : (
            <RecordMenu
              subject={m.name}
              loading={action.busyId === m.id}
              actions={[
                { key: 'edit', label: t('common.edit'), icon: Pencil, onSelect: () => form.edit(m.id, valuesOf(m)) },
                closed
                  ? { key: 'resume', label: t('animals.medications.resume'), icon: Play, onSelect: () => void resume(m) }
                  : { key: 'stop', label: t('animals.medications.stop'), icon: Square, onSelect: () => void stop(m) },
                { key: 'delete', label: t('common.delete'), icon: Trash2, tone: 'danger', onSelect: () => removal.ask(m.id, m.name) },
              ]}
            />
          )
        }
      />
    );
  };

  return (
    <>
      <RecordSection
        id="traitements"
        title={t('animals.medications.title')}
        records={records}
        sorted={sorted}
        renderItem={renderItem}
        addLabel={t('animals.medications.add')}
        onAdd={() => form.create()}
        emptyText={t('animals.sheet.medicationsBenefit')}
        lockedText={t('animals.medications.premiumRequired')}
        readOnly={readOnly}
      />

      <FormDialog
        open={form.open}
        title={form.editing ? t('animals.medications.edit') : t('animals.medications.add')}
        onClose={form.close}
        onSubmit={handleSave}
        submitting={form.submitting}
        error={form.error}
        ownErrors
      >
        {records.items.some((r) => r.id === form.id && r.professionalVerifiedAt) ? <p role="status" className="m-0 text-ui text-ink-2">{t('vaccinationVisit.editLosesVerification')}</p> : null}
        <FieldRow>
          <Field label={t('animals.medications.kind')} id="medication-kind">
            <select value={values.kind} onChange={(e) => chooseKind(e.target.value as MedicationKind)}>
              {MEDICATION_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`animals.medications.kinds.${kind}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('animals.medications.name')} required error={form.errors.name} id="medication-name">
            <input type="text" value={values.name} onChange={(e) => set({ name: e.target.value })} autoComplete="off" maxLength={100} />
          </Field>
        </FieldRow>
        <div className="grid grid-cols-2 items-start gap-4 *:min-w-0">
          <Field label={t('animals.medications.dose')} required error={form.errors.dose} id="medication-dose">
            <input type="text" inputMode="decimal" className="font-mono" value={values.dose} onChange={(e) => set({ dose: e.target.value })} autoComplete="off" maxLength={50} />
          </Field>
          <Field label={t('animals.medications.unit')} id="medication-unit">
            <input type="text" value={values.unit} onChange={(e) => set({ unit: e.target.value })} placeholder={t('animals.medicationUnitPlaceholder')} autoComplete="off" maxLength={20} />
          </Field>
        </div>
        <FieldRow>
          <Field label={t('animals.medications.frequency')} required id="medication-frequency">
            <select
              value={values.frequency}
              onChange={(e) => set({ frequency: e.target.value as MedicationFrequency, interval: '' })}
            >
              {FREQUENCIES.map((frequency) => (
                <option key={frequency} value={frequency}>
                  {t(FREQUENCY_KEYS[frequency])}
                </option>
              ))}
            </select>
          </Field>
          {everyHours || counted ? (
            <Field
              label={t(everyHours ? 'animals.medications.intervalHours' : counted === 'every_x_days' ? 'animals.medications.intervalDays' : 'animals.medications.intervalMonths')}
              required
              error={form.errors.interval}
              id="medication-interval"
            >
              <input type="text" inputMode="numeric" className="font-mono" value={values.interval} onChange={(e) => set({ interval: e.target.value })} autoComplete="off" maxLength={3} />
            </Field>
          ) : null}
        </FieldRow>
        <TimesField times={values.times} single={everyHours} onChange={(times) => set({ times })} />
        <FieldRow>
          <Field label={t('animals.medications.startDate')} required error={form.errors.startDate} id="medication-start">
            <input type="date" className="font-mono" value={values.startDate} onChange={(e) => set({ startDate: e.target.value })} />
          </Field>
          <Field label={t('animals.medications.endDate')} hint={t('animals.medications.endDateHint')} error={form.errors.endDate} id="medication-end">
            <input type="date" className="font-mono" value={values.endDate} min={values.startDate || undefined} onChange={(e) => set({ endDate: e.target.value })} />
          </Field>
        </FieldRow>
        <Field label={t('animals.medications.notes')} id="medication-notes">
          <textarea value={values.notes} onChange={(e) => set({ notes: e.target.value })} rows={3} maxLength={1000} />
        </Field>
      </FormDialog>

      <ConfirmDelete {...removal.dialog} />
    </>
  );
}

/** Heures de prise : une par prise ; « toutes les X heures » n'en a qu'une, la première. */
function TimesField({ times, single, onChange }: { times: string[]; single: boolean; onChange: (times: string[]) => void }) {
  const t = useTranslations();
  const rows = single ? times.slice(0, 1) : times;
  const full = rows.length >= (single ? 1 : MAX_TIMES);
  return (
    <fieldset className="m-0 grid min-w-0 gap-2 border-0 p-0">
      <legend className="mb-1.5 p-0 text-ui font-medium text-ink">{t(single ? 'animals.medications.firstTime' : 'animals.medications.times')}</legend>
      <div className="flex flex-wrap items-center gap-2">
        {rows.map((time, index) => (
          <span key={index} className="inline-flex items-center gap-1">
            <input
              type="time"
              className="w-32 font-mono"
              aria-label={t('animals.medications.timeLabel', { index: index + 1 })}
              value={time}
              onChange={(e) => onChange(rows.map((value, i) => (i === index ? e.target.value : value)))}
            />
            <Button
              variant="quiet"
              className="min-w-11 px-0 text-ink-2"
              aria-label={t('animals.medications.removeTime', { index: index + 1 })}
              title={t('animals.medications.removeTime', { index: index + 1 })}
              onClick={() => onChange(rows.filter((_, i) => i !== index))}
            >
              <X size={16} strokeWidth={1.75} aria-hidden="true" />
            </Button>
          </span>
        ))}
        {full ? null : (
          <Button variant="secondary" size="sm" className="min-h-11" onClick={() => onChange([...rows, rows.length === 0 ? '08:00' : '20:00'])} iconStart={<Plus size={16} strokeWidth={1.75} />}>
            {t('animals.medications.addTime')}
          </Button>
        )}
      </div>
    </fieldset>
  );
}
