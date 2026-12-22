/**
 * Routines : libellés, et passage de l'horaire de l'API au formulaire (et retour). Partagé par la
 * fiche de l'animal, l'agenda et l'ajout d'un animal, pour qu'un même soin s'y règle pareil.
 */
import { formatDay, weekDayOf } from './zoned-time';

/** Types proposés, dans l'ordre du menu. */
export const ROUTINE_TYPES = [
  'nourrissage',
  'changement_eau',
  'entretien',
  'nettoyage_habitat',
  'litiere',
  'promenade',
  'exercice',
  'brossage',
  'hygiene',
  'entrainement',
  'uvb',
  'controle_materiel',
  'controle',
] as const;

const TYPE_KEYS: Record<string, string> = {
  nourrissage: 'routines.types.feeding',
  nettoyage: 'routines.types.cleaning',
  entretien: 'routines.types.cleaning',
  uvb: 'routines.types.uvb',
  controle: 'routines.types.health',
  changement_eau: 'routines.types.waterChange',
  nettoyage_habitat: 'routines.types.habitatCleaning',
  litiere: 'routines.types.litter',
  promenade: 'routines.types.walk',
  exercice: 'routines.types.exercise',
  brossage: 'routines.types.brushing',
  hygiene: 'routines.types.hygiene',
  entrainement: 'routines.types.training',
  controle_materiel: 'routines.types.equipmentCheck',
  // Entrées de l'historique écrites par l'agenda pour les autres soins.
  medication: 'agenda.types.medication',
  vaccination: 'agenda.types.vaccination',
  vet_appointment: 'agenda.types.vet_appointment',
};

/** Clé i18n d'un type de soin, ou undefined s'il est inconnu (affiché tel quel). */
export function routineTypeKey(type: string | null | undefined): string | undefined {
  return type && Object.prototype.hasOwnProperty.call(TYPE_KEYS, type) ? TYPE_KEYS[type] : undefined;
}

/** `custom` n'a aucun réglage : proposé seulement à une ancienne routine qui l'utilise déjà. */
export const ROUTINE_FREQUENCIES = ['daily', 'every_2_days', 'every_3_days', 'weekly', 'monthly', 'hourly', 'once'] as const;

/** Lundi d'abord ; valeurs de l'API (0 = dimanche). */
export const WEEK_DAYS = [1, 2, 3, 4, 5, 6, 0] as const;

export interface RoutineSource {
  id?: string;
  name?: string | null;
  type: string;
  frequency: string;
  schedule?: unknown;
  active?: boolean;
}

export interface RoutineDraft {
  name: string;
  type: string;
  frequency: string;
  time: string;
  /** Jours d'une routine hebdomadaire (0 = dimanche), au moins un. */
  days: number[];
  /** Jour d'un soin ponctuel. */
  date: string;
  /** Premier jour d'un soin qui revient ; vide : dès aujourd'hui. */
  startDate: string;
  dayOfMonth: string;
  /** En chaîne : validé de 1 à 24 à l'enregistrement. */
  intervalHours: string;
  active: boolean;
}

export type RoutineDraftError = 'time' | 'date' | 'days' | 'dayOfMonth' | 'intervalHours';

const NAMED_DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function dayNumber(value: unknown): number | null {
  const day = typeof value === 'string' ? NAMED_DAYS.indexOf(value.toLowerCase()) : Number(value);
  return Number.isInteger(day) && day >= 0 && day <= 6 ? day : null;
}

