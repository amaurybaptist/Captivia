'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { setFlash } from '@/lib/flash';
import { isGuestUser } from '@/lib/guest';
import { loginHref } from '@/lib/return-path';
import { GuestFeatureNote } from '@/components/guest/GuestFeatureNote';
import { GuestSaveBanner } from '@/components/guest/GuestSaveBanner';
import { useGuestAnimalName } from '@/components/guest/useGuestAnimalName';
import { Button, Card, Skeleton, SkeletonGroup, Toast } from '@/components/ui';
import { SettingsHeader } from '../_components/SettingsHeader';
import { DataCard } from './_components/DataCard';
import { DevicesCard } from './_components/DevicesCard';
import { ParkedGuestsCard } from './_components/ParkedGuestsCard';
import { PasswordCard } from './_components/PasswordCard';
import { ProfileCard } from './_components/ProfileCard';

function LegalLinks({ guest }: { guest: boolean }) {
  const t = useTranslations('account');
  const links = [
    { href: '/confidentialite', label: t('privacyLink') },
    { href: '/cgu', label: t('termsLink') },
    { href: '/suppression-compte', label: t(guest ? 'deletionHelpLinkGuest' : 'deletionHelpLink') },
  ];
  return (
    <ul className="m-0 grid list-none p-0 text-ui">
      {links.map((link) => (
        <li key={link.href}>
          <Link href={link.href} className="inline-flex min-h-11 items-center text-accent-text underline underline-offset-2">
            {link.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function ComptePage() {
  const t = useTranslations();
  const router = useRouter();
  const { user, isLoading, logout } = useAuth();
  const [toast, setToast] = useState<string | null>(null);
  const animalName = useGuestAnimalName();
  // Départ voulu (suppression, déconnexion partout) : la page a déjà choisi où aller.
  const [leaving, setLeaving] = useState(false);
  const guest = isGuestUser(user);

  useEffect(() => {
    if (!isLoading && !user && !leaving) router.push(loginHref());
  }, [user, isLoading, router, leaving]);

  const closeToast = useCallback(() => setToast(null), []);

  if (isLoading || !user) {
    return (
      <div className="cv-container py-6 sm:py-8">
        <SkeletonGroup label={t('common.loading')} className="grid gap-6">
          <Skeleton width="35%" height={40} />
          <div className="grid gap-6 md:grid-cols-12">
            <div className="grid gap-6 md:col-span-8">
              <Skeleton shape="block" height={220} />
              <Skeleton shape="block" height={160} />
            </div>
            <Skeleton shape="block" height={180} className="md:col-span-4" />
          </div>
        </SkeletonGroup>
      </div>
    );
  }

  return (
    <div className="cv-container grid gap-6 py-6 sm:py-8">
      <SettingsHeader title={t('account.pageTitle')} description={t(guest ? 'account.pageLeadGuest' : 'account.pageLead')} />
      <GuestSaveBanner dismissible={false} animalName={animalName} />

      <div className="grid gap-6 md:grid-cols-12">
        <div className="grid min-w-0 content-start gap-6 md:col-span-8">
          <ProfileCard user={user} />

          {/* Un invité n'a ni mot de passe, ni plusieurs appareils : tout déconnecter perdrait ses données. */}
          {guest ? (
            <GuestFeatureNote hideAction>{t('guest.passwordNote')}</GuestFeatureNote>
          ) : (
            <>
              <ParkedGuestsCard onClaimed={(name) => setToast(t('guest.claimed', { name }))} />
              <PasswordCard onChanged={() => setToast(t('common.passwordChanged'))} />
              <DevicesCard
                onLoggedOutEverywhere={() => {
                  setLeaving(true);
                  router.replace('/login');
                }}
              />
            </>
          )}

          <DataCard
            onExported={() => setToast(t('account.exportSuccess'))}
            onDeleted={() => {
              setLeaving(true);
              setFlash({ key: guest ? 'account.deletedNoticeGuest' : 'account.deletedNotice' });
              logout();
              router.replace('/');
            }}
          />
        </div>

        <aside className="grid min-w-0 content-start gap-6 md:col-span-4">
          {/* Pas de déconnexion pour un invité : la session est son seul accès à ses données. */}
          {guest ? null : (
            <Card tone="sunken" className="grid gap-4">
              <h2 className="m-0 font-display text-h4 font-semibold text-ink">{t('account.thisDeviceTitle')}</h2>
              <p className="m-0 text-ui break-words text-ink-2">{t('account.thisDeviceText', { email: user.email ?? '' })}</p>
              <Button variant="secondary" onClick={logout} fullWidth>
                {t('common.logout')}
              </Button>
            </Card>
          )}
          <LegalLinks guest={guest} />
        </aside>
      </div>

      {toast ? <Toast message={toast} type="success" onClose={closeToast} /> : null}
    </div>
  );
}
