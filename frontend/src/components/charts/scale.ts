/** Échelles des graphiques maison : graduations rondes, dates alignées sur le calendrier. */

const DAY = 86_400_000;

export interface Scale {
  min: number;
  max: number;
  ticks: number[];
}

/** Échelle à graduations rondes (1, 2, 2,5 ou 5 × 10ⁿ) qui contient toutes les valeurs. */
export function niceScale(values: number[], { floor, ceil, target = 4 }: { floor?: number; ceil?: number; target?: number } = {}): Scale {
  let low = Math.min(...values);
  let high = Math.max(...values);
  // Valeurs toutes égales : une marge autour, pour que la courbe ne colle pas au bord.
  if (low === high) {
    const margin = Math.abs(low) * 0.05 || 0.5;
    low -= margin;
    high += margin;
  }
  if (floor !== undefined) low = Math.max(low, floor);
  if (ceil !== undefined) high = Math.min(high, ceil);
  const raw = (high - low) / target;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw * 0.999) ?? 10 * power;
  const round = (v: number) => Number(v.toPrecision(12));
  const min = round(Math.floor(low / step + 1e-9) * step);
  const max = round(Math.ceil(high / step - 1e-9) * step);
  const ticks = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => round(min + i * step));
  return { min, max, ticks };
}

export type TimeTickUnit = 'hour' | 'day' | 'month' | 'year';

/** Dates rondes entre deux instants : heures, jours, 1ᵉʳ du mois ou 1ᵉʳ janvier, `max` au plus. */
export function timeTicks(from: Date, to: Date, max: number): { unit: TimeTickUnit; ticks: Date[] } {
  const span = to.getTime() - from.getTime();
  const collect = (first: Date, next: (d: Date) => Date) => {
    const ticks: Date[] = [];
    for (let d = first; d.getTime() <= to.getTime() && ticks.length <= max; d = next(d)) {
      if (d.getTime() >= from.getTime()) ticks.push(d);
    }
    return ticks;
  };
  if (span < 2 * DAY) {
    for (const hours of [1, 2, 3, 6, 12, 24]) {
      const first = new Date(from.getFullYear(), from.getMonth(), from.getDate(), Math.ceil(from.getHours() / hours) * hours);
      const ticks = collect(first, (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + hours));
      if (ticks.length <= max) return { unit: 'hour', ticks };
    }
  }
  if (span <= 75 * DAY) {
    for (const days of [1, 2, 5, 7, 10, 14, 21, 28]) {
      // Compté depuis la fin : le dernier jour porte toujours sa date.
      const last = new Date(to.getFullYear(), to.getMonth(), to.getDate());
      const count = Math.floor((last.getTime() - from.getTime()) / (days * DAY));
      if (count + 1 > max) continue;
      const ticks = Array.from({ length: count + 1 }, (_, i) => new Date(last.getFullYear(), last.getMonth(), last.getDate() - (count - i) * days));
      return { unit: 'day', ticks: ticks.filter((d) => d.getTime() >= from.getTime()) };
    }
  }
  for (const months of [1, 2, 3, 6]) {
    const first = new Date(from.getFullYear(), Math.ceil((from.getMonth() + (from.getDate() > 1 ? 1 : 0)) / months) * months, 1);
    const ticks = collect(first, (d) => new Date(d.getFullYear(), d.getMonth() + months, 1));
    if (ticks.length <= max) return { unit: 'month', ticks };
  }
  for (let years = 1; ; years += 1) {
    const ticks = collect(new Date(from.getFullYear() + 1, 0, 1), (d) => new Date(d.getFullYear() + years, 0, 1));
    if (ticks.length <= max) return { unit: 'year', ticks };
  }
}
