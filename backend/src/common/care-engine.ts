import type { Prisma } from '@prisma/client';
import {
  MedicationOccurrenceSource,
  REMINDER_ANCHOR_HOUR,
  RoutineOccurrenceSource,
  LocalTimeResolver,
  SCHEDULE_TIME_REGEX,
  medicationOccurrencesOn,
  routineOccurrencesOn,
  routinePlan,
} from './care-occurrences';
import { addDays, localDay, localDayBounds } from './timezone';

/**
 * Moteur des soins : ce qui est à faire (occurrences) et quand le rappeler (rappels), pour les
 * cinq sources du carnet. Un seul calcul pour l'agenda, le flux iCalendar, les rappels du serveur,
 * les points et les rappels que l'app programme sur le téléphone. Les récurrences elles-mêmes sont
 * dans `care-occurrences.ts`.
 *
 * Un animal archivé n'a plus aucun soin : il est écarté ici, à la lecture.
 */

export const CARE_TYPES = [
  'vet_appointment',
  'vaccination',
  'medication',
  'routine',
  'reminder',
] as const;
export type CareType = (typeof CARE_TYPES)[number];

const SOURCE_KEY_PREFIX: Record<CareType, string> = {
  vet_appointment: 'appointment',
  vaccination: 'vaccination',
  medication: 'medication',
  routine: 'routine',
  reminder: 'pref',
};

/** Clé d'une source dans `NotificationEvent.sourceKey` (unique avec le compte et l'instant). */
export function careSourceKey(type: CareType, sourceId: string): string {
  return `${SOURCE_KEY_PREFIX[type]}:${sourceId}`;
}

/** Type d'une clé de source (`null` : clé inconnue, ancienne donnée). */
export function careTypeOfKey(key: string | null | undefined): CareType | null {
  const prefix = (key ?? '').split(':', 1)[0];
  return CARE_TYPES.find((t) => SOURCE_KEY_PREFIX[t] === prefix) ?? null;
}

export interface CareAnimal {
  id: string;
  name: string;
}

export interface RoutineCare extends RoutineOccurrenceSource {
  id: string;
  name: string | null;
  type: string;
  updatedAt: Date;
  animal: CareAnimal;
}

export interface MedicationCare extends MedicationOccurrenceSource {
  id: string;
  name: string;
  dose: string;
  unit: string | null;
  kind?: string;
  notes: string | null;
  updatedAt: Date;
  animal: CareAnimal;
}

export interface VaccinationCare {
  id: string;
  name: string;
  date: Date;
  nextDueDate: Date | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
  animal: CareAnimal;
}

export interface AppointmentCare {
  id: string;
  vetName: string;
  reason: string | null;
  location: string | null;
  date: Date;
  status: string;
  reminderDays: number[];
  /** Rappel N heures avant ; `null` = aucun. */
  reminderHours: number | null;
  createdAt: Date;
  updatedAt: Date;
  animal: CareAnimal;
}

/** Rappel personnel : un sujet des préférences (`NotificationPreference.types`), sans animal. */
export interface PersonalCare extends RoutineOccurrenceSource {
  /** Clé du sujet (« Bain », « uvb »…) : sert d'identifiant. */
  id: string;
  updatedAt: Date;
}

export interface CareSources {
  appointments: AppointmentCare[];
  /** Dernière injection de chaque vaccin (les précédentes n'ont plus d'échéance). */
  vaccinations: VaccinationCare[];
  medications: MedicationCare[];
  routines: RoutineCare[];
  personal: PersonalCare[];
  /** Au moins une source dépasse le plafond de lecture. */
  capped: boolean;
}

// ---------------------------------------------------------------------------
// Vaccins
// ---------------------------------------------------------------------------

/** Jours avant l'échéance d'un vaccin où elle est rappelée (0 = le jour même). */
export const VACCINE_REMINDER_DAYS = [30, 7, 0] as const;

