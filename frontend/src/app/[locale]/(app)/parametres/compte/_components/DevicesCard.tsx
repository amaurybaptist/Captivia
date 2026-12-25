'use client';

import { useCallback, useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { api, ApiError, type DeviceSession } from '@/lib/api';
import { localDayKey } from '@/lib/dates';
import { focusField } from '@/lib/focus-error';
import { Alert, Badge, Button, Card, Modal, Skeleton, SkeletonGroup } from '@/components/ui';

/** Noms propres, non traduits. iPhone et iPad se présentent de la même façon : voir `osIos`. */
const OS_NAMES: Record<string, string> = {
  android: 'Android',
  windows: 'Windows',
  macos: 'Mac',
  linux: 'Linux',
  chromeos: 'ChromeOS',
};
const BROWSER_NAMES: Record<string, string> = {
  chrome: 'Chrome',
  safari: 'Safari',
  firefox: 'Firefox',
  edge: 'Edge',
  opera: 'Opera',
  samsung: 'Samsung Internet',
};
/** Au-delà, la liste se déplie : les vieux navigateurs oubliés ne noient pas les appareils utiles. */
const FOLDED = 5;
const STATUS_ID = 'sessions-status';
const revokeId = (session: DeviceSession) => `revoke-${session.id}`;

function useDeviceName() {
  const t = useTranslations('sessions');
  return ({ device }: DeviceSession): string => {
    const os = device.os === 'ios' ? t('osIos') : device.os ? (OS_NAMES[device.os] ?? null) : null;
    const browser = device.app ? t('appName') : device.browser ? (BROWSER_NAMES[device.browser] ?? null) : null;
    if (browser && os) return t('deviceOn', { browser, os });
    return browser ?? os ?? t('deviceUnknown');
  };
}

/** Appareils connectés : les reconnaître, en déconnecter un, ou tous. */
export function DevicesCard({ onLoggedOutEverywhere }: { onLoggedOutEverywhere: () => void }) {
  const t = useTranslations('sessions');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const { token, logoutAll } = useAuth();
  const nameOf = useDeviceName();
  const [sessions, setSessions] = useState<DeviceSession[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [unfolded, setUnfolded] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    await api.getSessions(token).then(
      (list) => {
        setSessions([...list].sort((a, b) => Number(b.current) - Number(a.current)));
        setLoadFailed(false);
      },
      () => setLoadFailed(true),
    );
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const lastActive = (iso: string): string => {
    const at = new Date(iso);
    if (localDayKey(at) === localDayKey(new Date())) return t('activeToday');
    return t('activeOn', { date: new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(at) });
  };

  const revoke = async (session: DeviceSession) => {
    if (!token) return;
    setMessage(null);
    setRevoking(session.id);
    try {
      await api.revokeSession(token, session.id);
      setMessage({ ok: true, text: t('revoked', { device: nameOf(session) }) });
      setSessions((list) => list?.filter((s) => s.id !== session.id) ?? null);
      focusField(STATUS_ID);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        // Déjà déconnecté entre-temps : la liste est relue.
        void load();
      } else {
        setMessage({ ok: false, text: t('revokeError') });
      }
    } finally {
      setRevoking(null);
    }
  };

  const everywhere = async () => {
    setLogoutError('');
    setLoggingOut(true);
    try {
      await logoutAll();
      onLoggedOutEverywhere();
    } catch {
      setLogoutError(t('logoutAllError'));
      setLoggingOut(false);
    }
  };

  const visible = sessions && !unfolded ? sessions.slice(0, FOLDED) : sessions;
  const hiddenCount = sessions && visible ? sessions.length - visible.length : 0;

  return (
    <Card as="section" title={t('title')} titleId="sessions-title">
      <p className="m-0 text-ui text-ink-2">{t('intro')}</p>

      {loadFailed ? (
        <Alert
          severity="warning"
          className="mt-4"
          title={t('loadError')}
          action={
            <Button variant="secondary" size="sm" onClick={() => void load()}>
              {t('retry')}
            </Button>
          }
        />
      ) : null}

      {!sessions && !loadFailed ? (
        <SkeletonGroup label={tCommon('loading')} className="mt-4 grid gap-3">
          <Skeleton shape="block" height={52} />
          <Skeleton shape="block" height={52} />
        </SkeletonGroup>
      ) : null}

      {visible && visible.length > 0 ? (
        <ul className="m-0 mt-4 grid list-none p-0" aria-labelledby="sessions-title">
          {visible.map((session) => (
            <li key={session.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line py-3">
              <div className="grid min-w-0 gap-0.5">
                <span className="font-medium text-ink">{nameOf(session)}</span>
                <span className="text-ui text-ink-2">{lastActive(session.lastActiveAt)}</span>
              </div>
              {session.current ? (
                <Badge tone="accent" dot>
                  {t('current')}
                </Badge>
              ) : (
                <Button
                  id={revokeId(session)}
                  variant="secondary"
                  size="sm"
                  loading={revoking === session.id}
                  onClick={() => void revoke(session)}
                  aria-label={t('revokeDevice', { device: nameOf(session) })}
                >
                  {t('revoke')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {hiddenCount > 0 ? (
        <Button
          variant="quiet"
          size="sm"
          onClick={() => {
            setUnfolded(true);
            if (sessions) focusField(revokeId(sessions[FOLDED]));
          }}
        >
          {t('showAll', { count: hiddenCount })}
        </Button>
      ) : null}

      <p
        id={STATUS_ID}
        role="status"
        tabIndex={-1}
        className={message ? `m-0 mt-2 text-ui font-medium ${message.ok ? 'text-ink' : 'text-danger'}` : 'sr-only'}
      >
        {message?.text}
      </p>

      <div className="mt-4 grid justify-items-start gap-3 border-t border-line pt-5">
        <p className="m-0 text-ui text-ink-2">{t('unknownHelp')}</p>
        <Button variant="secondary" wrap onClick={() => setConfirming(true)}>
          {t('logoutAllButton')}
        </Button>
      </div>

      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        variant="alertdialog"
        size="md"
        title={t('logoutAllConfirmTitle')}
        description={t('logoutAllDescription')}
        dismissible={!loggingOut}
        hideCloseButton
      >
        <div className="grid gap-5">
          <p className="m-0 text-ui text-ink-2">{t('accessRevokedNotice')}</p>
          {logoutError ? (
            <p role="alert" className="m-0 text-ui font-medium text-danger">
              {logoutError}
            </p>
          ) : null}
          <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setConfirming(false)} disabled={loggingOut}>
              {tCommon('cancel')}
            </Button>
            <Button variant="danger" loading={loggingOut} onClick={() => void everywhere()}>
              {t('logoutAllConfirm')}
            </Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}

export default DevicesCard;
