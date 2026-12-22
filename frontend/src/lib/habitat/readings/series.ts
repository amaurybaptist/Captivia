/** Séries d'une mesure : dernière valeur, points d'une période. */
import type { Reading, ReadingField } from './api';

export const PERIODS = ['month', 'halfYear', 'all'] as const;
export type Period = (typeof PERIODS)[number];

/** Début de la période (`null` : tout l'historique). */
export function periodStart(period: Period, now: Date): Date | null {
  if (period === 'all') return null;
  const start = new Date(now);
  if (period === 'month') start.setDate(start.getDate() - 30);
  else start.setMonth(start.getMonth() - 6);
  return start;
}

export const inPeriod = (readings: Reading[], start: Date | null) =>
  start ? readings.filter((r) => new Date(r.takenAt).getTime() >= start.getTime()) : readings;

export interface SeriesPoint {
  id: string;
  at: Date;
  value: number;
}

/** Points d'une mesure, du plus ancien au plus récent. */
export function seriesOf(readings: Reading[], field: ReadingField): SeriesPoint[] {
  return readings
    .flatMap((r) => (r[field] === null || r[field] === undefined ? [] : [{ id: r.id, at: new Date(r.takenAt), value: r[field] }]))
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Dernière valeur connue d'une mesure, même absente des relevés suivants. */
export const latestOf = (readings: Reading[], field: ReadingField): SeriesPoint | undefined => seriesOf(readings, field).at(-1);

/** Ordre de l'historique : le plus récent d'abord. */
export const sortReadings = (readings: Reading[]) =>
  [...readings].sort((a, b) => b.takenAt.localeCompare(a.takenAt) || b.id.localeCompare(a.id));
