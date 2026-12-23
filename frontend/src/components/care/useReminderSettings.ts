'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { loadReminderSettings, saveReminderSettings, type ReminderSettings } from '@/lib/reminder-settings';

export interface ReminderSettingsState {
  settings: ReminderSettings | null;
  status: 'loading' | 'ready' | 'error';
  reload: () => void;
  /** Enregistre un changement ; rend faux si l'API l'a refusé (l'écran revient alors à la valeur gardée). */
  save: (patch: Partial<ReminderSettings>) => Promise<boolean>;
}

/**
 * Réglages des rappels, enregistrés à chaque changement. Les envois se suivent un par un et ne
 * portent que ce qui change : deux réglages modifiés coup sur coup ne s'écrasent pas.
 */
export function useReminderSettings(token: string | null): ReminderSettingsState {
  const [settings, setSettings] = useState<ReminderSettings | null>(null);
  const [status, setStatus] = useState<ReminderSettingsState['status']>('loading');
  const [attempt, setAttempt] = useState(0);
  const saved = useRef<ReminderSettings | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    loadReminderSettings(token, { fresh: true })
      .then((next) => {
        if (cancelled) return;
        saved.current = next;
        setSettings(next);
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [token, attempt]);

  const reload = useCallback(() => {
    setStatus('loading');
    setAttempt((n) => n + 1);
  }, []);

  const save = useCallback(
    async (patch: Partial<ReminderSettings>) => {
      if (!token) return false;
      setSettings((previous) => (previous ? { ...previous, ...patch } : previous));
      pending.current++;
      const sent = queue.current.then(() => saveReminderSettings(token, patch));
      queue.current = sent.catch(() => undefined);
      try {
        saved.current = await sent;
        return true;
      } catch {
        return false;
      } finally {
        pending.current--;
        // La réponse du serveur ne remplace l'écran qu'une fois tous les changements partis.
        if (pending.current === 0) setSettings(saved.current);
      }
    },
    [token],
  );

  return { settings, status, reload, save };
}
