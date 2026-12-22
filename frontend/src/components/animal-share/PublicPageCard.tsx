'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Copy, Download, Eye, Printer, Share2 } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { api, ApiError, type Animal, type PublicLinkState } from '@/lib/api';
import { errorKey } from '@/lib/api-errors';
import { GUEST_ACCOUNT_CODE } from '@/lib/guest';
import { animalPosterPath, publicAnimalPath } from '@/lib/platform';
import { Alert, Button, Card, Modal, buttonClasses } from '@/components/ui';
import { QrCode } from './QrCode';
import { ShareStatus } from './ShareStatus';
import { useShareTools } from './useShareTools';

export interface PublicPageCardProps {
  animal: Animal;
  token: string;
  link: PublicLinkState;
  isPremium: boolean;
  onChange: (link: PublicLinkState) => void;
}

/** Page publique permanente et son QR code (Premium) : en ligne ou non, vaccins, partage, étiquette. */
export function PublicPageCard({ animal, token, link, isPremium, onChange }: PublicPageCardProps) {
  const t = useTranslations('publicLink');
  const tAll = useTranslations();
  const locale = useLocale();
  const { status, copy, share, saveQr } = useShareTools(animal.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  /** 403 EMAIL_NOT_VERIFIED : explication + renvoi du lien de vérification. */
  const [emailNotVerified, setEmailNotVerified] = useState(false);
  const [resend, setResend] = useState<'idle' | 'sending' | 'sent' | 'tooSoon' | 'error'>('idle');

  const run = async (action: () => Promise<PublicLinkState>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setEmailNotVerified(false);
    try {
      onChange(await action());
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') setEmailNotVerified(true);
      else {
        setError(
          tAll(
            errorKey(err, {
              codes: { [GUEST_ACCOUNT_CODE]: 'guest.publicLinkNote' },
              statuses: { 403: 'publicLink.premiumRequired' },
              fallback: 'publicLink.updateError',
            }),
          ),
        );
      }
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  const update = (body: { enabled?: boolean; showHealth?: boolean }) => run(() => api.updateAnimalPublicLink(animal.id, token, body, locale));

  const resendVerification = async () => {
    setResend('sending');
    try {
      await api.resendVerification(token);
      setResend('sent');
    } catch (err) {
      setResend(err instanceof ApiError && err.status === 429 ? 'tooSoon' : 'error');
    }
  };

  const card = { as: 'section', id: 'partage', title: t('title'), titleId: 'share-title', className: 'scroll-mt-20' } as const;

  const renew = (
    <Button variant="quiet" size="sm" className="justify-self-start" onClick={() => setConfirming(true)} disabled={busy}>
      {t('regenerate')}
    </Button>
  );
  const confirmDialog = (
    <Modal
      open={confirming}
      onClose={() => setConfirming(false)}
      title={t('regenerateTitle')}
      description={t('regenerateConfirm')}
      variant="alertdialog"
      size="sm"
      dismissible={!busy}
      hideCloseButton
    >
      <div className="flex flex-wrap gap-3">
        <Button variant="danger" wrap loading={busy} onClick={() => void run(() => api.regenerateAnimalPublicLink(animal.id, token, locale))}>
          {t('regenerate')}
        </Button>
        <Button variant="secondary" onClick={() => setConfirming(false)} disabled={busy}>
          {tAll('common.cancel')}
        </Button>
      </div>
    </Modal>
  );
  const failure = error ? (
    <p role="alert" className="m-0 text-ui font-medium text-danger">
      {error}
    </p>
  ) : null;

  if (!isPremium) {
    return (
      <Card {...card}>
        <Alert
          stacked
          severity="info"
          title={t('lockedTitle')}
          action={
            <Link href="/parametres/abonnement" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
              {tAll('premiumLock.goPremium')}
            </Link>
          }
        >
          <p className="m-0">{t('lockedBody', { name: animal.name })}</p>
          {link.enabled ? <p className="m-0 mt-1">{t('lockedKept')}</p> : null}
        </Alert>
        {/* Changer de lien reste possible sans Premium : c'est la seule façon de couper une page déjà partagée. */}
        {link.slug ? <div className="mt-2 grid justify-items-start gap-2">{renew}{failure}</div> : null}
        {confirmDialog}
      </Card>
    );
  }

  const switches = [
    { key: 'enabled', label: t('enableLabel'), help: t('enableHelp'), checked: link.enabled, onChange: (enabled: boolean) => update({ enabled }) },
    ...(link.enabled
      ? [{ key: 'health', label: t('showHealthLabel'), help: t('showHealthHelp'), checked: link.showHealth, onChange: (showHealth: boolean) => update({ showHealth }) }]
      : []),
  ];
  const resendMessage = { idle: 'publicLink.emailNotVerified', sending: 'publicLink.emailNotVerified', sent: 'emailVerification.bannerSent', tooSoon: 'emailVerification.bannerTooSoon', error: 'emailVerification.bannerError' }[resend];
  const url = link.enabled ? link.url : null;
  const secondary = buttonClasses({ variant: 'secondary', wrap: true, className: 'w-full py-2' });

  return (
    <Card {...card}>
      <div className="grid gap-4">
        <p className="m-0 text-ui text-ink-2">{t('intro')}</p>
        <div className="grid gap-3">
          {switches.map((item) => (
            <label key={item.key} className="flex min-h-11 cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                role="switch"
                className="mt-0.5 size-5 shrink-0"
                checked={item.checked}
                disabled={busy}
                onChange={(e) => void item.onChange(e.target.checked)}
              />
              <span className="grid gap-0.5">
                <span className="text-ui font-medium text-ink">{item.label}</span>
                <span className="text-meta text-ink-2">{item.help}</span>
              </span>
            </label>
          ))}
        </div>
        {failure}
        {emailNotVerified ? (
          <Alert
            stacked
            severity="warning"
            title={tAll(resendMessage)}
            action={
              resend === 'sent' ? undefined : (
                <Button variant="secondary" size="sm" onClick={() => void resendVerification()} loading={resend === 'sending'}>
                  {tAll(resend === 'sending' ? 'emailVerification.bannerSending' : 'emailVerification.bannerResend')}
                </Button>
              )
            }
          />
        ) : null}

        {url ? (
          <div className="grid gap-4 border-t border-line pt-4">
            <div className="grid justify-items-center gap-3">
              <QrCode
                url={url}
                label={tAll('animals.sheet.qrAlt', { name: animal.name })}
                className="w-full max-w-52 rounded-control border border-line"
                fallback={<p className="m-0 text-ui text-ink-2">{t('qrError')}</p>}
              />
              <p className="m-0 max-w-full text-center font-mono text-meta break-all text-ink-2 select-all">{url}</p>
            </div>
            <div className="@container grid gap-2">
              <Button
                wrap
                onClick={() => void share({ title: animal.name, text: t('shareText', { name: animal.name }), url })}
                iconStart={<Share2 size={18} strokeWidth={1.75} />}
              >
                {t('share')}
              </Button>
              <div className="grid gap-2 @md:grid-cols-2">
                <Button variant="secondary" wrap onClick={() => void copy(url)} iconStart={<Copy size={18} strokeWidth={1.75} />}>
                  {t('copy')}
                </Button>
                <Button variant="secondary" wrap onClick={() => void saveQr(url)} iconStart={<Download size={18} strokeWidth={1.75} />}>
                  {t('savePng')}
                </Button>
                <Link href={animalPosterPath(animal.id, 'etiquette')} className={secondary}>
                  <Printer size={18} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
                  {t('label')}
                </Link>
                {link.slug ? (
                  <Link href={publicAnimalPath(link.slug)} className={secondary}>
                    <Eye size={18} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
                    {t('view')}
                  </Link>
                ) : null}
              </div>
              <ShareStatus status={status} />
            </div>
            {renew}
          </div>
        ) : (
          <p className="m-0 text-meta text-ink-2">{t('disabledHint')}</p>
        )}
      </div>

      {confirmDialog}
    </Card>
  );
}
