/**
 * Agenda des soins : appels API (soins, repères par animal, soins cochés, lien de calendrier) et
 * utilitaires purs (période, filtres, regroupement). Le contrat vient de `GET /users/me/agenda` :
 * `today`, `timeZone`, `day` et `late` sont décidés par le serveur, jamais recalculés ici.
 */

import { authFetch } from './api';
import { API_URL } from './config';
import { SAVED_COPY_HEADER } from './offline/reads';
import { dayInZone, shiftDay, shiftDayByMonths } from './zoned-time';

export type AgendaItemType = 'routine' | 'medication' | 'vaccination' | 'vet_appointment' | 'reminder';
export type AgendaItemStatus = 'pending' | 'done' | 'skipped' | 'cancelled';

export const AGENDA_TYPES: AgendaItemType[] = ['routine', 'medication', 'vaccination', 'vet_appointment', 'reminder'];

export interface AgendaItem {
  /** `<type>:<source>:<instant>`. */
  id: string;
  /** Instant ISO 8601 (UTC) ; minuit UTC du jour pour une échéance sans heure. */
  date: string;
  /** Jour YYYY-MM-DD dans le fuseau du compte. */
  day: string;
  allDay: boolean;
  type: AgendaItemType;
  /** Type de routine ou de traitement ; null sinon. */
  kind?: string | null;
  /** null pour un rappel personnel. */
  animalId: string | null;
  animalName: string | null;
  title: string;
  detail: string | null;
  status: AgendaItemStatus;
  /** Seule source de « En retard ». */
  late?: boolean;
  sourceId: string;
  eventId?: string | null;
  snoozedUntil?: string | null;
  /** Coché par la personne qui garde les animaux (lien de garde). */
  sitter?: { label: string; at: string } | null;
}

/** Rappel à programmer sur le téléphone (`reminders=1`) : l'instant et le texte sont ceux du serveur. */
export interface AgendaReminder {
  id: string;
  at: string;
  type: AgendaItemType;
  sourceId: string;
  occurrenceAt: string;
  animalId: string | null;
  animalName: string | null;
  title: string;
}

export interface AgendaResponse {
  from: string;
  to: string;
  today: string;
  timeZone: string;
  /** Instant serveur (ISO 8601) pris avant la lecture des soins (couverture des rappels locaux). */
  generatedAt: string;
  truncated: boolean;
  /** Copie gardée sur l'appareil, l'API n'ayant pas répondu (docs/OFFLINE.md). */
  savedCopy?: boolean;
  items: AgendaItem[];
  /** Soins des 7 derniers jours restés à faire (`view=full`). */
  missed?: AgendaItem[];
  reminders?: AgendaReminder[];
}

export interface AgendaQuery {
  /** Jours du compte, inclus. Sans borne : aujourd'hui et les 29 jours suivants. */
  from?: string;
  to?: string;
  animalId?: string;
  /** Ajoute les rappels personnels et les soins oubliés. */
  full?: boolean;
  /** Langue des noms recommandés ; défaut : celle du compte. */
  locale?: string;
  /** Ajoute la liste à programmer sur le téléphone. */
  reminders?: boolean;
}

export interface OverviewAnimal {
  id: string;
  name: string;
  /** Les deux dernières pesées. */
  measurements: { id: string; weightKg: number | null; measuredAt: string }[];
  medications: {
    id: string;
    name: string;
    dose: string;
    unit: string | null;
    startDate: string;
    endDate: string | null;
    active: boolean;
  }[];
  /** Dernière injection de chaque vaccin. */
  vaccinations: {
    id: string;
    name: string;
    date: string;
    nextDueDate: string | null;
    /** Rappel de cette échéance déjà coché ou ignoré. */
    reminderSettled?: boolean;
  }[];
  /** Sans limite de date : null veut dire « aucun prévu ». */
  nextAppointment: { id: string; vetName: string; reason: string | null; location: string | null; date: string } | null;
}

export interface AgendaOverview {
  generatedAt: string;
  today: string;
  timeZone: string;
  animals: OverviewAnimal[];
}

