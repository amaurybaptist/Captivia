import type { SilhouetteKind } from '@/components/ui/AnimalSilhouette';

/**
 * Valeurs des formulaires de la fiche animal (fonctions pures, testées) : les champs sont gardés
 * en chaîne pendant la saisie et convertis à l'enregistrement, avec les bornes des DTO backend.
 */

/** Intervalle « toutes les X heures » : entier de 1 à 24, sinon `null`. */
export function parseIntervalHours(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value >= 1 && value <= 24 ? value : null;
}

/** Entier de `min` à `max` (« tous les N jours », « tous les N mois »), sinon `null`. */
export function parseCount(raw: string, min: number, max: number): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value >= min && value <= max ? value : null;
}

/** Bornes du DTO : 365 jours, 60 mois. */
export const MAX_INTERVAL = { every_x_days: 365, every_x_months: 60 } as const;

/**
 * Nombre décimal saisi au clavier français ou anglais (« 4,25 » ou « 4.25 ») : `null` si le champ
 * est vide, `NaN` s'il est illisible.
 */
export function parseDecimal(raw: string): number | null {
  const trimmed = raw.trim().replace(',', '.');
  if (trimmed === '') return null;
  return /^\d*\.?\d+$|^\d+\.$/.test(trimmed) ? Number(trimmed) : NaN;
}

/** Petits, œufs ou éclosions (DTO : entier de 0 à 100 000, une ponte de poisson compte des milliers). */
export const MAX_OFFSPRING_COUNT = 100_000;
export function parseOffspringCount(raw: string): number | null {
  return parseCount(raw, 0, MAX_OFFSPRING_COUNT);
}

export type DateRule = 'required' | 'invalid' | 'future';

/**
 * Date d'un champ `type="date"` : absente, hors des années acceptées par l'API, ou dans le futur
 * quand il s'agit d'un acte déjà fait. `null` si tout va bien.
 */
export function checkDate(value: string, { required = false, past = false, today }: { required?: boolean; past?: boolean; today: string }): DateRule | null {
  if (!value) return required ? 'required' : null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01' || value > '2199-12-31') return 'invalid';
  return past && value > today ? 'future' : null;
}

/** Clé du message associé à une erreur de date. */
export const DATE_ERROR_KEYS: Record<DateRule, string> = {
  required: 'animals.forms.dateRequired',
  invalid: 'animals.forms.dateInvalid',
  future: 'animals.forms.dateFuture',
};

/**
 * Champ texte facultatif : vidé en modification → `null` (l'API efface la valeur) ; vide à la
 * création → `undefined` (champ omis).
 */
export function optionalText(value: string, editing: boolean): string | null | undefined {
  const trimmed = value.trim();
  if (trimmed) return trimmed;
  return editing ? null : undefined;
}

/** Écart de pesée suspect (facteur 10 ou plus avec la pesée précédente) : faute de frappe probable. */
export function isSuspiciousChange(previous: number | null | undefined, next: number | null | undefined): boolean {
  if (!previous || !next || previous <= 0 || next <= 0) return false;
  return next / previous >= 10 || previous / next >= 10;
}

/**
 * Première pesée à faire confirmer : au-delà, l'unité est sans doute la mauvaise (« 45 » saisi en
 * kilogrammes pour un gecko de 45 g). Seuils larges, ils ne servent qu'à poser la question.
 */
const FIRST_WEIGHT_KG: Record<SilhouetteKind, number> = {
  mammal: 100,
  reptile: 30,
  bird: 15,
  amphibian: 2,
  fish: 20,
  invertebrate: 1,
  other: 100,
};
export function isUnlikelyFirstWeight(kg: number, kind: SilhouetteKind): boolean {
  // Classe inconnue (espèce pas encore lue, ou source en panne) : l'unité proposée ne vaut rien, on relit le poids.
  return kind === 'other' || kg > FIRST_WEIGHT_KG[kind];
}
