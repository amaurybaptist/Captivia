/** Traitements : état du jour et rythme en toutes lettres, partagés par la fiche et le carnet imprimé. */
import type { Medication, MedicationFrequency } from './api';
import { addDays, addMonths, dayKey, daysBetween } from './dates';

export type TreatmentState = 'current' | 'upcoming' | 'ended' | 'stopped';

/** Arrêté à la main, terminé à sa date de fin (ce jour compris dans le traitement), à venir ou en cours. */
export function treatmentState(medication: Medication, today: string): TreatmentState {
  if (!medication.active) return 'stopped';
  const end = dayKey(medication.endDate);
  if (end && end < today) return 'ended';
  const start = dayKey(medication.startDate);
  return start && start > today ? 'upcoming' : 'current';
}

/** Jour de la `rank`-ième prise, compté depuis le premier jour ; `null` si le rythme n'espace pas les jours. */
function intakeDay({ frequency, intervalCount, startDate }: Medication, rank: number): string | null {
  const start = dayKey(startDate);
  if (!start) return null;
  if (frequency === 'weekly') return addDays(start, 7 * rank);
  if (frequency === 'every_x_days' && intervalCount) return addDays(start, intervalCount * rank);
  // Toujours depuis le premier jour : du 31 janvier, on passe au 28 février puis au 31 mars.
  if (frequency === 'every_x_months' && intervalCount) return addMonths(start, intervalCount * rank);
  return null;
}

export interface NextIntakes {
  /** Première prise prévue aujourd'hui ou plus tard. */
  day: string;
  /** Celle d'après, si le traitement va jusque-là. */
  following: string | null;
}

/**
 * Prochaines prises d'un traitement espacé (semaines, jours, mois) : la date qu'on cherche six mois
 * plus tard. `null` pour un traitement clos, ou donné chaque jour.
 */
export function nextIntakes(medication: Medication, today: string): NextIntakes | null {
  const state = treatmentState(medication, today);
  if (state === 'ended' || state === 'stopped') return null;
  const start = intakeDay(medication, 0);
  if (!start) return null;
  // Un mois compte au plus 31 jours : ce rang ne dépasse jamais la prochaine prise.
  const count = medication.intervalCount ?? 1;
  const longest = medication.frequency === 'weekly' ? 7 : medication.frequency === 'every_x_days' ? count : count * 31;
  let rank = Math.max(0, Math.floor(daysBetween(start, today) / longest));
  while ((intakeDay(medication, rank) as string) < today) rank++;
  const end = dayKey(medication.endDate);
  const within = (day: string | null) => (day && (!end || day <= end) ? day : null);
  const day = within(intakeDay(medication, rank));
  return day ? { day, following: within(intakeDay(medication, rank + 1)) } : null;
}

export const FREQUENCY_KEYS: Record<MedicationFrequency, string> = {
  daily: 'animals.medications.frequencyDaily',
  every_x_hours: 'animals.medications.frequencyEveryXHours',
  every_x_days: 'animals.medications.frequencyEveryXDays',
  weekly: 'animals.medications.frequencyWeekly',
  every_x_months: 'animals.medications.frequencyEveryXMonths',
};

type Translate = (key: string, values?: Record<string, string | number>) => string;

/** « Toutes les 8 heures », « Tous les 3 mois » ; une fréquence inconnue s'affiche telle quelle. */
export function frequencyText(medication: Medication, t: Translate): string {
  const { frequency, intervalHours, intervalCount } = medication;
  if (frequency === 'every_x_hours' && intervalHours) return t('animals.sheet.everyNHours', { count: intervalHours });
  if (frequency === 'every_x_days' && intervalCount) return t('animals.medications.everyNDays', { count: intervalCount });
  if (frequency === 'every_x_months' && intervalCount) return t('animals.medications.everyNMonths', { count: intervalCount });
  return FREQUENCY_KEYS[frequency] ? t(FREQUENCY_KEYS[frequency]) : frequency;
}

/** « Prochaine dose : 14 févr. 2027 » ; le jour même, la suivante est dite aussi. */
export function nextIntakeText(medication: Medication, today: string, t: Translate, format: (day: string) => string): string | null {
  const next = nextIntakes(medication, today);
  if (!next) return null;
  if (next.day !== today) return t('animals.medications.nextIntake', { date: format(next.day) });
  return next.following ? t('animals.medications.intakeTodayThen', { date: format(next.following) }) : t('animals.medications.intakeToday');
}