export interface OccurrenceInput {
  type: AgendaItemType;
  sourceId: string;
  scheduledAt: string;
  status: 'done' | 'skipped' | 'pending';
  /** Reporte le rappel ; `null` annule un report. */
  snoozeMinutes?: number | null;
}

export interface OccurrenceResult {
  id: string;
  type: AgendaItemType;
  sourceId: string;
  scheduledAt: string;
  status: AgendaItemStatus;
  eventId: string | null;
  snoozedUntil: string | null;
  pointsAwarded: number;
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
      headers: {
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers ?? {}),
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    throw new AgendaApiError('network', 0);
  }
  if (!res.ok) throw new AgendaApiError(`HTTP ${res.status}`, res.status);
  const data = (await res.json()) as T;
  return res.headers?.get(SAVED_COPY_HEADER) ? { ...data, savedCopy: true } : data;
}

export function fetchAgenda(token: string, query: AgendaQuery = {}): Promise<AgendaResponse> {
  const params = new URLSearchParams();
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.animalId) params.set('animalId', query.animalId);
  if (query.full) params.set('view', 'full');
  if (query.reminders) params.set('reminders', '1');
  if (query.locale) params.set('locale', query.locale);
  const qs = params.toString();
  return agendaFetch<AgendaResponse>(`/users/me/agenda${qs ? `?${qs}` : ''}`, token);
}

export function fetchAgendaOverview(token: string): Promise<AgendaOverview> {
  return agendaFetch<AgendaOverview>('/users/me/agenda/overview', token);
}

/** Coche, ignore, annule ou reporte un soin. Idempotent. */
export function putOccurrence(token: string, input: OccurrenceInput): Promise<{ occurrence: OccurrenceResult }> {
  return agendaFetch('/users/me/agenda/occurrences', token, { method: 'PUT', body: JSON.stringify(input) });
}

/** Même chose pour plusieurs soins d'un coup (100 au plus), tout ou rien. */
export function putOccurrences(token: string, occurrences: OccurrenceInput[]): Promise<{ occurrences: OccurrenceResult[] }> {
  return agendaFetch('/users/me/agenda/occurrences/batch', token, {
    method: 'PUT',
    body: JSON.stringify({ occurrences }),
  });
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

export type AgendaPeriodUnit = 'hours' | 'days' | 'months';
export const AGENDA_PERIOD_MAX: Record<AgendaPeriodUnit, number> = { hours: 24, days: 30, months: 12 };

export interface AgendaPeriod {
  unit: AgendaPeriodUnit;
  value: number;
}

export interface AgendaPeriodRange {
  from: string;
  to: string;
  /** Période en heures seulement : fenêtre exacte, borne de fin exclusive. */
  window?: { start: number; end: number };
}

/**
 * Bornes d'une période à partir d'aujourd'hui, en jours du compte. En mois : jusqu'à la veille du
 * même jour, ramené au dernier jour du mois si nécessaire.
 */
export function agendaPeriodRange({ unit, value }: AgendaPeriod, timeZone: string, now: Date = new Date()): AgendaPeriodRange {
  if (!Number.isInteger(value) || value < 1 || value > AGENDA_PERIOD_MAX[unit]) {
    throw new RangeError('Invalid agenda period');
  }
  const from = dayInZone(now, timeZone);
  if (unit === 'hours') {
    const end = now.getTime() + value * 3_600_000;
    return { from, to: dayInZone(new Date(end - 1), timeZone), window: { start: now.getTime(), end } };
  }
  return { from, to: shiftDay(unit === 'days' ? shiftDay(from, value) : shiftDayByMonths(from, value), -1) };
}

/** Une échéance sans heure reste visible si son jour croise la fenêtre horaire. */
export function filterPeriodItems(items: AgendaItem[], { window }: AgendaPeriodRange): AgendaItem[] {
  if (!window) return items;
  return items.filter((item) => {
    const at = new Date(item.date).getTime();
    return item.allDay || (at >= window.start && at < window.end);
  });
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

export function byTime(a: AgendaItem, b: AgendaItem): number {
  return Number(b.allDay) - Number(a.allDay) || a.date.localeCompare(b.date) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
}

export interface DayGroup {
  day: string;
  items: AgendaItem[];
}

/** Regroupe par jour du compte ; jours triés, journées entières en tête puis par heure. */
export function groupByDay(items: AgendaItem[]): DayGroup[] {
  const map = new Map<string, AgendaItem[]>();
  for (const item of items) {
    const list = map.get(item.day);
    if (list) list.push(item);
    else map.set(item.day, [item]);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, list]) => ({ day, items: [...list].sort(byTime) }));
}

