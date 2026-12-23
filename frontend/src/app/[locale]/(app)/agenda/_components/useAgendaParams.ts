'use client';

import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { AGENDA_PERIOD_MAX, AGENDA_TYPES, type AgendaItemType, type AgendaPeriod, type AgendaPeriodUnit } from '@/lib/agenda';
import { isDayKey } from '@/lib/zoned-time';

export type AgendaView = 'liste' | 'mois';

const UNITS: Record<string, AgendaPeriodUnit> = { h: 'hours', j: 'days', m: 'months' };
export const DEFAULT_PERIOD: AgendaPeriod = { unit: 'days', value: 7 };

export function parsePeriod(raw: string | null): AgendaPeriod {
  const match = /^(\d{1,2})([hjm])$/.exec(raw ?? '');
  if (!match) return DEFAULT_PERIOD;
  const unit = UNITS[match[2]];
  const value = Number(match[1]);
  return value >= 1 && value <= AGENDA_PERIOD_MAX[unit] ? { unit, value } : DEFAULT_PERIOD;
}

export function periodParam({ unit, value }: AgendaPeriod): string | null {
  if (unit === DEFAULT_PERIOD.unit && value === DEFAULT_PERIOD.value) return null;
  return `${value}${Object.keys(UNITS).find((key) => UNITS[key] === unit)}`;
}

/** Soin visé par une notification ouverte : son événement, ou à défaut sa source et son instant. */
export interface AgendaTarget {
  eventId: string | null;
  type: string | null;
  sourceId: string | null;
  at: string | null;
  action: 'done' | 'snooze' | null;
}

export interface AgendaParams {
  view: AgendaView;
  day: string | null;
  animalId: string;
  type: AgendaItemType | '';
  period: AgendaPeriod;
  target: AgendaTarget | null;
  update: (patch: Partial<Record<'vue' | 'jour' | 'animal' | 'type' | 'periode', string | null>>) => void;
  clearTarget: () => void;
}

const TARGET_KEYS = ['soin', 'action', 'soinType', 'source', 'heure'];

function replaceQuery(change: (params: URLSearchParams) => void) {
  const params = new URLSearchParams(window.location.search);
  change(params);
  const query = params.toString();
  // Next suit replaceState : l'adresse change sans relire la page ni toucher au défilement.
  window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
}

/** L'adresse porte tout l'état de l'agenda : vue, jour, animal, type et période. */
export function useAgendaParams(): AgendaParams {
  const params = useSearchParams();
  const update = useCallback<AgendaParams['update']>((patch) => {
    replaceQuery((next) => {
      for (const [key, value] of Object.entries(patch)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
    });
  }, []);
  const clearTarget = useCallback(() => replaceQuery((next) => TARGET_KEYS.forEach((key) => next.delete(key))), []);

  return useMemo(() => {
    const day = params.get('jour');
    const type = params.get('type') as AgendaItemType | null;
    const eventId = params.get('soin');
    const sourceId = params.get('source');
    const action = params.get('action');
    return {
      view: params.get('vue') === 'mois' ? 'mois' : 'liste',
      day: isDayKey(day) ? day : null,
      animalId: params.get('animal') ?? '',
      type: type && AGENDA_TYPES.includes(type) ? type : '',
      period: parsePeriod(params.get('periode')),
      target:
        eventId || sourceId
          ? {
              eventId,
              type: params.get('soinType'),
              sourceId,
              at: params.get('heure'),
              action: action === 'done' || action === 'snooze' ? action : null,
            }
          : null,
      update,
      clearTarget,
    };
  }, [params, update, clearTarget]);
}
