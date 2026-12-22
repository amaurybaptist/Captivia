/** Géométrie de la courbe de poids : échelles et graduations, sans rendu (testé à part). */
import { addDays, addMonths, dayKey, daysBetween } from './dates';

export interface WeightPoint {
  /** Jour `YYYY-MM-DD`. */
  day: string;
  kg: number;
}

export type WeightPeriod = '3m' | '1y' | 'all';
const PERIOD_MONTHS: Record<Exclude<WeightPeriod, 'all'>, number> = { '3m': 3, '1y': 12 };

/** Pesées dans l'ordre du temps ; le même jour, l'API donne la dernière saisie en tête. Une taille sans poids n'est pas un point de la courbe. */
export function weightPoints(measurements: Array<{ measuredAt: string; weightKg?: number | null }>): WeightPoint[] {
  return measurements
    .flatMap((m) => {
      const day = dayKey(m.measuredAt);
      return day && typeof m.weightKg === 'number' ? [{ day, kg: m.weightKg }] : [];
    })
    .reverse()
    .sort((a, b) => a.day.localeCompare(b.day));
}

/** Période comptée depuis la dernière pesée : un animal pesé en mars garde sa courbe en octobre. */
export function withinPeriod(points: WeightPoint[], period: WeightPeriod): WeightPoint[] {
  const last = points.at(-1);
  if (period === 'all' || !last) return points;
  const from = addMonths(last.day, -PERIOD_MONTHS[period]);
  return points.filter((point) => point.day >= from);
}

/** Périodes qui changent quelque chose : inutile de proposer « 1 an » pour six mois de pesées. */
export function usefulPeriods(points: WeightPoint[]): WeightPeriod[] {
  const shorter = (['3m', '1y'] as const).filter((period) => withinPeriod(points, period).length < points.length);
  return shorter.length > 0 ? [...shorter, 'all'] : [];
}

/** Graduations rondes (1, 2 ou 5 × 10ⁿ) couvrant les valeurs, dans l'unité affichée. */
export function valueTicks(values: number[], target = 4): number[] {
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    const margin = Math.max(Math.abs(max) * 0.05, 0.001);
    min -= margin;
    max += margin;
  }
  const raw = (max - min) / Math.max(1, target - 1);
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 5, 10].find((factor) => factor * power >= raw) ?? 10) * power;
  const ticks: number[] = [];
  for (let i = Math.floor(min / step + 1e-9); i * step < max + step * (1 - 1e-9); i++) ticks.push(Number((i * step).toPrecision(12)));
  return ticks;
}

export interface DayTick {
  day: string;
  /** Précision utile de l'étiquette : jour, mois ou année. */
  grain: 'day' | 'month' | 'year';
}

const DAY_STEPS = [1, 2, 7, 14];
const MONTH_STEPS = [1, 2, 3, 6, 12, 24, 60, 120];

function ends(first: string, last: string, span: number): DayTick[] {
  const grain = span > 3650 ? 'year' : span > 62 ? 'month' : 'day';
  return [{ day: first, grain }, { day: last, grain }];
}

/** Repères de dates réguliers entre deux jours, au plus `max` : jours, puis débuts de mois ou d'année. */
export function dayTicks(first: string, last: string, max: number): DayTick[] {
  const span = daysBetween(first, last);
  if (span <= 0) return [{ day: first, grain: 'day' }];
  const limit = Math.max(2, max);
  for (const step of DAY_STEPS) {
    if (Math.floor(span / step) + 1 <= limit) {
      return Array.from({ length: Math.floor(span / step) + 1 }, (_, i) => ({ day: addDays(first, i * step), grain: 'day' as const }));
    }
  }
  for (const step of MONTH_STEPS) {
    const ticks: DayTick[] = [];
    const month = Number(first.slice(0, 4)) * 12 + Number(first.slice(5, 7)) - 1;
    for (let m = Math.ceil(month / step) * step; ; m += step) {
      const day = addMonths('0000-01-01', m);
      if (day > last) break;
      if (day >= first) ticks.push({ day, grain: step >= 12 ? 'year' : 'month' });
    }
    if (ticks.length > limit) continue;
    // Une période à cheval sur un seul début de mois : ses deux extrémités parlent mieux.
    return ticks.length >= 2 ? ticks : ends(first, last, span);
  }
  return ends(first, last, span);
}
