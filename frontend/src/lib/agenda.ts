/**
 * Agenda des soins : appels API (liste agrégée + jeton de flux iCalendar) et utilitaires purs
 * (période, filtres, regroupement par jour). Fichier indépendant de lib/api.ts.
 */

import { authFetch } from './api';
import { API_URL } from './config';
import { localDayKey } from './dates';
import { SAVED_COPY_HEADER } from './offline/reads';

export { localDayKey };

export type AgendaItemType = 'routine' | 'medication' | 'vaccination' | 'vet_appointment';
export type AgendaItemStatus = 'pending' | 'done' | 'skipped' | 'cancelled';

export const AGENDA_TYPES: AgendaItemType[] = ['routine', 'medication', 'vaccination', 'vet_appointment'];

export interface AgendaItem {
  id: string;
  /** Instant ISO 8601 (UTC). */
  date: string;
  /**
   * Jour YYYY-MM-DD dans le fuseau du compte (`User.timezone`) ; sert de jour d'affichage des
   * échéances « journée entière » (date calendaire).
   */
  day: string;
  allDay: boolean;
  type: AgendaItemType;
  animalId: string;
  animalName: string;
  title: string;
  detail: string | null;
  status: AgendaItemStatus;
  sourceId: string;
}

export interface AgendaResponse {
  from: string;
  to: string;
  items: AgendaItem[];
  truncated: boolean;
  /** Instant serveur (ISO 8601) pris avant la lecture des soins (W6-07, couverture locale). */
  generatedAt?: string;
  /** Copie gardée sur l'appareil, l'API n'ayant pas répondu (docs/OFFLINE.md). */
  savedCopy?: boolean;
}

export class AgendaApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'AgendaApiError';
    this.status = status;
  }
}

/**
 * Appel authentifié via `authFetch` (lib/api) : 401 → refresh puis rejeu ; la déconnexion n'est
 * émise que si la session est révoquée (jamais sur un échec passager).
 */
async function agendaFetch<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await authFetch(`${API_URL}${path}`, {
      ...init,
      headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new AgendaApiError('network', 0);
  }
  if (!res.ok) throw new AgendaApiError(`HTTP ${res.status}`, res.status);
  const data = (await res.json()) as T;
  return res.headers?.get(SAVED_COPY_HEADER) ? { ...data, savedCopy: true } : data;
}

export function fetchAgenda(token: string, from: string, to: string): Promise<AgendaResponse> {
  const qs = new URLSearchParams({ from, to });
  return agendaFetch<AgendaResponse>(`/users/me/agenda?${qs.toString()}`, token);
}

export function getCalendarTokenStatus(token: string): Promise<{ active: boolean }> {
  return agendaFetch('/users/me/agenda/calendar-token', token);
}

export function regenerateCalendarToken(token: string): Promise<{ active: boolean; token: string; feedPath: string }> {
  return agendaFetch('/users/me/agenda/calendar-token', token, { method: 'POST' });
}

export function revokeCalendarToken(token: string): Promise<{ active: boolean }> {
  return agendaFetch('/users/me/agenda/calendar-token', token, { method: 'DELETE' });
}

/** URL absolue du flux ICS à partir du `feedPath` renvoyé par l'API. */
export function buildFeedUrl(feedPath: string): string {
  return `${API_URL}${feedPath}`;
}

// ---------------------------------------------------------------------------
// Utilitaires purs
// ---------------------------------------------------------------------------

/** Période [aujourd'hui local ; aujourd'hui + days − 1] au format attendu par l'API. */
export function rangeFromToday(days: number, now: Date = new Date()): { from: string; to: string } {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days - 1);
  return { from: localDayKey(now), to: localDayKey(end) };
}

export type AgendaPeriodUnit = 'hours' | 'days' | 'months';
export const AGENDA_PERIOD_MAX: Record<AgendaPeriodUnit, number> = { hours: 24, days: 30, months: 12 };

export interface AgendaPeriodRange {
  from: string;
  to: string;
  start: Date;
  /** Borne exclusive ; les jours et mois commencent au début du jour local. */
  end: Date;
  unit: AgendaPeriodUnit;
}

/** Mois calendaires, anniversaire ramené au dernier jour du mois si nécessaire. */
export function agendaPeriodRange(unit: AgendaPeriodUnit, value: number, now: Date = new Date()): AgendaPeriodRange {
  if (!Number.isInteger(value) || value < 1 || value > AGENDA_PERIOD_MAX[unit]) {
    throw new RangeError('Invalid agenda period');
  }
  const start = unit === 'hours' ? new Date(now) : new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let end: Date;
  if (unit === 'hours') end = new Date(start.getTime() + value * 3_600_000);
  else if (unit === 'days') end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + value);
  else {
    const lastDay = new Date(start.getFullYear(), start.getMonth() + value + 1, 0).getDate();
    end = new Date(start.getFullYear(), start.getMonth() + value, Math.min(start.getDate(), lastDay));
  }
  return { from: localDayKey(start), to: localDayKey(new Date(end.getTime() - 1)), start, end, unit };
}

/** Une échéance sans heure reste visible si son jour croise la fenêtre horaire. */
export function filterPeriodItems(items: AgendaItem[], range: AgendaPeriodRange): AgendaItem[] {
  return items.filter((item) => item.allDay
    ? item.day >= range.from && item.day <= range.to
    : new Date(item.date).getTime() >= range.start.getTime() && new Date(item.date).getTime() < range.end.getTime());
}

/** Jour d'affichage d'un élément : `day` pour une échéance sans heure, sinon jour local de l'instant. */
export function displayDay(item: AgendaItem): string {
  return item.allDay ? item.day : localDayKey(new Date(item.date));
}

export interface AgendaFilters {
  animalId: string;
  type: AgendaItemType | '';
}

export function filterItems(items: AgendaItem[], filters: AgendaFilters): AgendaItem[] {
  return items.filter(
    (i) => (!filters.animalId || i.animalId === filters.animalId) && (!filters.type || i.type === filters.type),
  );
}

export interface DayGroup {
  day: string;
  items: AgendaItem[];
}

/** Regroupe par jour d'affichage ; jours triés, journées entières en tête puis par heure. */
export function groupByDay(items: AgendaItem[]): DayGroup[] {
  const map = new Map<string, AgendaItem[]>();
  for (const item of items) {
    const key = displayDay(item);
    const list = map.get(key);
    if (list) list.push(item);
    else map.set(key, [item]);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, list]) => ({
      day,
      items: [...list].sort(
        (a, b) => Number(b.allDay) - Number(a.allDay) || a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
      ),
    }));
}

/** Animaux distincts présents dans la liste, triés par nom. */
export function distinctAnimals(items: AgendaItem[]): { id: string; name: string }[] {
  const map = new Map<string, string>();
  for (const i of items) map.set(i.animalId, i.animalName);
  return [...map.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}
