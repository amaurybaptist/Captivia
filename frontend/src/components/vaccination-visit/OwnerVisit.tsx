'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { QrCode as QrIcon, ShieldCheck } from 'lucide-react';
import { QrCode } from '@/components/animal-share/QrCode';
import { Alert, Button, Modal, PremiumBadge, buttonClasses } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';
import { createVaccinationVisit, revokeVaccinationVisit } from '@/lib/vaccination-visit';

export function OwnerVisit({ animalId, token, premium }: { animalId: string; token: string; premium: boolean }) {
  const t = useTranslations('vaccinationVisit');
  const locale = useLocale();
  const [url, setUrl] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [denied, setDenied] = useState(false);
  const canIssue = premium && !denied;
  const create = async () => {
    if (!canIssue) return;
    setOpen(true); setBusy(true); setError(false); setUrl('');
    try { setUrl((await createVaccinationVisit(animalId, token, locale)).url); }
    catch (err) {
      if (err instanceof ApiError && err.code === 'PREMIUM_REQUIRED') { setDenied(true); setOpen(false); }
      else setError(true);
    }
    finally { setBusy(false); }
  };
  const revoke = async () => {
    setBusy(true); setError(false);
    try { await revokeVaccinationVisit(animalId, token); setUrl(''); setOpen(false); }
    catch { setError(true); }
    finally { setBusy(false); }
  };
  return <>
    <div className="grid gap-3 rounded-card border border-line bg-paper p-4">
      <div className="flex flex-wrap items-center gap-2 font-semibold"><ShieldCheck size={20} aria-hidden="true" />{t('clinic')}<PremiumBadge label={t('premiumBadge')} /></div>
      <p className="m-0 text-ui text-ink-2">{t('ownerHint')}</p>
      {canIssue ? <Button variant="secondary" onClick={() => void create()} iconStart={<QrIcon size={18} />}>{t('generate')}</Button> : (
        <>
          <p className="m-0 text-ui text-ink-2">{t('premiumRequired')}</p>
          <Link href="/parametres/abonnement" className={buttonClasses({ variant: 'secondary' })}>{t('seePremium')}</Link>
        </>
      )}
      <Button variant="quiet" size="sm" loading={busy} onClick={() => { setOpen(true); void revoke(); }}>{t('revoke')}</Button>
    </div>
    <Modal open={open} title={t('clinic')} onClose={() => setOpen(false)} dismissible={!busy}>
      <div className="grid gap-4">
        <p className="m-0 text-ui">{t('qrHint')}</p>
        {error ? <Alert severity="urgent" title={t('error')} /> : null}
        {url ? <><QrCode url={url} label={t('generate')} className="mx-auto w-56" /><a className="break-all text-meta underline" href={url} target="_blank" rel="noreferrer">{t('openLink')}</a></> : null}
        <Button variant="secondary" loading={busy} onClick={() => void revoke()}>{t('revoke')}</Button>
      </div>
    </Modal>
  </>;
}
