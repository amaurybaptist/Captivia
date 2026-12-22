'use client';

import { useId, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { api } from '@/lib/api';
import type { AgendaItem } from '@/lib/agenda';
import { errorKey } from '@/lib/api-errors';
import { shiftDay } from '@/lib/zoned-time';
import { Alert, Button, Field, Modal } from '@/components/ui';

interface Props {
  item: AgendaItem;
  token: string;
  today: string;
  onClose: () => void;
  /** Injection écrite au carnet : l'ancienne échéance disparaît de l'agenda. */
  onSaved: () => void;
  /** Éteindre le rappel sans rien écrire au carnet ; absent si l'échéance est trop ancienne. */
  onDismissReminder?: () => void;
}

/** Vaccin coché : l'injection s'écrit au carnet, avec le prochain rappel, en une fois. */
export function VaccineDialog({ item, token, today, onClose, onSaved, onDismissReminder }: Props) {
  const t = useTranslations();
  const ids = useId();
  const [date, setDate] = useState(today);
  const [next, setNext] = useState('');
  const [errors, setErrors] = useState<{ date?: string; next?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const invalid = {
      ...(!date ? { date: t('care.form.errors.required') } : date > today ? { date: t('care.form.errors.futureInjection') } : {}),
      ...(next && next <= date ? { next: t('care.form.errors.nextDueDate') } : {}),
    };
    setErrors(invalid);
    if (Object.keys(invalid).length > 0 || !item.animalId) return;
    setBusy(true);
    setFailure(null);
    try {
      await api.createVaccination(item.animalId, { name: item.title, date, ...(next ? { nextDueDate: next } : {}) }, token);
      onSaved();
    } catch (err) {
      setFailure(t(errorKey(err, { fallback: 'care.form.errors.failed' })));
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="md"
      title={t('care.vaccine.title', { title: item.title })}
      description={t('care.vaccine.text', { name: item.animalName ?? '' })}
      dismissible={!busy}
    >
      <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-4">
        <div className="grid items-start gap-4 sm:grid-cols-2 *:min-w-0">
          <Field label={t('care.vaccine.date')} required error={errors.date} id={`${ids}-date`}>
            <input type="date" className="font-mono" max={today} value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label={t('care.form.nextDueDate')} hint={t('care.vaccine.nextHint')} error={errors.next} id={`${ids}-next`}>
            <input type="date" className="font-mono" min={date ? shiftDay(date, 1) : undefined} value={next} onChange={(e) => setNext(e.target.value)} />
          </Field>
        </div>
        {failure ? <Alert severity="urgent" title={failure} /> : null}
        <div className="grid gap-2 border-t border-line pt-4">
          <Button type="submit" loading={busy} fullWidth>
            {t('care.vaccine.save')}
          </Button>
          {onDismissReminder ? (
            <Button variant="quiet" disabled={busy} onClick={onDismissReminder} fullWidth wrap>
              {t('care.vaccine.dismiss')}
            </Button>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}
