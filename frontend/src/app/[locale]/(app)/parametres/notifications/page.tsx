'use client';

import { useCallback, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { isGuestUser } from '@/lib/guest';
import { useIsNative } from '@/lib/platform';
import type { ReminderSettings } from '@/lib/reminder-settings';
import { Alert, Button, Skeleton, SkeletonGroup } from '@/components/ui';
import { GuestEntry } from '@/components/guest/GuestEntry';
import { CareFeedback } from '@/components/care/CareFeedback';
import type { CareFeedback as Feedback } from '@/components/care/useCareActions';
import { useReachability } from '@/components/care/useReachability';
import { useReminderSettings } from '@/components/care/useReminderSettings';
import { SettingsHeader } from '../_components/SettingsHeader';
import { DeliveryCard } from './_components/DeliveryCard';
import { PersonalRemindersCard } from './_components/PersonalRemindersCard';
import { ChannelCard, QuietHoursCard, SnoozeCard, TimeZoneCard } from './_components/ReceptionCards';

/** La seule page de réglage des rappels : où ils arrivent, quand, et ceux que l'on se donne. */
export default function NotificationsPage() {
  const t = useTranslations();
  const locale = useLocale();
  const native = useIsNative();
  const { user, token, isLoading } = useAuth();
  const session = user ? token : null;
  const reach = useReachability(session);
  const { settings, status, reload, save } = useReminderSettings(session);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const dismiss = useCallback(() => setFeedback(null), []);

  if (!isLoading && !user) return <GuestEntry />;

  const change = async (patch: Partial<ReminderSettings>) => {
    const ok = await save(patch);
    setFeedback((previous) => ({
      id: (previous?.id ?? 0) + 1,
      text: t(ok ? 'reminderSettings.saved' : 'reminderSettings.failed'),
      error: !ok,
    }));
    // Le canal et l'e-mail de secours changent ce qui arrive : l'état se relit.
    if (ok && ('deliveryChannel' in patch || 'emailFallback' in patch)) void reach.refresh();
    return ok;
  };
  const commit = (patch: Partial<ReminderSettings>) => void change(patch);

  return (
    <div className="cv-container grid gap-6 py-6 sm:py-8">
      <SettingsHeader title={t('notifications.pageTitle')} description={t('notifications.pageLead')} />
      {isLoading || !token || status === 'loading' ? (
        <SkeletonGroup label={t('common.loading')} className="grid gap-6 lg:grid-cols-12">
          <Skeleton shape="block" height={320} className="lg:col-span-7" />
          <Skeleton shape="block" height={320} className="lg:col-span-5" />
        </SkeletonGroup>
      ) : (
        <div className="grid items-start gap-6 *:min-w-0 lg:grid-cols-12">
          <div className="grid gap-6 *:min-w-0 lg:col-span-7">
            <DeliveryCard token={token} native={native} reach={reach} />
            {settings ? (
              <>
                <ChannelCard settings={settings} save={commit} capabilities={reach.capabilities} guest={isGuestUser(user)} />
                <PersonalRemindersCard settings={settings} save={change} />
              </>
            ) : (
              <Alert
                severity="warning"
                title={t('reminderSettings.loadFailed')}
                action={
                  <Button variant="secondary" size="sm" className="min-h-11" onClick={reload}>
                    {t('common.retry')}
                  </Button>
                }
              />
            )}
          </div>
          {settings ? (
            <div className="grid gap-6 *:min-w-0 lg:col-span-5">
              <QuietHoursCard settings={settings} save={commit} />
              <SnoozeCard settings={settings} save={commit} />
              <TimeZoneCard settings={settings} save={commit} locale={locale} />
            </div>
          ) : null}
        </div>
      )}
      <CareFeedback feedback={feedback} onDismiss={dismiss} />
    </div>
  );
}
