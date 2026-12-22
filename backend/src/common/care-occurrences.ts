import {
  addDays,
  dayNumber,
  dayOfMonthOf,
  localDay,
  weekdayOf,
} from './timezone';

/**
 * Occurrences des soins : SOURCE DE VÉRITÉ UNIQUE (fonctions pures, sans base de données).
 *
 * Toute règle de récurrence (fréquences des routines, des traitements et des rappels personnels,
 * dates de début / fin, fuseau `User.timezone`, changements d'heure) se modifie ICI, jamais dans
 * un appelant : `common/care-engine.ts` s'en sert pour l'agenda, le flux iCalendar, les rappels
 * envoyés par le serveur et ceux que l'app programme sur le téléphone, et un instant qui différerait
 * d'une milliseconde entre deux d'entre eux ferait sonner deux fois (ou jamais) le même soin.
 *
 * Règle commune : jamais d'occurrence antérieure à la création du soin. Un soin créé à 14 h pour
 * 08:00 commence le lendemain, il n'est pas « en retard » à peine enregistré.
 */

/** Heure LOCALE par défaut d'une prise, et des rappels de rendez-vous et de vaccin. */
export const REMINDER_ANCHOR_HOUR = 8;

/** Mapping des noms de jours (format seed) vers getDay() JS : 0=dimanche … 6=samedi */
const DAY_NAME_TO_INDEX: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

export interface NormalizedSchedule {
  time?: string;
  recurrence?: string;
  date?: string;
  /** Premier jour du soin (`YYYY-MM-DD`) : rien avant, et point de départ du rythme. */
  startDate?: string;
  weekDay?: number;
  dayOfMonth?: number;
  intervalHours?: number;
  days?: number[];
  /** Heures pleines de l'ancien format « personnalisé ». */
  hours?: number[];
}

/** Heure HH:mm (1 ou 2 chiffres pour l'heure : l'ancien format scheduler produit "8:00"). */
export const SCHEDULE_TIME_REGEX = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const SCHEDULE_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/** Entier borné, sinon undefined (les valeurs hors bornes sont ignorées, pas écrêtées). */
function boundedInt(v: unknown, min: number, max: number): number | undefined {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max
    ? v
    : undefined;
}

/** Retourne [heure, minute] d'une heure valide, ou le repli donné. */
function parseTime(
  time: string | undefined,
  fallback: [number, number] = [8, 0],
): [number, number] {
  const m = time ? SCHEDULE_TIME_REGEX.exec(time) : null;
  return m ? [Number(m[1]), Number(m[2])] : fallback;
}

function dateOrUndefined(v: unknown): string | undefined {
  if (typeof v !== 'string' || !SCHEDULE_DATE_REGEX.test(v)) return undefined;
  const ms = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === v
    ? v
    : undefined;
}

/**
 * Normalise les formats de schedule rencontrés dans le codebase, avec des bornes défensives
 * (le JSON vient de l'utilisateur : toute valeur hors bornes est ignorée) :
 * - frontend (routines + prefs) : { time: '08:00', recurrence: 'daily', weekDay?, dayOfMonth?, date?, startDate?, intervalHours? }
 * - seed :                        { days: ['tuesday','friday'], time: '19:00' }
 * - ancien format scheduler :     { hour: 8, day: 2, date: 15, hours: [8, 20] }
 */