/** « Typhus », « TYPHUS  » et « typhus » sont le même vaccin. */
export function normalizeVaccineName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Dernière injection de chaque vaccin, par animal : elle seule porte une échéance. L'ancienne
 * échéance d'un vaccin déjà refait ne doit ni sonner ni rester « en retard ».
 */
export function latestVaccinations<
  T extends { name: string; date: Date; createdAt?: Date; animalId: string },
>(rows: readonly T[]): T[] {
  const latest = new Map<string, T>();
  for (const row of rows) {
    const key = `${row.animalId}|${normalizeVaccineName(row.name)}`;
    const known = latest.get(key);
    const newer =
      !known ||
      row.date.getTime() > known.date.getTime() ||
      (row.date.getTime() === known.date.getTime() &&
        (row.createdAt?.getTime() ?? 0) > (known.createdAt?.getTime() ?? 0));
    if (newer) latest.set(key, row);
  }
  return [...latest.values()];
}

/** Jour d'échéance (date calendaire), ou `null`. */
export function vaccineDueDay(v: { nextDueDate: Date | null }): string | null {
  return v.nextDueDate ? v.nextDueDate.toISOString().slice(0, 10) : null;
}

/** Instant du `NotificationEvent` qui porte le statut d'une échéance de vaccin (08:00 locale). */
export function vaccineEventAt(day: string, resolve: LocalTimeResolver): Date {
  return resolve(day, REMINDER_ANCHOR_HOUR, 0);
}

// ---------------------------------------------------------------------------
// Rappels
// ---------------------------------------------------------------------------

const HOUR_MS = 3_600_000;

type ReminderSource =
  | { type: 'vet_appointment'; source: AppointmentCare }
  | { type: 'vaccination'; source: VaccinationCare }
  | { type: 'medication'; source: MedicationCare }
  | { type: 'routine'; source: RoutineCare }
  | { type: 'reminder'; source: PersonalCare };

/** Un rappel à donner : son instant, et le soin qu'il annonce. */
export type CareReminder = ReminderSource & {
  sourceKey: string;
  /** Instant du rappel. */
  at: Date;
  /** Instant du soin annoncé (= `at`, sauf rappel donné à l'avance). */
  occurrenceAt: Date;
};

/** Champs lus par `appointmentReminderInstants` (les anciens appelants n'ont pas tout). */
export type AppointmentReminderSource = Pick<
  AppointmentCare,
  'date' | 'status' | 'reminderDays' | 'reminderHours'
> & { createdAt?: Date };

/**
 * Instants de rappel d'un rendez-vous : chacun des « J-N » choisis et le jour même, à 08:00 heure
 * locale, puis N heures avant. Le rappel de 08:00 le jour même est omis quand celui des N heures le
 * précède ou le suit de moins d'une heure ; aucun rappel après l'heure du rendez-vous, ni avant sa
 * saisie.
 */
export function appointmentReminderInstants(
  a: AppointmentReminderSource,
  timeZone: string,
  resolve: LocalTimeResolver,
): Date[] {
  if (a.status !== 'scheduled') return [];
  const day = localDay(a.date, timeZone);
  const instants = new Set<number>();
  for (const n of new Set((a.reminderDays ?? []).slice(0, 10))) {
    if (n > 0) {
      instants.add(
        resolve(addDays(day, -n), REMINDER_ANCHOR_HOUR, 0).getTime(),
      );
    }
  }
  const hoursBefore = a.reminderHours
    ? a.date.getTime() - a.reminderHours * HOUR_MS
    : null;
  if (hoursBefore !== null) instants.add(hoursBefore);
  const sameDay = resolve(day, REMINDER_ANCHOR_HOUR, 0).getTime();
  if (hoursBefore === null || hoursBefore > sameDay + HOUR_MS) {
    instants.add(sameDay);
  }
  const notBefore = a.createdAt?.getTime() ?? -Infinity;
  return [...instants]
    .filter((ms) => ms < a.date.getTime() && ms >= notBefore)
    .sort((x, y) => x - y)
    .map((ms) => new Date(ms));
}

