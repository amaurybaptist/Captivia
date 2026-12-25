'use client';

import { useEffect, useRef } from 'react';

/**
 * Relit une donnée à intervalle régulier, seulement quand l'écran est visible et le réseau là. Revenir
 * sur la page relit tout de suite. Pas de connexion permanente : la batterie passe avant la seconde près.
 */
export function useVisibleInterval(run: () => void, ms: number, enabled = true): void {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    if (!enabled) return;
    const tick = () => {
      if (document.visibilityState !== 'hidden' && navigator.onLine !== false) latest.current();
    };
    const timer = window.setInterval(tick, ms);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('online', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('online', tick);
    };
  }, [ms, enabled]);
}