export function normalizeSchedule(raw: unknown): NormalizedSchedule {
  const s = (
    raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  ) as Record<string, unknown>;

  let time: string | undefined =
    typeof s.time === 'string' && SCHEDULE_TIME_REGEX.test(s.time)
      ? s.time
      : undefined;
  const hour = boundedInt(s.hour, 0, 23);
  if (!time && hour !== undefined) time = `${hour}:00`;
  const hours = Array.isArray(s.hours)
    ? [
        ...new Set(
          s.hours
            .slice(0, 24)
            .map((h) => boundedInt(h, 0, 23))
            .filter((h): h is number => h !== undefined),
        ),
      ]
    : [];
  if (!time && hours.length > 0) time = `${hours[0]}:00`;

  const weekDay = boundedInt(s.weekDay, 0, 6) ?? boundedInt(s.day, 0, 6);

  let days: number[] | undefined;
  if (Array.isArray(s.days)) {
    days = [
      ...new Set(
        s.days
          .slice(0, 14)
          .map((d) =>
            typeof d === 'number'
              ? d
              : DAY_NAME_TO_INDEX[String(d).toLowerCase()],
          )
          .filter(
            (d): d is number =>
              typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6,
          ),
      ),
    ];
  }

  return {
    time,
    recurrence:
      typeof s.recurrence === 'string' ? s.recurrence.slice(0, 32) : undefined,
    date: dateOrUndefined(s.date),
    startDate: dateOrUndefined(s.startDate),
    weekDay,
    dayOfMonth: boundedInt(s.dayOfMonth, 1, 31) ?? boundedInt(s.date, 1, 31),
    intervalHours: boundedInt(s.intervalHours, 1, 24),
    days: days && days.length > 0 ? days : undefined,
    hours: hours.length > 0 ? hours.sort((a, b) => a - b) : undefined,
  };
}

/** Période (jours) des récurrences « tous les N jours ». */
const EVERY_N_DAYS: Record<string, number> = {
  every_2_days: 2,
  every_3_days: 3,
};

/** Quantième voulu, ramené au dernier jour des mois plus courts (31 → 30 avril, 28 février). */
function isDayOfMonth(day: string, wanted: number): boolean {
  const isLastDay = dayOfMonthOf(addDays(day, 1)) === 1;
  const current = dayOfMonthOf(day);
  return current === wanted || (isLastDay && current < wanted);
}

/**
 * Vérifie si la récurrence d'un schedule correspond au jour calendaire LOCAL `day` (YYYY-MM-DD).
 *
 * Le rythme part de `sch.startDate`, sinon de `anchorDay` (jour local de création) : rien avant ce
 * jour, « tous les N jours » compté à partir de lui (ou de `sch.date`, ancien champ), jour de la
 * semaine et quantième repris de lui quand ils ne sont pas précisés. « Une seule fois » ne dépend
 * que de `sch.date`.
 */
export function matchesSchedule(
  sch: NormalizedSchedule,
  day: string,
  anchorDay?: string,
): boolean {
  const rec = sch.recurrence || 'daily';
  if (rec === 'once') return sch.date === day;

  const start = sch.startDate ?? anchorDay;
  if (start && day < start) return false;

  if (rec === 'weekly') {
    if (sch.days) return sch.days.includes(weekdayOf(day));
    return weekdayOf(day) === (sch.weekDay ?? (start ? weekdayOf(start) : 0));
  }
  if (rec === 'monthly') {
    return isDayOfMonth(
      day,
      sch.dayOfMonth ?? (start ? dayOfMonthOf(start) : 1),
    );
  }
  if (EVERY_N_DAYS[rec]) {
    const anchor = sch.date ?? start;
    const diff = dayNumber(day) - (anchor ? dayNumber(anchor) : 0);
    return diff >= 0 && diff % EVERY_N_DAYS[rec] === 0;
  }
  // « Personnalisé » : ancien format, une liste d'heures ; sans elle, aucun horaire à rappeler.
  if (rec === 'custom') {
    return !!sch.hours && (!sch.days || sch.days.includes(weekdayOf(day)));
  }
  return true;
}

/** Convertit une heure murale d'un jour local en instant UTC (cf. common/timezone). */
export type LocalTimeResolver = (
  day: string,
  hour: number,
  minute: number,
) => Date;

/** Instants d'une liste d'heures murales du même jour, sans doublon (02:00 et 03:00 désignent le
 * même instant le jour du passage à l'heure d'été). */
