'use client';

import { useTranslations } from 'next-intl';
import { Alert, Button } from '@/components/ui';
import { useParkedGuests, useResumeGuest } from './useParkedGuests';

/**
 * Personne n'est connecté, mais un carnet suivi sans compte attend sur cet appareil : on propose de le
 * reprendre avant d'en commencer un autre.
 */
export function ParkedGuestResume({ onResumed }: { onResumed?: () => void }) {
  const t = useTranslations('guest');
  const parked = useParkedGuests();
  const { resume, resuming, failure } = useResumeGuest();
  if (parked.length === 0) return failure === 'gone' ? <Alert severity="info" title={t('parkedGone')} /> : null;
  const last = parked[parked.length - 1];
  return (
    <Alert
      severity="info"
      title={last.animalName ? t('parkedTitleNamed', { name: last.animalName }) : t('parkedTitle')}
      action={
        <Button
          variant="secondary"
          size="sm"
          loading={resuming}
          onClick={async () => {
            if (await resume(last)) onResumed?.();
          }}
        >
          {t('parkedResume')}
        </Button>
      }
    >
      {failure === 'error' ? <span role="alert">{t('parkedError')}</span> : t('parkedResumeText')}
    </Alert>
  );
}

export default ParkedGuestResume;
