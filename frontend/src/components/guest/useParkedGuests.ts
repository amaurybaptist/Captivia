'use client';

import { useCallback, useState, useSyncExternalStore } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError } from '@/lib/api';
import { resumeGuestSession } from '@/lib/guest';
import { forgetParkedGuest, PARKED_GUESTS_EVENT, PARKED_GUESTS_KEY, readParkedGuests, type ParkedGuest } from '@/lib/parked-guests';
import { readStorage } from '@/lib/session';

const NONE: ParkedGuest[] = [];
let cache: { raw: string | null; list: ParkedGuest[] } = { raw: null, list: NONE };

/** Même référence tant que le stockage ne change pas (contrat de `useSyncExternalStore`). */
function snapshot(): ParkedGuest[] {
  const raw = readStorage(PARKED_GUESTS_KEY);
  if (raw !== cache.raw) cache = { raw, list: raw ? readParkedGuests() : NONE };
  return cache.list;
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(PARKED_GUESTS_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(PARKED_GUESTS_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

/** Sessions sans compte gardées sur cet appareil (aucune au rendu serveur). */
export function useParkedGuests(): ParkedGuest[] {
  return useSyncExternalStore(subscribe, snapshot, () => NONE);
}

/**
 * « Reprendre sans compte » : rouvre la session mise de côté. Un compte ouvert sur l'appareil n'est
 * déconnecté qu'après la réponse, pour ne jamais se retrouver sans aucune session.
 */
export function useResumeGuest({ onGone }: { onGone?: () => void } = {}) {
  const { user, login, logout } = useAuth();
  const [resuming, setResuming] = useState(false);
  const [failure, setFailure] = useState<'gone' | 'error' | null>(null);

  const resume = useCallback(
    async (parked: ParkedGuest): Promise<boolean> => {
      setResuming(true);
      setFailure(null);
      try {
        const session = await resumeGuestSession(parked.refreshToken);
        if (user) logout();
        login(session.accessToken, session.user, session.refreshToken, { guestSettled: true });
        forgetParkedGuest(parked.refreshToken);
        return true;
      } catch (err) {
        const gone = err instanceof ApiError && (err.status === 401 || err.status === 400);
        if (gone) {
          forgetParkedGuest(parked.refreshToken);
          onGone?.();
        }
        setFailure(gone ? 'gone' : 'error');
        return false;
      } finally {
        setResuming(false);
      }
    },
    [user, login, logout, onGone],
  );

  return { resume, resuming, failure };
}
