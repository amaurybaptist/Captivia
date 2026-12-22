'use client';

import { useId, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { api } from '@/lib/api';
import { errorKey } from '@/lib/api-errors';
import { formatWeight } from '@/lib/today';
import { Alert, Button, Field, Modal } from '@/components/ui';

export interface WeighTarget {
  id: string;
  name: string;
  /** Dernier poids connu, en kg : fixe l'unité proposée et sert de repère. */
  lastKg?: number;
}

interface Props {
  targets: WeighTarget[];
  token: string;
  today: string;
  onClose: () => void;
  onSaved: (name: string, weight: string) => void;
}

/** Au-delà, la saisie est une erreur d'unité (« 4500 kg »). */
const MAX_KG = 2000;

/** Pesée du jour, sans passer par la fiche. */
export function WeighDialog({ targets, token, today, onClose, onSaved }: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const ids = useId();
  const [animalId, setAnimalId] = useState(targets[0].id);
  const target = targets.find(({ id }) => id === animalId) ?? targets[0];
  const [chosenUnit, setUnit] = useState<'g' | 'kg' | null>(null);
  const unit = chosenUnit ?? (target.lastKg !== undefined && target.lastKg < 1 ? 'g' : 'kg');
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const amount = Number(value.trim().replace(',', '.'));
    const kg = Math.round((unit === 'g' ? amount / 1000 : amount) * 10_000) / 10_000;
    if (!value.trim() || !Number.isFinite(kg) || kg <= 0 || kg > MAX_KG) {
      setError(t('care.weigh.invalid'));
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      await api.createMeasurement(target.id, { weightKg: kg, measuredAt: today }, token);
      onSaved(target.name, formatWeight(kg, locale));
    } catch (err) {
      setFailure(t(errorKey(err, { fallback: 'care.form.errors.failed' })));
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} size="sm" title={t('care.weigh.title')} dismissible={!busy}>
      <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-4">
        {targets.length > 1 ? (
          <Field label={t('agenda.animalFilter')} id={`${ids}-animal`}>
            <select value={animalId} onChange={(e) => setAnimalId(e.target.value)}>
              {targets.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <div className="grid grid-cols-[minmax(0,1fr)_6rem] items-start gap-3">
          <Field
            label={targets.length > 1 ? t('care.weigh.weight') : t('care.weigh.weightOf', { name: target.name })}
            hint={target.lastKg !== undefined ? t('care.weigh.last', { weight: formatWeight(target.lastKg, locale) }) : undefined}
            required
            error={error}
            id={`${ids}-weight`}
          >
            <input
              type="text"
              inputMode="decimal"
              className="font-mono"
              autoComplete="off"
              maxLength={9}
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                setError(undefined);
              }}
            />
          </Field>
          <Field label={t('care.weigh.unit')} id={`${ids}-unit`}>
            <select value={unit} onChange={(e) => setUnit(e.target.value as 'g' | 'kg')}>
              <option value="kg">kg</option>
              <option value="g">g</option>
            </select>
          </Field>
        </div>
        {failure ? <Alert severity="urgent" title={failure} /> : null}
        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          <Button variant="quiet" disabled={busy} onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={busy}>
            {t('common.save')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
