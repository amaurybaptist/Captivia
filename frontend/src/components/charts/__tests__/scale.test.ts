import { niceScale, timeTicks } from '../scale';

describe('niceScale', () => {
  it('contient les valeurs, avec des graduations rondes', () => {
    const scale = niceScale([24.3, 25.9, 24, 26]);
    expect(scale.min).toBeLessThanOrEqual(24);
    expect(scale.max).toBeGreaterThanOrEqual(26);
    expect(scale.ticks).toEqual([24, 24.5, 25, 25.5, 26]);
  });

  it('valeurs égales, nulles ou à la limite physique : jamais d’échelle vide ni négative', () => {
    for (const values of [[7], [0, 0], [0], [100, 100]]) {
      const { min, max, ticks } = niceScale(values, { floor: 0, ceil: 100 });
      expect(max).toBeGreaterThan(min);
      expect(min).toBeGreaterThanOrEqual(0);
      expect(max).toBeLessThanOrEqual(100);
      expect(ticks.length).toBeGreaterThanOrEqual(2);
      expect(ticks.length).toBeLessThanOrEqual(7);
    }
  });

  it('densités proches : pas de graduation 1,0249999', () => {
    expect(niceScale([1.021, 1.026]).ticks).toEqual([1.02, 1.022, 1.024, 1.026]);
  });
});

describe('timeTicks', () => {
  const at = (iso: string) => new Date(`${iso}T12:00:00`);
  it.each([
    ['heures', '2026-12-22', '2026-12-23', 'hour'],
    ['30 jours', '2026-11-22', '2026-12-22', 'day'],
    ['six mois', '2026-06-22', '2026-12-22', 'month'],
    ['quatre ans', '2022-06-22', '2026-12-22', 'year'],
  ])('%s : dates rondes, dans la période, pas plus de cinq', (_label, from, to, unit) => {
    const result = timeTicks(at(from), at(to), 5);
    expect(result.unit).toBe(unit);
    expect(result.ticks.length).toBeGreaterThanOrEqual(2);
    expect(result.ticks.length).toBeLessThanOrEqual(5);
    for (const tick of result.ticks) {
      expect(tick.getTime()).toBeGreaterThanOrEqual(at(from).getTime());
      expect(tick.getTime()).toBeLessThanOrEqual(at(to).getTime());
      expect(tick.getMinutes()).toBe(0);
    }
  });
});
