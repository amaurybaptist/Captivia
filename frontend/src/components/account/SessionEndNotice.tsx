'use client';

import { useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui';
import { readSessionEnd, type SessionEnd } from '@/lib/session-end';

let cache: { raw: string; value: SessionEnd | null } = { raw: '', value: null };
/** Même référence tant que la note ne change pas (contrat de `useSyncExternalStore`). */
function snapshot(): SessionEnd | null {
  const value = readSessionEnd();
  const raw = JSON.stringify(value);
  if (raw !== cache.raw) cache = { raw, value };
  return cache.value;
}

/** Note « votre session a pris fin », lue après l'hydratation ; null sinon. */
export function useSessionEnd(): SessionEnd | null {
  return useSyncExternalStore(() => () => undefined, snapshot, () => null);
}

/** Explique pourquoi l'écran de connexion s'affiche alors que la personne était connectée. */
export function SessionEndNotice({ note }: { note: SessionEnd }) {
  const t = useTranslations('sessions');
  if (note.guest) return <Alert severity="info" title={t('endedGuestTitle')}>{t('endedGuestText')}</Alert>;
  return note.reason === 'everywhere' ? (
    <Alert severity="info" title={t('endedEverywhereTitle')}>{note.email ? t('endedEverywhereText', { email: note.email }) : null}</Alert>
  ) : (
    <Alert severity="info" title={t('endedTitle')}>{note.email ? t('endedText', { email: note.email }) : null}</Alert>
  );
}

export default SessionEndNotice;