function resolveTimes(
  times: readonly (readonly [number, number])[],
  day: string,
  resolve: LocalTimeResolver,
): Date[] {
  const seen = new Set<number>();
  const out: Date[] = [];
  for (const [h, m] of times) {
    const at = resolve(day, h, m);
    if (seen.has(at.getTime())) continue;
    seen.add(at.getTime());
    out.push(at);
  }
  return out.sort((a, b) => a.getTime() - b.getTime());
}

/**
 * Occurrences d'un schedule pour le jour LOCAL `day` : une seule, une liste d'heures (ancien
 * format personnalisé) ou une grille si `hourly`. Les heures (« 08:00 ») sont des heures murales
 * du fuseau de l'utilisateur, converties en instants UTC par `resolve`.
 *
 * La grille « toutes les N heures » d'une routine repart CHAQUE JOUR de l'heure de début (minutes
 * comprises) : « toutes les 2 h dès 07:30 » ne réveille personne à 3 h du matin. L'intervalle
 * continu, nuit comprise, est réservé aux traitements (`medicationOccurrencesOn`).
 */
export function scheduleOccurrences(
  sch: NormalizedSchedule,
  rec: string,
  time: string | undefined,
  day: string,
  resolve: LocalTimeResolver,
): Date[] {
  const [h, m] = parseTime(time);
  if (sch.hours && (rec === 'hourly' || rec === 'custom')) {
    return resolveTimes(
      sch.hours.map((hour) => [hour, m] as const),
      day,
      resolve,
    );
  }
  if (rec === 'hourly') {
    const interval = sch.intervalHours ?? 2;
    const grid: [number, number][] = [];
    for (let hour = h; hour < 24; hour += interval) grid.push([hour, m]);
    return resolveTimes(grid, day, resolve);
  }
  return [resolve(day, h, m)];
}

const HOUR_MS = 3_600_000;

/** Champs d'un médicament qui déterminent ses prises. */
export interface MedicationOccurrenceSource {
  startDate: Date;
  endDate: Date | null;
  frequency: string;
  intervalHours: number | null;
  /** « Tous les N jours / mois » (`every_x_days`, `every_x_months`). */
  intervalCount?: number | null;
  /** Heures de prise locales « HH:mm » ; vide ou absent = 08:00. */
  times?: string[] | null;
  /** Aucune prise antérieure à la saisie du traitement (absent : aucune limite). */
  createdAt?: Date | null;
  /** Absent : réputé actif (les appelants qui lisent la base filtrent déjà `active: true`). */
  active?: boolean;
}

/** Heures de prise valides, triées et sans doublon ; 08:00 à défaut. */
export function medicationTimes(
  times: string[] | null | undefined,
): [number, number][] {
  const valid = new Map<number, [number, number]>();
  for (const value of times ?? []) {
    const m = SCHEDULE_TIME_REGEX.exec(value);
    if (m) {
      valid.set(Number(m[1]) * 60 + Number(m[2]), [Number(m[1]), Number(m[2])]);
    }
  }
  if (valid.size === 0) return [[REMINDER_ANCHOR_HOUR, 0]];
  return [...valid.entries()].sort((a, b) => a[0] - b[0]).map(([, t]) => t);
}

