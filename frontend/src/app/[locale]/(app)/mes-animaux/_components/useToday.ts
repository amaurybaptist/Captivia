'use client';

import { useEffect, useState } from 'react';

/**
 * Horloge d'un écran qui reste ouvert : relue chaque minute et au retour au premier plan, pour qu'un
 * rendez-vous passé ou un changement de jour se voie sans recharger.
 */
export function useToday(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') setNow(new Date());
    };
    document.addEventListener('visibilitychange', refresh);
    const timer = setInterval(refresh, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      clearInterval(timer);
    };
  }, []);
  return now;
}