function sortDays(days: number[]): number[] {
  return [...new Set(days)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
}

export function newRoutineDraft(day: string, patch: Partial<RoutineDraft> = {}): RoutineDraft {
  return {
    name: '',
    type: 'nourrissage',
    frequency: 'daily',
    time: '08:00',
    days: [weekDayOf(day)],
    date: day,
    startDate: '',
    dayOfMonth: String(Number(day.slice(8))),
    intervalHours: '2',
    active: true,
    ...patch,
  };
}

/** Horaire d'une routine ou d'un modèle → formulaire. `days` prime sur l'ancien `weekDay`. */
export function draftFromRoutine(routine: RoutineSource, today: string): RoutineDraft {
  const schedule = (routine.schedule && typeof routine.schedule === 'object' ? routine.schedule : {}) as Record<string, unknown>;
  const text = (key: string) => (typeof schedule[key] === 'string' ? (schedule[key] as string) : '');
  const days = Array.isArray(schedule.days) ? schedule.days.map(dayNumber).filter((d): d is number => d !== null) : [];
  const single = dayNumber(schedule.weekDay ?? undefined);
  const startDate = text('startDate').slice(0, 10);
  const base = newRoutineDraft(startDate || today);
  return {
    ...base,
    name: routine.name ?? '',
    type: routine.type || base.type,
    frequency: text('recurrence') || routine.frequency || 'daily',
    time: text('time') || base.time,
    days: days.length ? sortDays(days) : single !== null ? [single] : base.days,
    date: text('date').slice(0, 10) || today,
    startDate,
    dayOfMonth: typeof schedule.dayOfMonth === 'number' ? String(schedule.dayOfMonth) : base.dayOfMonth,
    intervalHours: typeof schedule.intervalHours === 'number' ? String(schedule.intervalHours) : base.intervalHours,
    active: routine.active !== false,
  };
}

const inRange = (value: string, min: number, max: number) =>
  /^\d+$/.test(value.trim()) && Number(value) >= min && Number(value) <= max;

export function routineDraftError(draft: RoutineDraft): RoutineDraftError | null {
  if (draft.frequency !== 'custom' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.time)) return 'time';
  if (draft.frequency === 'once' && !draft.date) return 'date';
  if (draft.frequency === 'weekly' && draft.days.length === 0) return 'days';
  if (draft.frequency === 'monthly' && !inRange(draft.dayOfMonth, 1, 31)) return 'dayOfMonth';
  if (draft.frequency === 'hourly' && !inRange(draft.intervalHours, 1, 24)) return 'intervalHours';
  return null;
}

/** Champs propres à un rythme : effacés quand le rythme change. */
const FREQUENCY_FIELDS = ['days', 'weekDay', 'date', 'dayOfMonth', 'intervalHours', 'hours', 'hour'];

/**
 * Formulaire → horaire de l'API. Part de l'horaire d'origine : ce que le formulaire ne montre pas
 * (saison, réglages anciens) est rendu tel quel.
 */
export function routineSchedule(draft: RoutineDraft, original?: RoutineSource): Record<string, unknown> {
  const source = (original?.schedule && typeof original.schedule === 'object' ? original.schedule : {}) as Record<string, unknown>;
  const schedule: Record<string, unknown> = { ...source };
  const previous = original ? draftFromRoutine(original, draft.date || '2000-01-01') : null;
  if (previous?.frequency !== draft.frequency) for (const field of FREQUENCY_FIELDS) delete schedule[field];
  // Heures multiples d'un ancien format : gardées tant que l'heure n'est pas touchée.
  if (previous && previous.time !== draft.time) for (const field of ['hours', 'hour']) delete schedule[field];

  schedule.recurrence = draft.frequency;
  if (draft.frequency === 'custom') return schedule;
  schedule.time = draft.time;
  if (draft.frequency === 'once') {
    schedule.date = draft.date;
    delete schedule.startDate;
    return schedule;
  }
  if (draft.startDate) schedule.startDate = draft.startDate;
  else delete schedule.startDate;
  if (draft.frequency === 'weekly') {
    schedule.days = sortDays(draft.days);
    delete schedule.weekDay;
  }
  if (draft.frequency === 'monthly') schedule.dayOfMonth = Number(draft.dayOfMonth);
  if (draft.frequency === 'hourly') schedule.intervalHours = Number(draft.intervalHours);
  return schedule;
}

type Translate = (key: string, values?: Record<string, string | number>) => string;

/** Jour de la semaine (0 : dimanche) dans la langue de la personne ; le 7 janvier 2024 en est un. */
export const weekDayName = (day: number, locale: string, weekday: 'long' | 'short') =>
  formatDay(`2024-01-${String(7 + day).padStart(2, '0')}`, locale, { weekday });

/** Rythme en clair : « Chaque semaine : lundi et jeudi », « Toutes les 4 heures », « Le 15 du mois ». */
export function routineRhythm(draft: RoutineDraft, t: Translate, locale: string, formatDate: (day: string) => string): string {
  switch (draft.frequency) {
    case 'weekly': {
      if (draft.days.length === 7) return t('routines.frequencies.daily');
      const names = draft.days.map((day) => weekDayName(day, locale, 'long'));
      const list = new Intl.ListFormat(locale, { type: 'conjunction' }).format(names);
      return t('care.rhythm.weekly', { days: list });
    }
    case 'monthly':
      return t('care.rhythm.monthly', { day: Number(draft.dayOfMonth) });
    case 'hourly':
      return t('care.rhythm.hourly', { count: Number(draft.intervalHours) || 1 });
    case 'once':
      return draft.date ? formatDate(draft.date) : t('routines.frequencies.once');
    default: {
      const known = ['daily', 'every_2_days', 'every_3_days', 'custom'].includes(draft.frequency);
      return known ? t(`routines.frequencies.${draft.frequency}`) : draft.frequency;
    }
  }
}
