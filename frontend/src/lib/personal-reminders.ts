/**
 * Rappels personnels (« Mue », « Bain »…), sans animal : lecture et écriture dans les préférences
 * (`types` : actif ou non ; `typeSchedules` : rythme). L'API reçoit les deux tables entières.
 */
import { MAX_REMINDER_LABEL_LENGTH } from './notification-preferences';
import type { ReminderSchedule, ReminderSettings } from './reminder-settings';
import { reminderLabelKey } from './reminder-labels';
import { draftFromRoutine, type RoutineDraft } from './routines';
import { isDayKey } from './zoned-time';

/** Idées proposées ; ces textes sont aussi les identifiants enregistrés. */
export const SUGGESTED_REMINDERS = [
  'Nourrissage',
  'Nettoyage',
  'UVB / éclairage',
  'Santé',
  'Rappel vétérinaire',
  'Mue',
  'Pondération',
  'Bain',
  'Température',
  'Humidité',
];

const DEFAULT_SCHEDULE: ReminderSchedule = { time: '08:00', recurrence: 'daily' };
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);

export interface PersonalReminder {
  key: string;
  enabled: boolean;
  schedule: ReminderSchedule;
}

export type RemindersPatch = Pick<ReminderSettings, 'types' | 'typeSchedules'>;

type Tables = Pick<ReminderSettings, 'types' | 'typeSchedules'>;

/** Rythmes acceptés par l'API ; un rappel ponctuel exige sa date. */
const RECURRENCES = ['daily', 'every_2_days', 'every_3_days', 'weekly', 'monthly', 'hourly', 'once'];

/**
 * Rappels enregistrés, chacun avec un rythme complet : une seule entrée refusée bloquerait
 * l'enregistrement de toutes les autres. Un ancien rythme illisible, qui ne sonnait jamais, est
 * rendu en pause.
 */
export function personalReminders({ types, typeSchedules }: Tables): PersonalReminder[] {
  return [...new Set([...Object.keys(types), ...Object.keys(typeSchedules)])].map((key) => {
    const raw = typeSchedules[key];
    const recurrence = raw?.recurrence;
    if (recurrence && (!RECURRENCES.includes(recurrence) || (recurrence === 'once' && !isDayKey(raw.date)))) {
      return { key, enabled: false, schedule: DEFAULT_SCHEDULE };
    }
    // Ancien format « 8:00 » : complété, seul « 08:00 » est accepté par l'API.
    const time = raw?.time && /^\d:[0-5]\d$/.test(raw.time) ? `0${raw.time}` : raw?.time;
    return { key, enabled: types[key] === true, schedule: { ...DEFAULT_SCHEDULE, ...raw, ...(time ? { time } : {}) } };
  });
}

/** Idées pas encore reprises, clés historiques comprises (« uvb » vaut « UVB / éclairage »). */
export function remainingSuggestions(reminders: PersonalReminder[]): string[] {
  const used = new Set(reminders.map(({ key }) => reminderLabelKey(key) ?? key));
  return SUGGESTED_REMINDERS.filter((key) => !used.has(reminderLabelKey(key) ?? key));
}

export function reminderDraft(schedule: ReminderSchedule, today: string): RoutineDraft {
  return draftFromRoutine({ type: '', frequency: schedule.recurrence ?? 'daily', schedule }, today);
}

export function reminderSchedule(draft: RoutineDraft): ReminderSchedule {
  const { frequency, time, startDate } = draft;
  return {
    time,
    recurrence: frequency,
    ...(frequency === 'once' ? { date: draft.date } : startDate ? { startDate } : {}),
    ...(frequency === 'weekly' ? { weekDay: draft.days[0] } : {}),
    ...(frequency === 'monthly' ? { dayOfMonth: Number(draft.dayOfMonth) } : {}),
    ...(frequency === 'hourly' ? { intervalHours: Number(draft.intervalHours) } : {}),
  };
}

export type ReminderNameError = 'required' | 'tooLong' | 'taken';

/** Texte saisi → identifiant : une idée connue garde le sien, quelle que soit la langue. */
export function reminderKeyFrom(name: string, labelOf: (key: string) => string): string {
  const clean = name.trim();
  return SUGGESTED_REMINDERS.find((key) => labelOf(key).toLowerCase() === clean.toLowerCase()) ?? clean;
}

export function reminderNameError(key: string, previous: string | null, tables: Tables): ReminderNameError | null {
  if (!key || FORBIDDEN.has(key)) return 'required';
  if (key.length > MAX_REMINDER_LABEL_LENGTH) return 'tooLong';
  if (key !== previous && (key in tables.types || key in tables.typeSchedules)) return 'taken';
  return null;
}

function tablesOf(reminders: PersonalReminder[]): RemindersPatch {
  return {
    types: Object.fromEntries(reminders.map(({ key, enabled }) => [key, enabled])),
    typeSchedules: Object.fromEntries(reminders.map(({ key, schedule }) => [key, schedule])),
  };
}

export function removeReminder(tables: Tables, key: string): RemindersPatch {
  return tablesOf(personalReminders(tables).filter((reminder) => reminder.key !== key));
}

/** Ajoute, modifie ou renomme (`previous`) un rappel, sans changer l'ordre des autres. */
export function putReminder(tables: Tables, previous: string | null, reminder: PersonalReminder): RemindersPatch {
  const reminders = personalReminders(tables);
  const known = reminders.some(({ key }) => key === previous);
  return tablesOf(known ? reminders.map((item) => (item.key === previous ? reminder : item)) : [...reminders, reminder]);
}