/** Un soin revient au moins ce nombre de fois sur la période : habituel, il est résumé. */
const USUAL_COUNT = 3;

const seriesKey = (item: AgendaItem) =>
  `${item.type}:${item.sourceId}:${item.allDay ? '' : item.date.slice(11, 16)}`;
const sourceKey = (item: AgendaItem) => `${item.type}:${item.sourceId}`;

export interface AgendaSpan {
  /** Bornes incluses ; identiques pour un seul jour. */
  from: string;
  to: string;
  /** Soins propres à ce jour : visites, vaccins, soins ponctuels ou rares. */
  items: AgendaItem[];
  /** Soins habituels du jour (ceux du premier jour quand plusieurs jours sont réunis). */
  usual: AgendaItem[];
}

/**
 * Résume les jours à venir : les soins qui reviennent (repas quotidiens…) passent derrière une
 * ligne, et des jours qui se suivent avec les mêmes habitudes n'en font qu'une. Les visites, les
 * vaccins, les soins rares et ceux déjà cochés restent toujours écrits.
 */
export function condenseDays(groups: DayGroup[]): AgendaSpan[] {
  const counts = new Map<string, Set<string>>();
  for (const { day, items } of groups) {
    for (const item of items) {
      const days = counts.get(sourceKey(item)) ?? new Set<string>();
      counts.set(sourceKey(item), days.add(day));
    }
  }
  const isUsual = (item: AgendaItem) =>
    item.status === 'pending' &&
    item.type !== 'vet_appointment' &&
    item.type !== 'vaccination' &&
    (counts.get(sourceKey(item))?.size ?? 0) >= USUAL_COUNT;

  const spans: (AgendaSpan & { signature: string })[] = [];
  for (const { day, items } of groups) {
    const usual = items.filter(isUsual);
    const own = items.filter((item) => !isUsual(item));
    const signature = usual.map(seriesKey).sort().join('|');
    const last = spans[spans.length - 1];
    if (last && own.length === 0 && last.items.length === 0 && last.signature === signature && shiftDay(last.to, 1) === day) {
      last.to = day;
    } else {
      spans.push({ from: day, to: day, items: own, usual, signature });
    }
  }
  return spans.map(({ from, to, items, usual }) => ({ from, to, items, usual }));
}

export interface MissedGroup {
  /** `<type>:<source>` : un soin resté à faire plusieurs fois ne prend qu'une ligne. */
  key: string;
  items: AgendaItem[];
}

export function groupMissed(items: AgendaItem[]): MissedGroup[] {
  const groups = new Map<string, AgendaItem[]>();
  for (const item of items) {
    if (item.status !== 'pending') continue;
    const list = groups.get(sourceKey(item));
    if (list) list.push(item);
    else groups.set(sourceKey(item), [item]);
  }
  return [...groups.entries()].map(([key, list]) => ({ key, items: list }));
}

/** Remplace des soins (cochés, reportés…) dans une réponse d'agenda, sans la recharger. */
export function patchAgenda(agenda: AgendaResponse, patches: ReadonlyMap<string, Partial<AgendaItem>>): AgendaResponse {
  const apply = (item: AgendaItem) => {
    const patch = patches.get(item.id);
    return patch ? { ...item, ...patch } : item;
  };
  return { ...agenda, items: agenda.items.map(apply), ...(agenda.missed ? { missed: agenda.missed.map(apply) } : {}) };
}
