/**
 * Deux sortes de dates arrivent de l'API : des INSTANTS (un rendez-vous à 14 h, lu dans le fuseau
 * de l'appareil) et des DATES CALENDAIRES (naissance, vaccin, pesée, début et fin de traitement),
 * enregistrées à minuit UTC. Une date calendaire passée par `new Date()` recule d'un jour à
 * l'ouest de Greenwich : tout ce qui la compare ou l'affiche passe par ce module.
 */

const pad = (n: number): string => String(n).padStart(2, '0');
const DAY_MS = 86_400_000;

/** `YYYY-MM-DD` du jour LOCAL de `date` (le navigateur de l'utilisateur fait foi). */
export function localDayKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** « 2026-03-01 » ou minuit UTC : une date sans heure, à lire telle qu'elle est écrite. */
const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}(?:T00:00(?::00(?:\.0+)?)?(?:Z|\+00:00))?$/;

export function isCalendarDate(value: string): boolean {
  return CALENDAR_DATE.test(value);
}

/**
 * Jour `YYYY-MM-DD` d'une valeur de l'API : le jour écrit pour une date calendaire, le jour local
 * pour un instant. `null` si la valeur est absente ou illisible. Deux jours se comparent en texte.
 */
export function dayKey(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  if (typeof value === 'string' && isCalendarDate(value)) {
    return Number.isNaN(Date.parse(value)) ? null : value.slice(0, 10);
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : localDayKey(date);
}

/** Rang d'un jour `YYYY-MM-DD`, pour les écarts : un jour vaut toujours 24 h, heure d'été comprise. */
function dayNumber(key: string): number {
  return Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10))) / DAY_MS;
}

/** Jours de `from` à `to` (positif si `to` est après). */
export function daysBetween(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from);
}

/** Jour décalé de `days` jours. */
export function addDays(key: string, days: number): string {
  return new Date((dayNumber(key) + days) * DAY_MS).toISOString().slice(0, 10);
}

/** Jour décalé de `months` mois, ramené au dernier jour du mois s'il n'existe pas (31 janvier → 28 février). */
export function addMonths(key: string, months: number): string {
  const total = Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7)) - 1 + months;
  const year = Math.floor(total / 12);
  const month = total - year * 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return `${year}-${pad(month + 1)}-${pad(Math.min(Number(key.slice(8, 10)), last))}`;
}

/** Fuseau à donner à `Intl.DateTimeFormat` : UTC pour une date calendaire, celui de l'appareil sinon. */
export function displayTimeZone(value: string): 'UTC' | undefined {
  return isCalendarDate(value) ? 'UTC' : undefined;
}

/** Date mise en forme sans glisser d'un jour. `null` si elle est absente ou illisible. */
export function formatDay(
  value: string | null | undefined,
  locale: string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' },
): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: displayTimeZone(value) }).format(date);
}
