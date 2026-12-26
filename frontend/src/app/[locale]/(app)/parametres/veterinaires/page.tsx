'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { Alert, Badge, Button, Card, Field, SectionHeader } from '@/components/ui';
import { approveVeterinarian, listVerifiedVeterinarians, revokeVeterinarian, type VerifiedVeterinarian } from '@/lib/vaccination-visit';

const empty = { fullName: '', email: '', registrationNumber: '', registryReference: '', personallyChecked: false };

export default function VeterinaryRegistryPage() {
  const t = useTranslations('vaccinationVisit');
  const { user, token, isLoading } = useAuth();
  const allowed = user?.role === 'OPERATOR' && user.emailVerified;
  const [values, setValues] = useState(empty);
  const [items, setItems] = useState<VerifiedVeterinarian[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!token || !allowed) return;
    let active = true;
    listVerifiedVeterinarians(token).then((data) => { if (active) { setItems(data); setNow(Date.now()); } })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [token, allowed, revision]);
  if (isLoading) return <p role="status">{t('loading')}</p>;
  if (!allowed || !token) return <Alert severity="urgent" title={t('registryDenied')} />;
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(false);
    try { await approveVeterinarian(token, values); setValues(empty); setRevision((n) => n + 1); }
    catch { setError(true); }
    finally { setBusy(false); }
  };
  return <div className="cv-container grid gap-5 py-6">
    <SectionHeader title={t('registryTitle')} description={t('registryHint')} />
    <Card title={t('registryAdd')}>
      <form className="grid gap-4" onSubmit={(e) => void submit(e)}>
        <p className="m-0 text-ui">{t('registryProcedure')}</p>
        <a href="https://www.ordre-veterinaires.be/espace-client" target="_blank" rel="noreferrer" className="underline">{t('registryOfficial')}</a>
        <Field label={t('professionalName')} id="registry-name" required><input required maxLength={100} value={values.fullName} onChange={(e) => setValues({ ...values, fullName: e.target.value })} /></Field>
        <Field label={t('professionalEmail')} id="registry-email" required><input required type="email" maxLength={254} value={values.email} onChange={(e) => setValues({ ...values, email: e.target.value })} /></Field>
        <Field label={t('registration')} id="registry-number" required><input required maxLength={64} value={values.registrationNumber} onChange={(e) => setValues({ ...values, registrationNumber: e.target.value })} /></Field>
        <Field label={t('registryReference')} id="registry-ref" required><input required maxLength={500} value={values.registryReference} onChange={(e) => setValues({ ...values, registryReference: e.target.value })} /></Field>
        <label className="flex items-start gap-2 text-ui"><input type="checkbox" required checked={values.personallyChecked} onChange={(e) => setValues({ ...values, personallyChecked: e.target.checked })} />{t('registryConfirm')}</label>
        <Button type="submit" disabled={!values.personallyChecked} loading={busy}>{t('registryApprove')}</Button>
      </form>
    </Card>
    {error ? <Alert severity="urgent" title={t('error')} /> : null}
    <Card title={t('registryTitle')}>
      <div className="grid gap-3">
        {items.length === 0 ? <p>{t('registryEmpty')}</p> : items.map((item) => {
          const active = !item.revokedAt && new Date(item.expiresAt).getTime() > now;
          return <div key={item.id} className="grid gap-2 border-b border-line pb-3">
            <div className="flex flex-wrap items-center gap-2"><strong>{item.fullName}</strong><Badge tone={active ? 'ok' : 'neutral'}>{t(active ? 'registryActive' : 'registryInactive')}</Badge></div>
            <p className="m-0 break-all text-ui text-ink-2">{item.email} · {item.country} {item.registrationNumber}</p>
            <Button type="button" variant="secondary" disabled={!active || busy} onClick={async () => {
              setBusy(true); setError(false);
              try { await revokeVeterinarian(token, item.id); setRevision((n) => n + 1); }
              catch { setError(true); }
              finally { setBusy(false); }
            }}>{t('registryRevoke')}</Button>
          </div>;
        })}
      </div>
    </Card>
  </div>;
}
