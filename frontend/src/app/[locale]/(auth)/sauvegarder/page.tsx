'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { isGuestUser } from '@/lib/guest';
import { useNextPath, withNext } from '@/lib/return-path';
import { Alert, SkeletonGroup, Skeleton, buttonClasses } from '@/components/ui';
import { AuthFrame, AuthPanel } from '@/components/auth/AuthFrame';
import { CommonsPhoto } from '@/components/CommonsPhoto';
import { GuestEntry } from '@/components/guest/GuestEntry';
import { UpgradeGuestForm } from '@/components/guest/UpgradeGuestForm';
import { useGuestAnimalName } from '@/components/guest/useGuestAnimalName';

/** Ce qui suit l'invité dans son compte : le même utilisateur côté API, donc tout. */
function KeptPanel({ animalName }: { animalName?: string }) {
  const t = useTranslations('guest');
  const items = [t('keptRecord'), t('keptReminders'), t('keptSettings')];
  return (
    <AuthPanel photo="leopardGecko">
      <CommonsPhoto photo="leopardGecko" />
      <p className="m-0 mt-auto font-display text-h3 text-ink">
        {animalName ? t('keptTitleNamed', { name: animalName }) : t('keptTitle')}
      </p>
      <ul className="m-0 -mt-4 grid list-none p-0" aria-label={t('keptLabel')}>
        {items.map((item) => (
          <li key={item} className="flex items-start gap-3 border-t border-line py-3 text-ui text-ink-2">
            <svg viewBox="0 0 16 16" className="mt-1 size-4 shrink-0 text-ok" fill="none" aria-hidden="true">
              <path d="M3.2 8.4 6.4 11.4 12.8 4.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </AuthPanel>
  );
}

/**
 * « Sauvegardez vos données » : conversion de la session invité en compte, sans perte
 * (même utilisateur côté API). Sans session : l'accueil invité ; avec un compte : rien à faire.
 */
export default function SaveGuestDataPage() {
  const t = useTranslations('guest');
  const { user, isLoading } = useAuth();
  const next = useNextPath();
  const animalName = useGuestAnimalName();
  const [upgradedEmail, setUpgradedEmail] = useState<string | null>(null);
  const guest = isGuestUser(user);

  if (isLoading) {
    return (
      <div className="cv-container py-12">
        <SkeletonGroup label={t('entryStarting')} className="grid max-w-md gap-4">
          <Skeleton width="70%" height={40} />
          <Skeleton shape="block" height={320} />
        </SkeletonGroup>
      </div>
    );
  }

  if (!user) return <GuestEntry />;

  const done = Boolean(upgradedEmail) || !guest;

  return (
    <AuthFrame
      title={done ? t('upgradeDoneTitle') : t('upgradeTitle')}
      lead={done ? undefined : animalName ? t('upgradeIntroNamed', { name: animalName }) : t('upgradeIntro')}
      photo="leopardGecko"
      aside={<KeptPanel animalName={animalName} />}
    >
      {done ? (
        <div className="grid gap-6">
          <Alert
            severity="info"
            title={upgradedEmail ? t('upgradeSuccess', { email: upgradedEmail }) : t('upgradeAlreadyAccount', { email: user.email ?? '' })}
          />
          <Link href={next ?? '/mes-animaux'} className={buttonClasses({ size: 'lg', fullWidth: true })}>
            {next ? t('upgradeResume') : t('upgradeBack')}
          </Link>
        </div>
      ) : (
        <div className="grid gap-6">
          <p className="m-0 text-ui text-ink-2">
            {t('upgradeGains')}
            {user.guestRetentionDays ? ` ${t('retention', { days: user.guestRetentionDays })}` : null}
          </p>
          <UpgradeGuestForm onUpgraded={setUpgradedEmail} />
          <p className="m-0 border-t border-line pt-6 text-ui text-ink-2">
            {t('upgradeHasAccount')}{' '}
            <Link href={withNext('/login', next)} className="font-medium text-accent-text underline underline-offset-2">
              {t('upgradeLogin')}
            </Link>
          </p>
        </div>
      )}
    </AuthFrame>
  );
}
