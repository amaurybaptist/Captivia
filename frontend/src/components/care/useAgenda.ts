'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale } from 'next-intl';
import { fetchAgenda, patchAgenda, type AgendaItem, type AgendaQuery, type AgendaResponse } from '@/lib/agenda';
import { TIME_ZONE_CHANGED_EVENT } from '@/lib/care-events';

/** Au retour sur un écran resté ouvert, l'agenda est relu s'il a plus de cinq minutes. */
const STALE_MS = 5 * 60_000;

export type AgendaPatches = ReadonlyMap<string, Partial<AgendaItem>>;

export interface AgendaState {
  agenda: AgendaResponse | null;
  status: 'loading' | 'ready' | 'error';
  /** Rechargement en cours alors qu'un agenda est déjà affiché. */
  refreshing: boolean;
  reload: () => Promise<AgendaResponse | null>;
  patch: (patches: AgendaPatches) => void;
}

/**
 * Agenda d'une période, tenu à jour : relu au retour sur l'onglet ou dans l'app, et quand le fuseau
 * change. Un soin coché pendant une lecture gagne : la réponse, partie avant, est redemandée.
 */
export function useAgenda(token: string | null, query: AgendaQuery | null): AgendaState {
  const locale = useLocale();
  const [agenda, setAgenda] = useState<AgendaResponse | null>(null);
  const [status, setStatus] = useState<AgendaState['status']>('loading');
  const [refreshing, setRefreshing] = useState(false);
  const request = useRef(0);
  const version = useRef(0);
  const loadedAt = useRef(0);
  /** Période de l'agenda affiché. */
  const shownKey = useRef<string | null>(null);
  const key = query ? JSON.stringify({ ...query, locale }) : null;

  const load = useCallback(async (): Promise<AgendaResponse | null> => {
    if (!token || !key) return null;
    const current = ++request.current;
    setRefreshing(true);
    setStatus((previous) => (previous === 'error' ? 'loading' : previous));
    try {
      for (;;) {
        const startedAt = version.current;
        const next = await fetchAgenda(token, JSON.parse(key) as AgendaQuery);
        if (current !== request.current) return null;
        if (startedAt !== version.current) continue;
        loadedAt.current = Date.now();
        shownKey.current = key;
        setAgenda(next);
        setStatus('ready');
        return next;
      }
    } catch {
      // L'échec d'une relecture n'efface rien. Une autre période, elle, n'a pas été lue : la montrer
      // vide ferait croire qu'aucun soin n'y est prévu.
      if (current === request.current) setStatus(shownKey.current === key ? 'ready' : 'error');
      return null;
    } finally {
      if (current === request.current) setRefreshing(false);
    }
  }, [token, key]);

  useEffect(() => {
    const requests = request;
    void load();
    return () => {
      requests.current++;
    };
  }, [load]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - loadedAt.current > STALE_MS) void load();
    };
    const onTimeZone = () => void load();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener(TIME_ZONE_CHANGED_EVENT, onTimeZone);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener(TIME_ZONE_CHANGED_EVENT, onTimeZone);
    };
  }, [load]);

  const patch = useCallback((patches: AgendaPatches) => {
    version.current++;
    setAgenda((previous) => (previous ? patchAgenda(previous, patches) : previous));
  }, []);

  return { agenda, status, refreshing, reload: load, patch };
}
