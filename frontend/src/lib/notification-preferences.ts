/** Bornes des réglages de rappel, les mêmes que l'API (`UpdateNotificationPreferencesDto`). */

/** Longueur maximale du nom d'un rappel (clé de `types`, `MAX_TYPE_KEY_LENGTH` côté API). */
export const MAX_REMINDER_LABEL_LENGTH = 60;
export const SNOOZE_MIN = 5;
export const SNOOZE_MAX = 120;

/** Délai de report saisi (chaîne du champ) → minutes, ou `null` s'il est vide ou hors bornes. */
export function parseSnooze(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value >= SNOOZE_MIN && value <= SNOOZE_MAX ? value : null;
}
