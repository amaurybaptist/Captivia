/**
 * Poids : enregistré en kilogrammes par l'API, lu et saisi dans l'unité de l'animal. Un gecko se
 * pèse au gramme, un chien au kilo : l'unité est celle choisie pour cet animal, sinon celle que
 * suggère sa dernière pesée, sinon celle de sa classe.
 */
import type { SilhouetteKind } from '@/components/ui/AnimalSilhouette';

export type WeightUnit = 'g' | 'kg';

const PREFERENCE_PREFIX = 'captivia:weight-unit:';

export function readWeightUnit(animalId: string): WeightUnit | null {
  try {
    const stored = window.localStorage.getItem(PREFERENCE_PREFIX + animalId);
    return stored === 'g' || stored === 'kg' ? stored : null;
  } catch {
    return null;
  }
}

/** Mémorise l'unité choisie sur l'appareil ; sans stockage disponible, le choix vaut pour la page. */
export function saveWeightUnit(animalId: string, unit: WeightUnit): void {
  try {
    window.localStorage.setItem(PREFERENCE_PREFIX + animalId, unit);
  } catch {
    /* stockage refusé (navigation privée) */
  }
}

export function defaultWeightUnit(lastKg: number | null | undefined, kind: SilhouetteKind = 'other'): WeightUnit {
  if (typeof lastKg === 'number' && lastKg > 0) return lastKg >= 1 ? 'kg' : 'g';
  return kind === 'mammal' ? 'kg' : 'g';
}

export function weightUnitOf(animalId: string, lastKg: number | null | undefined, kind?: SilhouetteKind): WeightUnit {
  return readWeightUnit(animalId) ?? defaultWeightUnit(lastKg, kind);
}

const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;

/** Valeur saisie → kilogrammes, au dixième de gramme. */
export function toKilograms(value: number, unit: WeightUnit): number {
  return round(unit === 'g' ? value / 1000 : value, 4);
}

/** Kilogrammes → valeur à afficher dans un champ, sans zéro inutile. */
export function fromKilograms(kg: number, unit: WeightUnit): number {
  return unit === 'g' ? round(kg * 1000, 1) : round(kg, 4);
}

/**
 * Poids lisible dans la locale : « 540 g », « 2,34 kg », « 12,5 kg ». Sans unité imposée, en
 * grammes sous un kilo ; le dixième compte sous cent grammes. `signed` donne une variation (« +60 g »).
 */
export function formatWeight(kg: number, locale: string, signed = false, unit?: WeightUnit): string {
  const grams = (unit ?? (Math.abs(kg) < 1 ? 'g' : 'kg')) === 'g';
  const magnitude = Math.abs(kg);
  const digits = grams ? (magnitude < 0.1 ? 1 : 0) : magnitude < 10 ? 3 : magnitude < 100 ? 2 : 1;
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: grams ? 'gram' : 'kilogram',
    unitDisplay: 'short',
    maximumFractionDigits: digits,
    signDisplay: signed ? 'exceptZero' : 'auto',
  }).format(grams ? kg * 1000 : kg);
}
