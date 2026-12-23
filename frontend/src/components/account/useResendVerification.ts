'use client';

import { useCallback, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { api, ApiError } from '@/lib/api';

export type ResendState = 'idle' | 'sending' | 'sent' | 'tooSoon' | 'error';

/** Clé (`emailVerification.*`) du résultat à afficher. */
export const RESEND_MESSAGES: Partial<Record<ResendState, string>> = {
  sent: 'bannerSent',
  tooSoon: 'bannerTooSoon',
  error: 'bannerError',
};

/** Renvoi de l'e-mail de confirmation (bandeau, page Compte, lien expiré). */
export function useResendVerification() {
  const { token, reloadUser } = useAuth();
  const [state, setState] = useState<ResendState>('idle');

  const resend = useCallback(async () => {
    if (!token) return;
    setState('sending');
    try {
      const result = await api.resendVerification(token);
      // Confirmée entre-temps sur un autre appareil : le profil est relu, le bandeau disparaît.
      if (result?.alreadyVerified) void reloadUser();
      setState('sent');
    } catch (err) {
      setState(err instanceof ApiError && err.status === 429 ? 'tooSoon' : 'error');
    }
  }, [token, reloadUser]);

  return { state, resend };
}
