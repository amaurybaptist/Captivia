'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ShieldCheck, Syringe } from 'lucide-react';
import { Alert, Button, Card, Field } from '@/components/ui';
import { localDayKey } from '@/lib/dates';
import { readVisitLabel, requestProfessionalCode, submitClinicalVisit, submitVaccinationVisit, viewVaccinationVisit, visitToken } from '@/lib/vaccination-visit';
import { VaccineLabel } from './VaccineLabel';

export function VisitForm() {
  const t = useTranslations();
  const locale = useLocale();
  const today = localDayKey(new Date());
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable' | 'saved'>('loading');
  const [animal, setAnimal] = useState('');
  const [token, setToken] = useState('');
  const [values, setValues] = useState({ name: '', date: today, nextDueDate: '', batchNumber: '', vetName: '', barcode: '', labelPhoto: '' });
  const [clinical, setClinical] = useState(false);
  const [includeVaccine, setIncludeVaccine] = useState(true);
  const [care, setCare] = useState({ reason: '', notes: '', weight: '', height: '', followUp: '', recordType: 'surgery', recordTitle: '', recordNotes: '', medicine: '', dose: '', kind: 'treatment' as 'treatment' | 'dewormer' | 'antiparasitic' | 'supplement', end: '' });
  const patchCare = (next: Partial<typeof care>) => setCare((previous) => ({ ...previous, ...next }));
  const withVaccine = !clinical || includeVaccine;
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(false);
  const [labelBusy, setLabelBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [professionalCode, setProfessionalCode] = useState('');
  const [verify, setVerify] = useState(true);
  const [codeStatus, setCodeStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [verified, setVerified] = useState(false);
  const sendCode = async () => {
    if (!email.trim() || codeStatus === 'sending') return;
    setCodeStatus('sending');
    setProfessionalCode('');
    try { await requestProfessionalCode(token, email.trim(), locale); setCodeStatus('sent'); }
    catch { setCodeStatus('error'); }
  };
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
    if (busy || labelBusy) return;
    if ((withVaccine && (!values.name.trim() || !values.batchNumber.trim())) || (clinical && !care.reason.trim()) || (!verify && !values.vetName.trim()) || (verify && (codeStatus !== 'sent' || !/^\d{8}$/.test(professionalCode))) || !values.date || values.date > today || (withVaccine && values.nextDueDate && values.nextDueDate < values.date)) { setFailure(true); return; }
    setBusy(true); setFailure(false);
    try {
      const vaccine = { ...values, vetName: null, nextDueDate: values.nextDueDate || null, barcode: values.barcode || null, labelPhoto: values.labelPhoto || null };
      const saved = clinical ? await submitClinicalVisit(token, {
        date: values.date, reason: care.reason, notes: care.notes || undefined,
        ...(verify ? { professionalCode } : { vetName: values.vetName }),
        ...(withVaccine ? { vaccination: vaccine } : {}),
        ...(care.weight || care.height ? { measurement: { measuredAt: values.date, weightKg: care.weight ? Number(care.weight) : null, heightCm: care.height ? Number(care.height) : null } } : {}),
        ...(care.medicine ? { medications: [{ name: care.medicine, dose: care.dose, kind: care.kind, frequency: 'daily', startDate: values.date, endDate: care.end || values.date }] } : {}),
        ...(care.recordTitle ? { records: [{ type: care.recordType, title: care.recordTitle, date: values.date, notes: care.recordNotes || undefined }] } : {}),
        ...(care.followUp ? { followUp: new Date(care.followUp).toISOString() } : {}),
      }) : await submitVaccinationVisit(token, { ...vaccine, ...(verify ? { professionalCode } : { vetName: values.vetName }) });
      setVerified(saved.verified);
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
    {status === 'loading' ? <p role="status">{t('vaccinationVisit.loading')}</p> : status === 'unavailable' ? <Alert severity="urgent" title={t('vaccinationVisit.unavailable')} /> : status === 'saved' ? <Card title={t(clinical ? 'healthSpace.clinicalSaved' : 'vaccinationVisit.saved')}><p>{t(verified ? 'vaccinationVisit.verified' : 'vaccinationVisit.fromVisit')}</p><p>{t('vaccinationVisit.reminder')}</p></Card> :
    <Card title={t(clinical ? 'healthSpace.clinicalVisit' : 'animals.vaccinations.add')}>
      <form className="grid gap-4" onSubmit={(event) => void save(event)}>
        <p className="m-0 text-ui text-ink-2">{t('vaccinationVisit.clinicHint')}</p>
        <label className="flex min-h-11 items-center gap-2 text-ui"><input type="checkbox" checked={clinical} onChange={(e) => setClinical(e.target.checked)} />{t('healthSpace.clinicalVisit')}</label>
        <Field label={t(clinical ? 'healthSpace.visitDate' : 'animals.vaccinations.date')} id="visit-date" required><input required type="date" max={today} value={values.date} onChange={(e) => set({ date: e.target.value })} /></Field>
        {clinical ? <>
          <Field label={t('animals.vetAppointments.reason')} id="care-reason" required><input required maxLength={200} value={care.reason} onChange={(e) => patchCare({ reason: e.target.value })} /></Field>
          <Field label={t('animals.vetAppointments.report')} id="care-notes"><textarea maxLength={1000} value={care.notes} onChange={(e) => patchCare({ notes: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('healthSpace.weightKg')} id="care-weight"><input type="number" min="0.001" max="10000" step="any" value={care.weight} onChange={(e) => patchCare({ weight: e.target.value })} /></Field>
            <Field label={t('animals.measurements.heightCm')} id="care-height"><input type="number" min="0.01" max="10000" step="any" value={care.height} onChange={(e) => patchCare({ height: e.target.value })} /></Field>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-ui"><input type="checkbox" checked={includeVaccine} onChange={(e) => setIncludeVaccine(e.target.checked)} />{t('animals.vaccinations.add')}</label>
        </> : null}
        {withVaccine ? <>
          <Field label={t('animals.vaccinations.name')} id="visit-name" required><input required maxLength={100} value={values.name} onChange={(e) => set({ name: e.target.value })} /></Field>
          <VaccineLabel barcode={values.barcode} photo={values.labelPhoto} batchNumber={values.batchNumber} onChange={set} readText={(photo) => readVisitLabel(token, photo)} onBusyChange={setLabelBusy} />
          <Field label={t('animals.vaccinations.batchNumber')} id="visit-batch" required><input required maxLength={100} value={values.batchNumber} onChange={(e) => set({ batchNumber: e.target.value })} /></Field>
        </> : null}
        {clinical ? <>
          <section className="grid gap-3 rounded-card border border-line p-4">
            <h2 className="m-0 text-h4">{t('healthSpace.additionalAct')}</h2>
            <Field label={t('animals.healthRecordType')} id="care-type"><select value={care.recordType} onChange={(e) => patchCare({ recordType: e.target.value })}>{['surgery', 'medical_history', 'analysis', 'document', 'specific_food'].map((type) => <option key={type} value={type}>{t(`animals.healthRecordTypes.${type}`)}</option>)}</select></Field>
            <Field label={t('animals.healthRecordTitle')} id="care-title"><input maxLength={200} value={care.recordTitle} onChange={(e) => patchCare({ recordTitle: e.target.value })} /></Field>
            {care.recordTitle ? <Field label={t('animals.healthRecordNotes')} id="care-act-notes"><textarea maxLength={5000} value={care.recordNotes} onChange={(e) => patchCare({ recordNotes: e.target.value })} /></Field> : null}
          </section>
          <section className="grid gap-3 rounded-card border border-line p-4">
            <h2 className="m-0 text-h4">{t('healthSpace.dailyMedication')}</h2>
            <Field label={t('animals.medications.name')} id="care-medicine"><input maxLength={100} value={care.medicine} onChange={(e) => patchCare({ medicine: e.target.value })} /></Field>
            {care.medicine ? <>
              <Field label={t('carnetPrint.type')} id="care-kind"><select value={care.kind} onChange={(e) => patchCare({ kind: e.target.value as typeof care.kind })}>{(['treatment', 'dewormer', 'antiparasitic', 'supplement'] as const).map((kind) => <option key={kind} value={kind}>{t(`animals.medications.kinds.${kind}`)}</option>)}</select></Field>
              <Field label={t('animals.medications.dose')} id="care-dose" required><input required maxLength={50} value={care.dose} onChange={(e) => patchCare({ dose: e.target.value })} /></Field>
              <Field label={t('animals.medications.endDate')} id="care-end" hint={t('healthSpace.singleDose')}><input type="date" min={values.date} value={care.end} onChange={(e) => patchCare({ end: e.target.value })} /></Field>
            </> : null}
          </section>
          <Field label={t('healthSpace.followUp')} id="care-followup"><input type="datetime-local" value={care.followUp} onChange={(e) => patchCare({ followUp: e.target.value })} /></Field>
        </> : null}
        <section className="grid gap-3 rounded-card border border-line bg-paper p-4">
          <h2 className="m-0 flex items-center gap-2 font-semibold"><ShieldCheck size={20} aria-hidden="true" />{t('vaccinationVisit.identityTitle')}</h2>
          <label className="flex items-start gap-2 text-ui"><input type="checkbox" checked={verify} onChange={(e) => { setVerify(e.target.checked); setProfessionalCode(''); setCodeStatus('idle'); }} />{t(clinical ? 'healthSpace.verifyVisit' : 'vaccinationVisit.useVerification')}</label>
          {verify ? <>
            <p className="m-0 text-ui text-ink-2">{t('vaccinationVisit.identityHint')}</p>
            <Field label={t('vaccinationVisit.professionalEmail')} id="visit-email" required>
              <input type="email" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); setProfessionalCode(''); setCodeStatus('idle'); }} />
            </Field>
            <Button type="button" variant="secondary" loading={codeStatus === 'sending'} disabled={!email.trim() || busy} onClick={() => void sendCode()}>{t('vaccinationVisit.sendCode')}</Button>
            {codeStatus === 'sent' ? <p role="status" className="m-0 text-ui">{t('vaccinationVisit.codeSent')}</p> : null}
            {codeStatus === 'error' ? <Alert severity="urgent" title={t('vaccinationVisit.codeUnavailable')} /> : null}
            <Field label={t('vaccinationVisit.code')} id="visit-code" required>
              <input inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={professionalCode} onChange={(e) => setProfessionalCode(e.target.value.replace(/[^0-9]/g, ''))} />
            </Field>
          </> : <>
            <p className="m-0 text-ui text-ink-2">{t(clinical ? 'healthSpace.unverifiedVisit' : 'vaccinationVisit.unverifiedHint')}</p>
            <Field label={t('animals.vaccinations.vetName')} id="visit-vet" required><input required maxLength={100} value={values.vetName} onChange={(e) => set({ vetName: e.target.value })} /></Field>
          </>}
        </section>
        {withVaccine ? <Field label={t('animals.vaccinations.nextDue')} id="visit-next" hint={t('vaccinationVisit.reminder')}><input type="date" min={values.date} value={values.nextDueDate} onChange={(e) => set({ nextDueDate: e.target.value })} /></Field> : null}
        {failure ? <Alert severity="urgent" title={t('vaccinationVisit.error')} /> : null}
        <Button type="submit" loading={busy} disabled={labelBusy || codeStatus === 'sending'} fullWidth>{t(clinical ? 'healthSpace.saveVisit' : 'vaccinationVisit.save')}</Button>
      </form>
    </Card>}
  </div>;
}
