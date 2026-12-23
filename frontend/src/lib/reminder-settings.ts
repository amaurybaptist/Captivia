/**
 * Réglages des rappels et canaux joignables (`notification-preferences`, `notification-capabilities`).
 * Une lecture par session d'écran : plusieurs composants en ont besoin (bandeau, fuseau, délai de
 * report), ils partagent la même réponse. Un enregistrement met le cache à jour et prévient l'app
 * native, dont les rappels programmés dépendent de ces réglages.
 */
import { authFetch } from './api';
import { API_URL } from './config';
import { notifyCareChanged, notifyTimeZoneChanged } from './care-events';

export type DeliveryChannel = 'push' | 'email' | 'both';

export interface ReminderSchedule {
  time?: string;
  recurrence?: string;
  intervalHours?: number;
  weekDay?: number;
  dayOfMonth?: number;
  date?: string;
  startDate?: string;
  /** Champs inconnus renvoyés tels quels à l'enregistrement. */
  [key: string]: unknown;
}

export interface ReminderSettings {
  deliveryChannel: DeliveryChannel;
  emailFallback: boolean;
  quietHours: { start: string; end: string } | null;
  medicationsAnytime: boolean;
  /** Minutes proposées par « Me le rappeler dans… ». */
  snooze: number;
  timeZone: string;
  types: Record<string, boolean>;
  typeSchedules: Record<string, ReminderSchedule>;
}

export interface Reachability {
  reachable: boolean;
  channel: DeliveryChannel;
  effectiveChannel: DeliveryChannel;
  browsers: number;
  phones: number;
  /** `verified` : l'e-mail peut servir ; `unverified` : lien à confirmer ; `none` : essai sans compte. */
  email: 'verified' | 'unverified' | 'none' | string;
  emailFallback: boolean;
}

export interface NotificationCapabilities {
  push: boolean;
  nativePush: boolean;
  email: boolean;
  publicKey: string | null;
  reachability: Reachability;
}

export class ReminderSettingsError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
    this.name = 'ReminderSettingsError';
  }
}

export const DEFAULT_SNOOZE = 10;

async function call<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const res = await authFetch(`${API_URL}/users/me/${path}`, {
    ...init,
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) throw new ReminderSettingsError(res.status);
  return (await res.json()) as T;
}

/** Réponse partielle (ancienne API, tests) : chaque champ absent reprend son défaut. */
export function normalizeSettings(raw: Partial<ReminderSettings> | null | undefined): ReminderSettings {
  const channel = raw?.deliveryChannel;
  return {
    deliveryChannel: channel === 'email' || channel === 'both' ? channel : 'push',
    emailFallback: raw?.emailFallback !== false,
    quietHours: raw?.quietHours?.start && raw.quietHours.end ? raw.quietHours : null,
    medicationsAnytime: raw?.medicationsAnytime !== false,
    snooze: typeof raw?.snooze === 'number' && raw.snooze > 0 ? raw.snooze : DEFAULT_SNOOZE,
    timeZone: raw?.timeZone || 'Europe/Paris',
    types: raw?.types ?? {},
    typeSchedules: raw?.typeSchedules ?? {},
  };
}

type Slot<T> = { token: string; value: Promise<T> } | null;
let settingsSlot: Slot<ReminderSettings> = null;
let capabilitiesSlot: Slot<NotificationCapabilities> = null;

export function loadReminderSettings(token: string, { fresh = false } = {}): Promise<ReminderSettings> {
  if (!fresh && settingsSlot?.token === token) return settingsSlot.value;
  const value = call<Partial<ReminderSettings>>('notification-preferences', token).then(normalizeSettings);
  const slot = { token, value };
  settingsSlot = slot;
  value.catch(() => {
    if (settingsSlot === slot) settingsSlot = null;
  });
  return value;
}

/** Enregistre seulement ce qui change et rend les réglages complets. */
export async function saveReminderSettings(token: string, patch: Partial<ReminderSettings>): Promise<ReminderSettings> {
  const saved = normalizeSettings(
    await call<Partial<ReminderSettings>>('notification-preferences', token, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  );
  settingsSlot = { token, value: Promise.resolve(saved) };
  // Le canal et l'e-mail de secours changent ce qui est joignable.
  if ('deliveryChannel' in patch || 'emailFallback' in patch) capabilitiesSlot = null;
  notifyCareChanged();
  if ('timeZone' in patch) notifyTimeZoneChanged();
  return saved;
}

export function loadCapabilities(token: string, { fresh = false } = {}): Promise<NotificationCapabilities> {
  if (!fresh && capabilitiesSlot?.token === token) return capabilitiesSlot.value;
  const value = call<NotificationCapabilities>('notification-capabilities', token);
  const slot = { token, value };
  capabilitiesSlot = slot;
  value.catch(() => {
    if (capabilitiesSlot === slot) capabilitiesSlot = null;
  });
  return value;
}

export interface TestResult {
  sent: boolean;
  push: boolean;
  email: boolean;
}

export function sendTestNotification(token: string): Promise<TestResult> {
  return call<TestResult>('test-notification', token, { method: 'POST' });
}

/** Tests uniquement. */
export function resetReminderSettingsCache(): void {
  settingsSlot = null;
  capabilitiesSlot = null;
}
