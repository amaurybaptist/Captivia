'use client';

import { useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { api, ApiError } from '@/lib/api';
import { sendTestReminder } from '@/lib/local-reminders';
import { ReminderSettingsError, sendTestNotification } from '@/lib/reminder-settings';
import { needsHomeScreen } from '@/lib/web-app';
import { subscribeToPush, unsubscribeFromPush } from '@/lib/web-push';
import { Alert, Button, Card, Skeleton, SkeletonGroup, buttonClasses } from '@/components/ui';
import { NativeRemindersCard } from '@/components/native/NativeRemindersCard';
import { reachText, type ReachabilityState } from '@/components/care/useReachability';

interface Props {
  token: string;
  native: boolean;
  reach: ReachabilityState;
}

function Row({ name, text, action }: { name: string; text: ReactNode; action?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-3 first:border-t-0 first:pt-0">
      <div className="min-w-0 flex-[1_1_14rem]">
        <p className="m-0 font-medium text-ink">{name}</p>
        <p className="m-0 text-ui text-ink-2">{text}</p>
      </div>
      {action}
    </li>
  );
}

/** Où arrivent les rappels, le bouton pour y remédier, et un essai qui dit ce qui est vraiment parti. */
export function DeliveryCard({ token, native, reach }: Props) {
  const t = useTranslations('reminderSettings.delivery');
  const tReach = useTranslations('care.reach');
  const tAll = useTranslations();
  const locale = useLocale();
  const { user } = useAuth();
  const { capabilities, pushStatus, status, unreachable, fix, refresh } = reach;
  const [busy, setBusy] = useState<'push' | 'email' | 'test' | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const say = (key: string, error = false) => setMessage({ text: t(key), error });

  const togglePush = async (enable: boolean) => {
    setBusy('push');
    setMessage(null);
    if (enable) {
      const result = await subscribeToPush(token, capabilities?.publicKey ?? null);
      if (result.status === 'error') say('pushFailed', true);
    } else if (!(await unsubscribeFromPush(token))) say('pushFailed', true);
    await refresh();
    setBusy(null);
  };

  const resend = async () => {
    setBusy('email');
    try {
      await api.resendVerification(token);
      setMessage({ text: tReach('result.linkSent'), error: false });
    } catch (err) {
      const soon = err instanceof ApiError && err.status === 429;
      setMessage({ text: tReach(soon ? 'result.linkTooSoon' : 'result.linkFailed'), error: true });
    }
    setBusy(null);
  };

  const test = async () => {
    setBusy('test');
    setMessage(null);
    try {
      // Dans l'app, les rappels viennent du téléphone lui-même : c'est lui que l'on essaie.
      if (native && (await sendTestReminder({ title: t('testTitle'), body: t('testBody') }))) {
        say('testLocal');
      } else {
        const { push, email } = await sendTestNotification(token);
        say(push && email ? 'testBoth' : push ? 'testPush' : email ? 'testEmail' : 'testNone', !push && !email);
      }
    } catch (err) {
      say(err instanceof ReminderSettingsError && err.status === 429 ? 'testTooSoon' : 'testFailed', true);
    }
    setBusy(null);
  };

  if (status === 'loading' && !capabilities) {
    return (
      <Card as="section" title={t('title')} titleId="delivery-title">
        <SkeletonGroup label={tAll('common.loading')} className="grid gap-3">
          <Skeleton width="80%" />
          <Skeleton width="60%" />
        </SkeletonGroup>
      </Card>
    );
  }
  if (!capabilities) {
    return (
      <Card as="section" title={t('title')} titleId="delivery-title">
        <Alert
          severity="warning"
          title={t('error')}
          action={
            <Button variant="secondary" size="sm" className="min-h-11" onClick={() => void refresh()}>
              {tAll('common.retry')}
            </Button>
          }
        />
      </Card>
    );
  }

  const { reachability } = capabilities;
  const subscribed = pushStatus === 'subscribed' || pushStatus === 'paused';
  const otherBrowsers = Math.max(0, reachability.browsers - (subscribed ? 1 : 0));
  const others = [
    otherBrowsers > 0 ? t('browsers', { count: otherBrowsers }) : null,
    reachability.phones > 0 ? t('phones', { count: reachability.phones }) : null,
  ].filter((part): part is string => part !== null);

  const browser =
    pushStatus === 'subscribed'
      ? 'browserOn'
      : pushStatus === 'denied'
        ? 'browserBlocked'
        : pushStatus === 'unsubscribed'
          ? 'browserOff'
          : needsHomeScreen()
            ? 'browserHomeScreen'
            : pushStatus === 'unavailable' || pushStatus === 'paused'
              ? 'browserUnavailable'
              : 'browserUnsupported';

  return (
    <>
      {native ? <NativeRemindersCard onChange={() => void refresh()} /> : null}
      <Card as="section" title={t('title')} titleId="delivery-title">
        <div className="grid gap-4">
          {unreachable && fix ? (
            <Alert severity="warning" title={tReach('title')}>
              {tReach(`text.${reachText(fix, capabilities)}`)}
            </Alert>
          ) : null}
          <ul className="m-0 grid list-none p-0">
            {!native ? (
              <Row
                name={t('browser')}
                text={t(browser)}
                action={
                  subscribed ? (
                    <Button variant="secondary" size="sm" className="min-h-11" loading={busy === 'push'} onClick={() => void togglePush(false)}>
                      {t('disable')}
                    </Button>
                  ) : pushStatus === 'unsubscribed' ? (
                    <Button size="sm" className="min-h-11" loading={busy === 'push'} onClick={() => void togglePush(true)}>
                      {t('enable')}
                    </Button>
                  ) : undefined
                }
              />
            ) : null}
            {others.length > 0 ? (
              <Row name={t('others')} text={new Intl.ListFormat(locale, { type: 'conjunction' }).format(others)} />
            ) : null}
            <Row
              name={t('email')}
              text={
                reachability.email === 'none'
                  ? t('emailNone')
                  : !capabilities.email
                    ? t('emailUnavailable')
                    : reachability.email === 'unverified'
                      ? t('emailUnverified')
                      : t(reachability.effectiveChannel !== 'push' ? 'emailOn' : reachability.emailFallback ? 'emailFallback' : 'emailOff', {
                          address: user?.email ?? '',
                        })
              }
              action={
                reachability.email === 'none' ? (
                  <Link href="/sauvegarder" className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'min-h-11' })}>
                    {tReach('createAccount')}
                  </Link>
                ) : capabilities.email && reachability.email === 'unverified' ? (
                  <Button variant="secondary" size="sm" className="min-h-11" loading={busy === 'email'} onClick={() => void resend()}>
                    {tReach('resend')}
                  </Button>
                ) : undefined
              }
            />
          </ul>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-4">
            <Button variant="secondary" loading={busy === 'test'} onClick={() => void test()}>
              {t('test')}
            </Button>
            <p role="status" aria-live="polite" className={`m-0 min-w-0 flex-[1_1_12rem] text-ui ${message?.error ? 'text-danger' : 'text-ink-2'}`}>
              {message?.text ?? t('testHint')}
            </p>
          </div>
        </div>
      </Card>
    </>
  );
}
