/** Réglages à viser et tailles publiées d'une espèce : mêmes lignes dans l'atelier et dans le guide. */
import type { Dimensions, HabitatSpecies, Quantity, SizeReference } from '@/lib/habitat/studio/types';
import { formatDimensions, formatNeed, formatQuantity } from './format';

export type ConditionKey = 'ambient' | 'waterTemp' | 'ph' | 'hardness' | 'salinity' | 'basking' | 'warm' | 'cool' | 'night' | 'humidity' | 'light';

export function conditionRows(locale: string, { water, air, catalog }: Pick<HabitatSpecies, 'water' | 'air' | 'catalog'>, lightHours: Quantity | null, hoursPerDay: string): [ConditionKey, string][] {
  const density = new Intl.NumberFormat(locale, { minimumFractionDigits: 3 });
  const rows: [ConditionKey, string | null][] = [
    ['ambient', formatNeed(locale, catalog?.ambient?.min, catalog?.ambient?.max, '°C')],
    ['waterTemp', formatNeed(locale, water?.tempMin, water?.tempMax, '°C')],
    ['ph', formatNeed(locale, water?.phMin, water?.phMax)],
    ['hardness', formatNeed(locale, water?.hardnessMinDgh, water?.hardnessMaxDgh, '°dGH')],
    ['salinity', water?.salinityMin ? `${density.format(water.salinityMin)}–${density.format(water.salinityMax ?? water.salinityMin)}` : null],
    ['basking', formatNeed(locale, air?.baskingMin, air?.baskingMax, '°C')],
    ['warm', formatNeed(locale, air?.warmMin, air?.warmMax, '°C')],
    ['cool', formatNeed(locale, air?.coolMin, air?.coolMax, '°C')],
    ['night', formatNeed(locale, air?.nightMin, air?.nightMax, '°C')],
    ['humidity', formatNeed(locale, air?.humidityMin, air?.humidityMax, '%')],
    ['light', lightHours ? formatQuantity(locale, lightHours, hoursPerDay) : null],
  ];
  return rows.filter((row): row is [ConditionKey, string] => row[1] !== null);
}

/**
 * Taille publiée, telle qu'elle l'est : trois côtés, ou seulement ceux que la source donne, et le volume
 * d'eau. Un côté absent n'est jamais complété ici (l'atelier, lui, doit en choisir un pour dessiner).
 */
export function publishedSize(locale: string, reference: SizeReference, sideName: (side: keyof Dimensions) => string): string {
  const nf = new Intl.NumberFormat(locale);
  const sides = (['width', 'depth', 'height'] as const).filter((side) => reference[side] !== null);
  const box = sides.length === 3 ? formatDimensions(locale, reference as Dimensions) : sides.map((side) => `${sideName(side)} ${nf.format(reference[side]!)}\u00a0cm`).join(', ');
  const floor = reference.floorCm2 ? `${nf.format(reference.floorCm2 / 10000)}\u00a0m²` : '';
  return [box, floor, reference.litres ? `${nf.format(reference.litres)}\u00a0L` : ''].filter(Boolean).join(' · ');
}
