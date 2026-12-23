import { SCHEDULE_TIME_REGEX, LocalTimeResolver } from './care-occurrences';
import { addDays, localDay, makeLocalTimeResolver } from './timezone';

/**
 * Heures calmes : pendant la nuit choisie par l'utilisateur, un rappel n'est jamais perdu, il
 * attend la fin de la plage. Stockées dans `NotificationPreference.schedule`, qui garde le format
 * d'origine (plage où l'on accepte les rappels : `{ start, end }`).
 */
export interface DeliveryWindow {
  /** Première et dernière minute (« HH:mm », heure locale) où un rappel peut arriver. */
  start: string;
  end: string;
  /** Une prise a une heure prescrite : elle sonne même pendant les heures calmes, sauf demande. */
  medicationsAnytime: boolean;
}

/** Plage enregistrée d'office par l'ancienne version, sans que personne ne l'ait choisie. */
export const IMPOSED_WINDOW = { start: '08:00', end: '22:00' } as const;

/**
 * Plage de réception d'un compte, ou `null` (aucune restriction). L'ancienne valeur 08:00-22:00
 * était écrite à la première lecture des réglages et renvoyée à chaque enregistrement : sans la
 * marque `chosen`, posée quand la personne règle ses heures calmes, elle ne compte pas.
 */
export function deliveryWindowOf(schedule: unknown): DeliveryWindow | null {
  if (!schedule || typeof schedule !== 'object' || Array.isArray(schedule)) {
    return null;
  }
  const s = schedule as Record<string, unknown>;
  const valid = (v: unknown): v is string =>
    typeof v === 'string' && SCHEDULE_TIME_REGEX.test(v);
  const start = valid(s.start) ? s.start.padStart(5, '0') : '00:00';
  const end = valid(s.end) ? s.end.padStart(5, '0') : '23:59';
  if (start === '00:00' && end === '23:59') return null;
  if (
    s.chosen !== true &&
    start === IMPOSED_WINDOW.start &&
    end === IMPOSED_WINDOW.end
  ) {
    return null;
  }
  return { start, end, medicationsAnytime: s.medicationsAnytime !== false };
}

/** Heures calmes telles que la personne les choisit : de `start` (incluse) à `end` (exclue). */
export interface QuietHours {
  start: string;
  end: string;
}

const shiftMinutes = (time: string, by: number): string => {
  const [h, m] = time.split(':').map(Number);
  const total = (h * 60 + m + by + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

/** Plage de réception → heures calmes affichées (« 22:00 → 08:00 »). */
export function quietHoursOf(window: DeliveryWindow | null): QuietHours | null {
  return window
    ? { start: shiftMinutes(window.end, 1), end: window.start }
    : null;
}

/** Heures calmes choisies → plage de réception enregistrée. */
export function windowFromQuietHours(quiet: QuietHours): {
  start: string;
  end: string;
  chosen: true;
} {
  return {
    start: quiet.end,
    end: shiftMinutes(quiet.start, -1),
    chosen: true,
  };
}

const timeFormatters = new Map<string, Intl.DateTimeFormat>();

function localTime(at: Date, timeZone: string): string {
  let fmt = timeFormatters.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    timeFormatters.set(timeZone, fmt);
  }
  return fmt.format(at);
}

/**
 * Instant où un rappel dû à `at` peut être donné : `at` lui-même, ou la prochaine ouverture de la
 * plage. `timeZone` doit être un fuseau valide (`resolveTimeZone`).
 */
export function deliverableAt(
  at: Date,
  window: DeliveryWindow | null,
  timeZone: string,
  resolve: LocalTimeResolver = makeLocalTimeResolver(timeZone),
): Date {
  if (!window) return at;
  const time = localTime(at, timeZone);
  const { start, end } = window;
  const inside =
    start <= end ? time >= start && time <= end : time >= start || time <= end;
  if (inside) return at;
  const day = localDay(at, timeZone);
  const [hour, minute] = start.split(':').map(Number);
  return resolve(time < start ? day : addDays(day, 1), hour, minute);
}

/**
 * Instant où CE rappel est donné. Un traitement passe pendant les heures calmes (réglable) ; un
 * rappel de rendez-vous que l'attente repousserait après le rendez-vous part à son heure.
 */
export function reminderDeliveryAt(
  r: { at: Date; type: string | null; occurrenceAt?: Date },
  window: DeliveryWindow | null,
  timeZone: string,
  resolve?: LocalTimeResolver,
): Date {
  if (!window) return r.at;
  if (r.type === 'medication' && window.medicationsAnytime) return r.at;
  const at = deliverableAt(r.at, window, timeZone, resolve);
  const tooLate =
    r.type === 'vet_appointment' &&
    !!r.occurrenceAt &&
    at.getTime() >= r.occurrenceAt.getTime();
  return tooLate ? r.at : at;
}
