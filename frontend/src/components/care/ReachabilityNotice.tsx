'use client';

import { useCallback, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { api, ApiError } from '@/lib/api';
import { subscribeToPush } from '@/lib/web-push';
import { Alert, Button, buttonClasses } from '@/components/ui';
import { reachText, useReachability } from './useReachability';

const HIDDEN_KEY = 'captivia:reach-notice-hidden';
/** Qui préfère s'en passer n'est pas relancé avant un mois. */
const HIDDEN_MS = 30 * 86_400_000;

const listeners = new Set<() => void>();

function isHidden(): boolean {
  try {
    const at = Number(localStorage.getItem(HIDDEN_KEY));
    return at > 0 && Date.now() - at < HIDDEN_MS;
  } catch {
    return false;
  }
}

function hideNotice() {
  try {
    localStorage.setItem(HIDDEN_KEY, String(Date.now()));
  } catch {
    // stockage indisponible : le bandeau reviendra à la prochaine visite
  }
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/**
 * Prévient quand aucun rappel ne peut arriver, avec le geste qui convient à cet appareil. Rien
 * tant que l'état est inconnu, ni si la personne a choisi de s'en passer.
 */
export function ReachabilityNotice({ token }: { token: string | null }) {
  const t = useTranslations('care.reach');
  const { unreachable, fix, capabilities, refresh } = useReachability(token);
  const hidden = useSyncExternalStore(subscribe, isHidden, () => true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const enable = useCallback(async () => {
    if (!token) return;
    setBusy(true);
    const { status } = await subscribeToPush(token, capabilities?.publicKey ?? null);
    if (status === 'subscribed') await refresh();
    else setResult(status === 'denied' ? 'blocked' : 'enableFailed');
    setBusy(false);
  }, [token, capabilities, refresh]);

  const resend = useCallback(async () => {
    if (!token) return;
    setBusy(true);
    try {
      await api.resendVerification(token);
      setResult('linkSent');
    } catch (err) {
      setResult(err instanceof ApiError && err.status === 429 ? 'linkTooSoon' : 'linkFailed');
    }
    setBusy(false);
  }, [token]);

  if (!unreachable || !fix || hidden) return null;

  const settings = (
    <Link href="/parametres/notifications" className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'min-h-11' })}>
      {t('openSettings')}
    </Link>
  );
  const action =
    result === 'linkSent' ? null : fix === 'browser' && result !== 'blocked' ? (
      <Button size="sm" variant="secondary" className="min-h-11" loading={busy} onClick={() => void enable()}>
        {t('enable')}
      </Button>
    ) : fix === 'email' ? (
      <Button size="sm" variant="secondary" className="min-h-11" loading={busy} onClick={() => void resend()}>
        {t('resend')}
      </Button>
    ) : fix === 'account' ? (
      <Link href="/sauvegarder" className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'min-h-11' })}>
        {t('createAccount')}
      </Link>
    ) : (
      settings
    );

  return (
    <Alert
      severity="warning"
      title={t('title')}
      action={
        <div className="flex flex-wrap gap-2">
          {action}
          <Button size="sm" variant="quiet" className="min-h-11" onClick={hideNotice}>
            {t('hide')}
          </Button>
        </div>
      }
    >
      {result ? t(`result.${result}`) : t(`text.${reachText(fix, capabilities)}`)}
    </Alert>
  );
}
