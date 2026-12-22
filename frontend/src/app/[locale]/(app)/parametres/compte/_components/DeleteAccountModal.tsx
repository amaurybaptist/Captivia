'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { api, INVALID_PASSWORD_CODE, type SubscriptionStatusView } from '@/lib/api';
import { AccountApiError, deleteMyAccount } from '@/lib/account-api';
import { focusField } from '@/lib/focus-error';
import { isGuestUser } from '@/lib/guest';
import { PasswordField } from '@/components/auth/PasswordField';
import { Alert, Button, ExternalLink, Modal, buttonClasses } from '@/components/ui';

const STORE_NAMES: Partial<Record<string, string>> = { APPLE: 'App Store', GOOGLE: 'Google Play' };

export interface DeleteAccountModalProps {
  onClose: () => void;
  onDeleted: () => void;
}

/**
 * Suppression définitive. Le store continue de débiter un abonnement que l'on n'a pas arrêté chez lui :
 * c'est dit ici, avec le lien, avant la confirmation.
 */
export function DeleteAccountModal({ onClose, onDeleted }: DeleteAccountModalProps) {
  const t = useTranslations();
  const { user, token } = useAuth();
  const guest = isGuestUser(user);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [subscription, setSubscription] = useState<SubscriptionStatusView | 'unknown' | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (guest || !token) return;
    let cancelled = false;
    api
      .getSubscription(token)
      .then((status) => !cancelled && setSubscription(status))
      .catch(() => !cancelled && setSubscription('unknown'));
    return () => {
      cancelled = true;
    };
  }, [guest, token]);

  const known = subscription && subscription !== 'unknown' ? subscription : null;
  const store = known?.source ? STORE_NAMES[known.source] : undefined;
  // Terminé pour de bon : plus rien à résilier. Dans le doute (annulé, paiement en échec), on prévient.
  const billed = Boolean(store && known?.status !== 'EXPIRED' && known?.status !== 'REFUNDED');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (!guest && !password) {
      setError(t('account.modalPasswordRequired'));
      return focusField('delete-password');
    }
    setError('');
    setDeleting(true);
    try {
      await deleteMyAccount(token, guest ? undefined : password);
      onDeleted();
    } catch (err) {
      const code = err instanceof AccountApiError ? err.code : undefined;
      setError(
        t(
          code === INVALID_PASSWORD_CODE
            ? 'account.modalWrongPassword'
            : code === 'TOO_MANY_ATTEMPTS'
              ? 'account.tooManyPasswords'
              : 'account.modalError',
        ),
      );
      setDeleting(false);
      if (!guest) focusField('delete-password');
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      variant="alertdialog"
      size="md"
      title={t(guest ? 'account.modalTitleGuest' : 'account.modalTitle')}
      description={t(guest ? 'account.modalWarningGuest' : 'account.modalWarning')}
      dismissible={!deleting}
      hideCloseButton
      initialFocusRef={guest ? undefined : inputRef}
    >
      <form onSubmit={submit} className="grid gap-5" noValidate>
        {billed && store ? (
          <Alert
            severity="warning"
            title={t('account.modalSubscriptionTitle', { store })}
            action={
              known?.manageUrl ? (
                <ExternalLink href={known.manageUrl} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
                  {t('subscription.manage')}
                </ExternalLink>
              ) : undefined
            }
          >
            {t('account.modalSubscriptionText', { store })}
          </Alert>
        ) : null}
        {subscription === 'unknown' ? <Alert severity="info" title={t('account.modalSubscriptionUnknown')} /> : null}

        {guest ? null : (
          <PasswordField
            id="delete-password"
            label={t('account.modalPasswordLabel')}
            value={password}
            onChange={setPassword}
            error={error || undefined}
            autoComplete="current-password"
            disabled={deleting}
            inputRef={inputRef}
          />
        )}
        {guest && error ? (
          <p role="alert" className="m-0 text-ui font-medium text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={deleting}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" variant="danger" loading={deleting}>
            {deleting ? t('account.modalDeleting') : t('account.modalConfirm')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default DeleteAccountModal;