/** Mois écoulés entre deux jours calendaires (sans tenir compte du quantième). */
function monthsBetween(from: string, to: string): number {
  return (
    (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
    (Number(to.slice(5, 7)) - Number(from.slice(5, 7)))
  );
}

function medicationMatchesDay(
  m: MedicationOccurrenceSource,
  startDay: string,
  day: string,
): boolean {
  const n = m.intervalCount && m.intervalCount > 0 ? m.intervalCount : 1;
  switch (m.frequency) {
    case 'weekly':
      return weekdayOf(day) === weekdayOf(startDay);
    case 'every_x_days':
      return (dayNumber(day) - dayNumber(startDay)) % n === 0;
    case 'every_x_months':
      return (
        monthsBetween(startDay, day) % n === 0 &&
        isDayOfMonth(day, dayOfMonthOf(startDay))
      );
    default:
      // Quotidien, et fréquence inconnue (donnée historique).
      return true;
  }
}

/**
 * Prises d'un médicament le jour LOCAL `day` (fuseau porté par `resolve`). `startDate` /
 * `endDate` sont des dates calendaires (saisies sans heure, stockées à minuit UTC), bornes
 * incluses ; un médicament inactif n'a aucune prise.
 *  - `daily`, `weekly` (jour de la semaine de `startDate`), `every_x_days`, `every_x_months`
 *    (quantième de `startDate`, dernier jour des mois plus courts) : à chacune des heures de
 *    prise ;
 *  - `every_x_hours` (`intervalHours` ≥ 1) : grille d'intervalles RÉELS de N heures depuis la
 *    première heure de prise du premier jour (une prise « toutes les 8 h » reste espacée de 8 h à
 *    travers un changement d'heure) ; sans intervalle valide : comme `daily`.
 */
export function medicationOccurrencesOn(
  m: MedicationOccurrenceSource,
  day: string,
  resolve: LocalTimeResolver,
): Date[] {
  if (m.active === false) return [];
  const startDay = m.startDate.toISOString().slice(0, 10);
  const endDay = m.endDate ? m.endDate.toISOString().slice(0, 10) : null;
  if (day < startDay || (endDay && day > endDay)) return [];
  const times = medicationTimes(m.times);
  const notBefore = m.createdAt?.getTime() ?? -Infinity;

  if (
    m.frequency === 'every_x_hours' &&
    m.intervalHours &&
    m.intervalHours > 0
  ) {
    const step = m.intervalHours * HOUR_MS;
    const anchor = resolve(startDay, times[0][0], times[0][1]).getTime();
    const dayStart = resolve(day, 0, 0).getTime();
    const nextDayStart = resolve(addDays(day, 1), 0, 0).getTime();
    const k0 = Math.max(0, Math.ceil((dayStart - anchor) / step));
    const out: Date[] = [];
    for (let ms = anchor + k0 * step; ms < nextDayStart; ms += step) {
      if (ms >= notBefore) out.push(new Date(ms));
    }
    return out;
  }
  if (!medicationMatchesDay(m, startDay, day)) return [];
  return resolveTimes(times, day, resolve).filter(
    (at) => at.getTime() >= notBefore,
  );
}

/** Champs d'une routine (ou d'un rappel personnel) qui déterminent ses occurrences. */
export interface RoutineOccurrenceSource {
  schedule: unknown;
  frequency: string;
  createdAt: Date;
  /** Absent : réputée active (les appelants qui lisent la base filtrent déjà `active: true`). */
  active?: boolean;
}

/** Récurrence d'une routine, normalisée une fois (null : sans heure ou inactive, aucun rappel). */
export interface RoutinePlan {
  sch: NormalizedSchedule;
  time: string;
  rec: string;
  createdDay: string;
  createdAt: Date;
}

export function routinePlan(
  r: RoutineOccurrenceSource,
  timeZone: string,
): RoutinePlan | null {
  if (r.active === false) return null;
  const sch = normalizeSchedule(r.schedule);
  if (!sch.time) return null;
  return {
    sch,
    time: sch.time,
    rec: sch.recurrence || r.frequency || 'daily',
    createdDay: localDay(r.createdAt, timeZone),
    createdAt: r.createdAt,
  };
}

/**
 * Occurrences d'une routine le jour LOCAL `day`, selon sa récurrence (`matchesSchedule`) et
 * l'heure murale du fuseau ; aucune avant l'instant de création.
 */
export function routineOccurrencesOn(
  plan: RoutinePlan,
  day: string,
  resolve: LocalTimeResolver,
): Date[] {
  const { sch, time, rec, createdDay, createdAt } = plan;
  if (day < createdDay) return [];
  if (!matchesSchedule({ ...sch, time, recurrence: rec }, day, createdDay)) {
    return [];
  }
  return scheduleOccurrences(sch, rec, time, day, resolve).filter(
    (at) => at.getTime() >= createdAt.getTime(),
  );
}
