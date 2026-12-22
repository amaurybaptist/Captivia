'use client';

import { useCallback, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError } from '@/lib/api';
import { startGuestSession } from '@/lib/guest';
import { tokenStorage } from '@/lib/platform';
import { REFRESH_TOKEN_KEY, TOKEN_KEY, USER_KEY, readStorage } from '@/lib/session';

/**
 * « Essayer sans compte » : crée la session invité (POST /auth/guest) et l'ouvre comme une
 * connexion (mêmes jetons, même stockage). Renvoie `true` si la session est ouverte.
 */
export function useStartGuest() {
  const t = useTranslations();
  const locale = useLocale();
  const { login } = useAuth();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');

  const start = useCallback(async (): Promise<boolean> => {
    setStarting(true);
    setError('');
    try {
      // Une session de l'appareil encore en cours de lecture (app native) ou de renouvellement ne se
      // remplace pas : un invité n'a aucun autre moyen de retrouver ses animaux. AuthContext la termine.
      await tokenStorage.settled();
      if ([TOKEN_KEY, REFRESH_TOKEN_KEY, USER_KEY].every((key) => readStorage(key))) return true;
      const session = await startGuestSession(locale);
      login(session.accessToken, session.user, session.refreshToken);
      return true;
    } catch (err) {
      setError(err instanceof ApiError && err.status === 429 ? t('guest.startTooMany') : t('guest.startError'));
      return false;
    } finally {
      setStarting(false);
    }
  }, [locale, login, t]);

  return { start, starting, error };
}
