'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, type Animal } from '@/lib/api';
import { fetchAgendaOverview, type AgendaOverview, type AgendaResponse } from '@/lib/agenda';
import { CARE_CHANGED_EVENT, CARE_SCHEDULED_EVENT } from '@/lib/care-events';
import { pickOfTheDay } from '@/lib/day';
import type { SpeciesHealthSheet, SpeciesSheet } from '@/lib/today';
import { dayInZone, deviceTimeZone, shiftDay } from '@/lib/zoned-time';
import { useAgenda, type AgendaPatches } from '@/components/care/useAgenda';

/** Aujourd'hui, les sept jours suivants, et un jour de marge si le compte vit dans un autre fuseau. */
const DAYS_AHEAD = 8;
/** Fiches espèce lues pour les noms et les silhouettes. */
const SPECIES_LIMIT = 12;

export interface TodayData {
  status: 'loading' | 'ready' | 'error';
  /** Relecture ratée : ce qui est affiché reste, l'échec se dit à côté. */
  refreshFailed: boolean;
  /** Animaux du quotidien, sans ceux qui sont archivés. */
  animals: Animal[];
  archived: Animal[];
  species: Record<number, SpeciesSheet | null>;
  /** Espèce du conseil du jour (une par jour, à tour de rôle), avec sa fiche santé. */
  tipSpecies: { id: number; health: SpeciesHealthSheet | null } | null;
  overview: AgendaOverview | null;
  agenda: AgendaResponse | null;
  agendaStatus: 'loading' | 'ready' | 'error';
  patch: (patches: AgendaPatches) => void;
  reload: () => void;
  /** Relit les soins et les repères ; rend l'agenda à jour. */
  reloadCares: () => Promise<AgendaResponse | null>;
}

const deviceDay = () => dayInZone(new Date(), deviceTimeZone() ?? 'UTC');

/**
 * Données d'« Aujourd'hui » : les animaux, les soins du jour, oubliés et à venir (un appel), les
 * repères de tous les animaux (un appel), et les fiches des espèces. Une section en échec reste vide
 * sans bloquer le reste ; un 401 est laissé à lib/api (rafraîchissement, puis fin de session).
 */
export function useTodayData(token: string | null, locale: string): TodayData {
  const [status, setStatus] = useState<TodayData['status']>('loading');
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [archived, setArchived] = useState<Animal[]>([]);
  const [species, setSpecies] = useState<Record<number, SpeciesSheet | null>>({});
  const [tipSpecies, setTipSpecies] = useState<TodayData['tipSpecies']>(null);
  const [overview, setOverview] = useState<AgendaOverview | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [day, setDay] = useState(deviceDay);
  const overviewRequest = useRef(0);

  // `from` absent : aujourd'hui, selon le fuseau du compte.
  const query = useMemo(() => ({ to: shiftDay(day, DAYS_AHEAD), full: true }), [day]);
  const { agenda, status: agendaStatus, reload: reloadAgenda, patch } = useAgenda(token, query);

  useEffect(() => {
    // Page restée ouverte pendant la nuit : la période avance avec le jour.
    const onVisible = () => {
      if (document.visibilityState === 'visible') setDay(deviceDay());
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const loadOverview = useCallback(async () => {
    if (!token) return;
    const current = ++overviewRequest.current;
    try {
      const next = await fetchAgendaOverview(token);
      if (current === overviewRequest.current) setOverview(next);
    } catch {
      // Repères indisponibles : la journée reste utilisable sans eux.
    }
  }, [token]);

  useEffect(() => {
    const requests = overviewRequest;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- l'état change à la réponse, pas dans l'effet
    void loadOverview();
    const onChange = () => void loadOverview();
    window.addEventListener(CARE_CHANGED_EVENT, onChange);
    window.addEventListener(CARE_SCHEDULED_EVENT, onChange);
    return () => {
      requests.current++;
      window.removeEventListener(CARE_CHANGED_EVENT, onChange);
      window.removeEventListener(CARE_SCHEDULED_EVENT, onChange);
    };
  }, [loadOverview]);

  useEffect(() => {
    if (!token) return;
    let stale = false;
    (async () => {
      let list: Animal[];
      try {
        const data = await api.getAllAnimals(token);
        if (stale) return;
        const all = Array.isArray(data) ? data : [];
        list = all.filter((animal) => !animal.archivedAt);
        setAnimals(list);
        setArchived(all.filter((animal) => animal.archivedAt));
        setStatus('ready');
        setRefreshFailed(false);
      } catch (err) {
        if (stale) return;
        if (!(err instanceof ApiError && err.status === 401)) console.error('Error fetching animals:', err);
        setStatus((held) => (held === 'ready' ? held : 'error'));
        setRefreshFailed(true);
        return;
      }

      const ids = [...new Set(list.map((a) => a.speciesId))].slice(0, SPECIES_LIMIT);
      const tipId = pickOfTheDay(ids, deviceDay());
      await Promise.all([
        ...ids.map(async (id) => {
          const sheet = await api.getSpecies(String(id), locale).catch(() => null);
          if (!stale) setSpecies((previous) => ({ ...previous, [id]: sheet as SpeciesSheet | null }));
        }),
        tipId === null
          ? null
          : api
              .getSpeciesHealth(String(tipId), undefined, locale)
              .catch(() => null)
              .then((health) => {
                if (!stale) setTipSpecies({ id: tipId, health: health as SpeciesHealthSheet | null });
              }),
      ]);
    })();
    return () => {
      stale = true;
    };
  }, [token, locale, attempt, day]);

  const reloadCares = useCallback(async () => {
    void loadOverview();
    return reloadAgenda();
  }, [reloadAgenda, loadOverview]);
  const reload = useCallback(() => {
    setAttempt((n) => n + 1);
    void reloadCares();
  }, [reloadCares]);

  return { status, refreshFailed, animals, archived, species, tipSpecies, overview, agenda, agendaStatus, patch, reload, reloadCares };
}
