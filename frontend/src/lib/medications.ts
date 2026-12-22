/** Traitements : état du jour et rythme en toutes lettres, partagés par la fiche et le carnet imprimé. */
import type { Medication, MedicationFrequency } from './api';
import { dayKey } from './dates';

export type TreatmentState = 'current' | 'upcoming' | 'ended' | 'stopped';

/** Arrêté à la main, terminé à sa date de fin (ce jour compris dans le traitement), à venir ou en cours. */
export function treatmentState(medication: Medication, today: string): TreatmentState {
  if (!medication.active) return 'stopped';
  const end = dayKey(medication.endDate);
  if (end && end < today) return 'ended';
  const start = dayKey(medication.startDate);
  return start && start > today ? 'upcoming' : 'current';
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
