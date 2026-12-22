'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError } from '@/lib/api';
import { ANIMAL_LIMIT_CODE, claimGuest, GUEST_SESSION_INVALID_CODE } from '@/lib/guest';
import { forgetParkedGuest, type ParkedGuest } from '@/lib/parked-guests';
import { useParkedGuests, useResumeGuest } from '@/components/guest/useParkedGuests';
import { Alert, Button, Card, buttonClasses } from '@/components/ui';

function ParkedGuestRow({ parked, onClaimed, onGone }: { parked: ParkedGuest; onClaimed: (name: string) => void; onGone: () => void }) {
  const t = useTranslations('guest');
  const locale = useLocale();
  const router = useRouter();
  const { token } = useAuth();
  const { resume, resuming, failure } = useResumeGuest({ onGone });
  const [claiming, setClaiming] = useState(false);
  const [refusal, setRefusal] = useState<'full' | 'error' | null>(null);
  const until = new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(new Date(parked.expiresAt));

  const claim = async () => {
    if (!token) return;
    setRefusal(null);
    setClaiming(true);
    try {
      const animals = await claimGuest(token, parked.refreshToken);
      forgetParkedGuest(parked.refreshToken);
      if (animals.length > 0) onClaimed(animals.map((a) => a.name).join(', '));
      else onGone();
    } catch (err) {
      if (err instanceof ApiError && err.code === ANIMAL_LIMIT_CODE) setRefusal('full');
      else if (err instanceof ApiError && err.code === GUEST_SESSION_INVALID_CODE) {
        forgetParkedGuest(parked.refreshToken);
        onGone();
      } else setRefusal('error');
    } finally {
      setClaiming(false);
    }
  };

  return (
    <li className="grid gap-3 border-t border-line py-4 first:border-t-0 first:pt-0">
      <div className="grid gap-0.5">
        <span className="font-medium text-ink">{parked.animalName ?? t('parkedUnnamed')}</span>
        <span className="text-ui text-ink-2">{t('parkedUntil', { date: until })}</span>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" size="sm" wrap loading={claiming} disabled={resuming} onClick={() => void claim()}>
          {t('parkedClaim')}
        </Button>
        <Button
          variant="quiet"
          size="sm"
          wrap
          loading={resuming}
          disabled={claiming}
          onClick={async () => {
            if (await resume(parked)) router.push('/mes-animaux');
          }}
        >
          {t('parkedSwitch')}
        </Button>
      </div>
      {refusal === 'full' ? (
        <Alert
          severity="info"
          title={t('parkedFull')}
          action={
            <Link href="/parametres/abonnement" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
              {t('parkedPlans')}
            </Link>
          }
        />
      ) : null}
      {refusal === 'error' || failure ? (
        <p role="alert" className="m-0 text-ui font-medium text-danger">
          {t('parkedError')}
        </p>
      ) : null}
    </li>
  );
}

/** Animal suivi sans compte, gardé sur l'appareil à la connexion faute de place : le rattacher ou le reprendre. */
export function ParkedGuestsCard({ onClaimed }: { onClaimed: (name: string) => void }) {
  const t = useTranslations('guest');
  const parked = useParkedGuests();
  const [gone, setGone] = useState(false);
  if (parked.length === 0) return gone ? <Alert severity="info" title={t('parkedGone')} /> : null;
  return (
    <Card as="section" title={t('parkedCardTitle')} titleId="parked-title">
      <p className="m-0 mb-4 text-ui text-ink-2">{t('parkedCardText')}</p>
      <ul className="m-0 grid list-none p-0">
        {parked.map((guest) => (
          <ParkedGuestRow key={guest.refreshToken} parked={guest} onClaimed={onClaimed} onGone={() => setGone(true)} />
        ))}
      </ul>
      {gone ? <Alert severity="info" title={t('parkedGone')} /> : null}
    </Card>
  );
}

export default ParkedGuestsCard;