/** Instants de rappel d'une échéance de vaccin : J-30, J-7 et le jour même, à 08:00 locale. */
export function vaccineReminderInstants(
  v: { nextDueDate: Date | null; createdAt?: Date },
  resolve: LocalTimeResolver,
): Date[] {
  const due = vaccineDueDay(v);
  if (!due) return [];
  const notBefore = v.createdAt?.getTime() ?? -Infinity;
  return VACCINE_REMINDER_DAYS.map((n) =>
    vaccineEventAt(addDays(due, -n), resolve),
  ).filter((at) => at.getTime() >= notBefore);
}

/**
 * Tous les rappels du jour LOCAL `day`, par ordre de PRIORITÉ (rendez-vous, vaccins, traitements,
 * routines, rappels personnels) : l'appelant tronque à son plafond, et des routines fréquentes ne
 * doivent jamais évincer un rendez-vous ou une prise.
 */
export function careRemindersOn(
  sources: CareSources,
  day: string,
  timeZone: string,
  resolve: LocalTimeResolver,
): CareReminder[] {
  const out: CareReminder[] = [];
  const { start, end } = localDayBounds(day, timeZone);
  const today = (at: Date) =>
    at.getTime() >= start.getTime() && at.getTime() <= end.getTime();
  const push = (ref: ReminderSource, at: Date, occurrenceAt = at): void => {
    out.push({
      ...ref,
      sourceKey: careSourceKey(ref.type, ref.source.id),
      at,
      occurrenceAt,
    });
  };

  for (const source of sources.appointments) {
    for (const at of appointmentReminderInstants(source, timeZone, resolve)) {
      if (today(at)) push({ type: 'vet_appointment', source }, at, source.date);
    }
  }
  for (const source of sources.vaccinations) {
    const due = vaccineDueDay(source);
    if (!due) continue;
    for (const at of vaccineReminderInstants(source, resolve)) {
      if (today(at)) {
        push({ type: 'vaccination', source }, at, vaccineEventAt(due, resolve));
      }
    }
  }
  for (const source of sources.medications) {
    for (const at of medicationOccurrencesOn(source, day, resolve)) {
      push({ type: 'medication', source }, at);
    }
  }
  for (const source of sources.routines) {
    const plan = routinePlan(source, timeZone);
    if (!plan) continue;
    for (const at of routineOccurrencesOn(plan, day, resolve)) {
      push({ type: 'routine', source }, at);
    }
  }
  for (const source of sources.personal) {
    const plan = routinePlan(source, timeZone);
    if (!plan) continue;
    for (const at of routineOccurrencesOn(plan, day, resolve)) {
      push({ type: 'reminder', source }, at);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Rappels personnels (préférences)
// ---------------------------------------------------------------------------

export interface PersonalReminderPreferences {
  types: unknown;
  typeSchedules: unknown;
  schedule: unknown;
  createdAt: Date;
  updatedAt: Date;
}

const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};

function instantOr(value: unknown, fallback: Date): Date {
  const at = typeof value === 'string' ? new Date(value) : null;
  return at && !Number.isNaN(at.getTime()) ? at : fallback;
}

/**
 * Sujets activés des préférences, comme autant de routines sans animal. `since` et `changedAt`
 * (posés par le serveur à l'enregistrement) datent l'activation et le dernier changement de
 * chaque sujet : la ligne de préférences, elle, est modifiée à chaque réglage. Sans heure propre,
 * un sujet suit le début de la plage de réception, sinon 08:00.
 */
export function personalReminders(
  prefs: PersonalReminderPreferences | null | undefined,
): PersonalCare[] {
  if (!prefs) return [];
  const schedules = record(prefs.typeSchedules);
  const start = record(prefs.schedule).start;
  const fallbackTime =
    typeof start === 'string' && SCHEDULE_TIME_REGEX.test(start)
      ? start
      : `0${REMINDER_ANCHOR_HOUR}:00`;
  return Object.entries(record(prefs.types))
    .slice(0, 100)
    .filter(([, enabled]) => enabled === true)
    .map(([id]) => {
      const raw = Object.prototype.hasOwnProperty.call(schedules, id)
        ? record(schedules[id])
        : {};
      return {
        id,
        schedule: { time: fallbackTime, ...raw },
        frequency: 'daily',
        createdAt: instantOr(raw.since, prefs.createdAt),
        updatedAt: instantOr(raw.changedAt, prefs.updatedAt),
      };
    });
}

// ---------------------------------------------------------------------------
// Lecture en base
// ---------------------------------------------------------------------------

/** Plafond de lecture par source (anti-emballement). */
const SOURCE_TAKE = 1000;

type CareClient = Pick<
  Prisma.TransactionClient,
  | 'routine'
  | 'medication'
  | 'vaccination'
  | 'vetAppointment'
  | 'notificationPreference'
>;

export interface CareSourcesQuery {
  userId: string;
  /** Jours LOCAUX, bornes incluses. */
  fromDay: string;
  toDay: string;
  timeZone: string;
  /** Un ou plusieurs animaux ; les rappels personnels, sans animal, sont alors exclus. */
  animalId?: string | readonly string[];
  /** Lire aussi les rendez-vous au-delà de `toDay` : leurs rappels peuvent tomber avant. */
  withFutureAppointments?: boolean;
}

const ANIMAL_SELECT = { select: { id: true, name: true } } as const;

/** Animaux dont les soins comptent encore : ceux du compte, hors archives. */
export const activeAnimalWhere = (
  userId: string,
  animalId?: string | readonly string[],
) =>
  ({
    userId,
    archivedAt: null,
    ...(animalId
      ? { id: typeof animalId === 'string' ? animalId : { in: [...animalId] } }
      : {}),
  }) satisfies Prisma.AnimalWhereInput;

/** Lit les sources de soins d'un compte utiles à la période (une requête par source). */
export async function loadCareSources(
  prisma: CareClient,
  query: CareSourcesQuery,
): Promise<CareSources> {
  const { userId, fromDay, toDay, timeZone, animalId } = query;
  const start = localDayBounds(fromDay, timeZone).start;
  const end = localDayBounds(toDay, timeZone).end;
  const animal = activeAnimalWhere(userId, animalId);
  const include = { animal: ANIMAL_SELECT };

  const [routines, medications, vaccinations, appointments, prefs] =
    await Promise.all([
      prisma.routine.findMany({
        where: { active: true, animal },
        include,
        orderBy: { id: 'asc' },
        take: SOURCE_TAKE,
      }),
      prisma.medication.findMany({
        where: {
          active: true,
          animal,
          startDate: { lte: new Date(`${toDay}T23:59:59.999Z`) },
          OR: [
            { endDate: null },
            { endDate: { gte: new Date(`${fromDay}T00:00:00.000Z`) } },
          ],
        },
        include,
        orderBy: { id: 'asc' },
        take: SOURCE_TAKE,
      }),
      // Toutes les injections : la dernière de chaque vaccin décide, même sans échéance.
      prisma.vaccination.findMany({
        where: { animal },
        include,
        orderBy: [{ date: 'desc' }, { id: 'asc' }],
        take: SOURCE_TAKE * 5,
      }),
      prisma.vetAppointment.findMany({
        where: {
          animal,
          date: {
            gte: start,
            ...(query.withFutureAppointments ? {} : { lte: end }),
          },
        },
        include,
        orderBy: [{ date: 'asc' }, { id: 'asc' }],
        take: SOURCE_TAKE * 2,
      }),
      animalId
        ? null
        : prisma.notificationPreference.findUnique({
            where: { userId },
            select: {
              types: true,
              typeSchedules: true,
              schedule: true,
              createdAt: true,
              updatedAt: true,
            },
          }),
    ]);

  return {
    routines,
    medications,
    vaccinations: latestVaccinations(vaccinations),
    appointments,
    personal: personalReminders(prefs),
    capped:
      routines.length >= SOURCE_TAKE ||
      medications.length >= SOURCE_TAKE ||
      vaccinations.length >= SOURCE_TAKE * 5 ||
      appointments.length >= SOURCE_TAKE * 2,
  };
}
