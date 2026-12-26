'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Syringe } from 'lucide-react';
import { Alert, Button, Card, Field } from '@/components/ui';
import { localDayKey } from '@/lib/dates';
import { submitVaccinationVisit, viewVaccinationVisit, visitToken } from '@/lib/vaccination-visit';
import { VaccineLabel } from './VaccineLabel';

export function VisitForm() {
  const t = useTranslations();
  const today = localDayKey(new Date());
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable' | 'saved'>('loading');
  const [animal, setAnimal] = useState('');
  const [token, setToken] = useState('');
  const [values, setValues] = useState({ name: '', date: today, nextDueDate: '', batchNumber: '', vetName: '', barcode: '', labelPhoto: '' });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(false);
  useEffect(() => {
    let active = true;
    const secret = visitToken(window.location.hash);
    const load = secret ? viewVaccinationVisit(secret) : Promise.reject(new Error('Missing link'));
    load.then((view) => {
      if (active && secret) { setToken(secret); setAnimal(view.name); setStatus('ready'); }
    }).catch(() => { if (active) setStatus('unavailable'); });
    return () => { active = false; };
  }, []);
  const set = (next: Partial<typeof values>) => setValues((current) => ({ ...current, ...next }));
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!values.name.trim() || !values.batchNumber.trim() || !values.vetName.trim() || !values.date || values.date > today || (values.nextDueDate && values.nextDueDate < values.date)) { setFailure(true); return; }
    setBusy(true); setFailure(false);
    try {
      await submitVaccinationVisit(token, { ...values, nextDueDate: values.nextDueDate || null, barcode: values.barcode || null, labelPhoto: values.labelPhoto || null });
      setToken(''); setStatus('saved');
      window.history.replaceState(null, '', window.location.pathname);
    } catch { setFailure(true); }
    finally { setBusy(false); }
  };
  return <div className="mx-auto grid max-w-xl gap-4 p-4">
    <header className="grid gap-2">
      <Syringe size={28} aria-hidden="true" />
      <h1 className="m-0 font-display text-2xl">{t('vaccinationVisit.clinic')}</h1>
      {animal ? <p className="m-0 text-ink-2">{animal}</p> : null}
    </header>
    {status === 'loading' ? <p role="status">{t('vaccinationVisit.loading')}</p> : status === 'unavailable' ? <Alert severity="urgent" title={t('vaccinationVisit.unavailable')} /> : status === 'saved' ? <Card title={t('vaccinationVisit.saved')}><p>{t('vaccinationVisit.reminder')}</p></Card> :
    <Card title={t('animals.vaccinations.add')}>
      <form className="grid gap-4" onSubmit={(event) => void save(event)}>
        <p className="m-0 text-ui text-ink-2">{t('vaccinationVisit.clinicHint')}</p>
        <Field label={t('animals.vaccinations.name')} id="visit-name" required><input required maxLength={100} value={values.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label={t('animals.vaccinations.date')} id="visit-date" required><input required type="date" max={today} value={values.date} onChange={(e) => set({ date: e.target.value })} /></Field>
        <VaccineLabel barcode={values.barcode} photo={values.labelPhoto} onChange={set} />
        <Field label={t('animals.vaccinations.batchNumber')} id="visit-batch" required><input required maxLength={100} value={values.batchNumber} onChange={(e) => set({ batchNumber: e.target.value })} /></Field>
        <Field label={t('animals.vaccinations.vetName')} id="visit-vet" required><input required maxLength={100} value={values.vetName} onChange={(e) => set({ vetName: e.target.value })} /></Field>
        <Field label={t('animals.vaccinations.nextDue')} id="visit-next" hint={t('vaccinationVisit.reminder')}><input type="date" min={values.date} value={values.nextDueDate} onChange={(e) => set({ nextDueDate: e.target.value })} /></Field>
        {failure ? <Alert severity="urgent" title={t('vaccinationVisit.error')} /> : null}
        <Button type="submit" loading={busy} fullWidth>{t('vaccinationVisit.save')}</Button>
      </form>
    </Card>}
  </div>;
}
