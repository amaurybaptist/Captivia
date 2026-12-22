/**
 * Jours et heures du COMPTE (fuseau choisi dans les réglages), jamais ceux du navigateur : en
 * voyage, un soin de 18 h à Paris reste affiché le bon jour et à la bonne heure. Un jour est une
 * clé `YYYY-MM-DD`, manipulée en UTC pour ne jamais glisser d'un fuseau à l'autre.
 */

const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');

function keyOf(date: Date): string {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** Midi UTC du jour : à formater avec `timeZone: 'UTC'`. */
export function dayToDate(day: string): Date {
  return new Date(`${day}T12:00:00Z`);
}

export function isDayKey(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = dayToDate(value);
  return !Number.isNaN(date.getTime()) && keyOf(date) === value;
}

export function shiftDay(day: string, amount: number): string {
  return keyOf(new Date(dayToDate(day).getTime() + amount * DAY_MS));
}

/** Décale `YYYY-MM` de `amount` mois. */
export function shiftMonth(month: string, amount: number): string {
  const date = dayToDate(`${month}-01`);
  date.setUTCMonth(date.getUTCMonth() + amount);
  return keyOf(date).slice(0, 7);
}

/** Même jour `amount` mois plus tard, ramené au dernier jour du mois s'il n'existe pas. */
export function shiftDayByMonths(day: string, amount: number): string {
  const month = shiftMonth(day.slice(0, 7), amount);
  const last = Number(shiftDay(`${shiftMonth(month, 1)}-01`, -1).slice(8));
  return `${month}-${pad(Math.min(Number(day.slice(8)), last))}`;
}

/** Jours pleins de `from` à `to` (négatif si `to` est passé). */
export function daysBetween(from: string, to: string): number {
  return Math.round((dayToDate(to).getTime() - dayToDate(from).getTime()) / DAY_MS);
}

/** Jour de la semaine, 0 = dimanche (convention de l'API). */
export function weekDayOf(day: string): number {
  return dayToDate(day).getUTCDay();
}

/** Six semaines, du lundi au dimanche, qui contiennent le mois `YYYY-MM`. */
export function monthCells(month: string): string[] {
  const first = `${month}-01`;
  const lead = (weekDayOf(first) + 6) % 7;
  return Array.from({ length: 42 }, (_, index) => shiftDay(first, index - lead));
}

export function formatDay(day: string, locale: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(dayToDate(day));
}

/** Date et heure murales `YYYY-MM-DDTHH:mm` d'un instant, dans `timeZone`. */
export function zonedInput(value: string | Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(value instanceof Date ? value : new Date(value));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
}

export function dayInZone(value: string | Date, timeZone: string): string {
  return zonedInput(value, timeZone).slice(0, 10);
}

/** Heure affichée dans la langue de la personne (« 18:30 », « 6:30 PM »). */
export function formatTime(value: string | Date, locale: string, timeZone: string): string {
  return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone }).format(
    value instanceof Date ? value : new Date(value),
  );
}

/** `invalid` : saisie illisible ; `skipped` : heure sautée au passage à l'heure d'été. */
export class LocalTimeError extends Error {
  constructor(readonly reason: 'invalid' | 'skipped') {
    super(reason);
    this.name = 'LocalTimeError';
  }
}

/** Instant ISO d'une date et heure murales du fuseau. Une heure doublée à l'automne : la première. */
export function zonedInstant(input: string, timeZone: string): string {
  const target = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input) ? Date.parse(`${input}Z`) : NaN;
  if (!Number.isFinite(target) || new Date(target).toISOString().slice(0, 16) !== input) {
    throw new LocalTimeError('invalid');
  }
  const candidates = new Set<number>();
  for (const hours of [-24, 0, 24]) {
    const probe = target + hours * 3_600_000;
    const offset = Date.parse(`${zonedInput(new Date(probe), timeZone)}Z`) - probe;
    candidates.add(target - offset);
  }
  for (const candidate of [...candidates].sort((a, b) => a - b)) {
    if (zonedInput(new Date(candidate), timeZone) === input) return new Date(candidate).toISOString();
  }
  throw new LocalTimeError('skipped');
}

/** Fuseau de l'appareil, ou null si le navigateur ne le donne pas. */
export function deviceTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/** Les deux fuseaux donnent la même heure en ce moment (Paris et Bruxelles). */
export function sameClock(a: string, b: string, now: Date = new Date()): boolean {
  if (a === b) return true;
  try {
    return zonedInput(now, a) === zonedInput(now, b);
  } catch {
    // Fuseau inconnu de ce navigateur : rien à proposer.
    return true;
  }
}
