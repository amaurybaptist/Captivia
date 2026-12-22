import type { Medication } from '../api';
import { breedingCounted, breedingEventKey, breedingEventsFor } from '../breeding';
import { setFlash, takeFlash } from '../flash';
import { frequencyText, treatmentState } from '../medications';
import { latinName } from '../today';
import { dayTicks, usefulPeriods, valueTicks, weightPoints, withinPeriod } from '../weight-series';

const medication = (over: Partial<Medication>): Medication =>
  ({ id: 'm', name: 'Metacam', dose: '1', frequency: 'daily', startDate: '2026-06-01T00:00:00.000Z', endDate: null, active: true, ...over }) as Medication;

describe('traitements', () => {
  it('le dernier jour compte encore dans le traitement ; un arrêt l’emporte sur les dates', () => {
    const ending = medication({ endDate: '2026-06-15T00:00:00.000Z' });
    expect(treatmentState(ending, '2026-06-15')).toBe('current');
    expect(treatmentState(ending, '2026-06-16')).toBe('ended');
    expect(treatmentState(medication({ startDate: '2026-06-20T00:00:00.000Z' }), '2026-06-15')).toBe('upcoming');
    expect(treatmentState(medication({ active: false }), '2026-06-15')).toBe('stopped');
  });

  it('rythme en toutes lettres, intervalle compris ; sans intervalle, le libellé général', () => {
    const t = (key: string, values?: Record<string, string | number>) => (values ? `${key}:${values.count}` : key);
    expect(frequencyText(medication({ frequency: 'every_x_hours', intervalHours: 8 }), t)).toBe('animals.sheet.everyNHours:8');
    expect(frequencyText(medication({ frequency: 'every_x_months', intervalCount: 3 }), t)).toBe('animals.medications.everyNMonths:3');
    expect(frequencyText(medication({ frequency: 'every_x_days', intervalCount: null }), t)).toBe('animals.medications.frequencyEveryXDays');
  });
});

describe('reproduction selon la classe (CARNET-06)', () => {
  it('la ponte existe partout sauf chez les mammifères, la gestation partout sauf chez les oiseaux', () => {
    for (const kind of ['bird', 'reptile', 'fish', 'amphibian', 'arthropod', 'other'] as const) expect(breedingEventsFor(kind)).toContain('laying');
    expect(breedingEventsFor('mammal')).not.toContain('laying');
    expect(breedingEventsFor('bird')).not.toContain('pregnancy');
    expect(breedingEventsFor('reptile')).toContain('birth');
  });

  it('chaque événement compte ce qu’il montre', () => {
    expect(breedingCounted('laying')).toBe('eggs');
    expect(breedingCounted('hatching')).toBe('hatched');
    expect(breedingCounted('birth')).toBe('offspring');
    expect(breedingEventKey('mating', 'reptile')).not.toBe(breedingEventKey('mating', 'mammal'));
  });
});

describe('courbe de poids', () => {
  const measured = (measuredAt: string, weightKg: number | null) => ({ measuredAt, weightKg });

  it('points dans l’ordre du temps, une taille seule n’en est pas un', () => {
    expect(
      weightPoints([measured('2026-03-01T00:00:00.000Z', 2), measured('2026-02-01T00:00:00.000Z', null), measured('2026-01-01T00:00:00.000Z', 1)]),
    ).toEqual([
      { day: '2026-01-01', kg: 1 },
      { day: '2026-03-01', kg: 2 },
    ]);
  });

  it('deux pesées le même jour : la courbe finit sur la dernière saisie, que l’API donne en tête', () => {
    const day = '2026-03-01T00:00:00.000Z';
    expect(weightPoints([measured(day, 6.4), measured(day, 64)]).map((point) => point.kg)).toEqual([64, 6.4]);
  });

  it('période comptée depuis la dernière pesée, et proposée seulement si elle change la courbe', () => {
    const points = ['2024-01-10', '2025-06-10', '2025-12-10', '2026-03-10'].map((day) => ({ day, kg: 1 }));
    expect(withinPeriod(points, '3m').map((p) => p.day)).toEqual(['2025-12-10', '2026-03-10']);
    expect(usefulPeriods(points)).toEqual(['3m', '1y', 'all']);
    expect(usefulPeriods(points.slice(2))).toEqual([]);
  });

  it('graduations rondes qui encadrent les valeurs, même pour un poids constant', () => {
    expect(valueTicks([37, 63])).toEqual([30, 40, 50, 60, 70]);
    const flat = valueTicks([4.2, 4.2]);
    expect(Math.min(...flat)).toBeLessThan(4.2);
    expect(Math.max(...flat)).toBeGreaterThan(4.2);
  });

  it('dates : au plus le nombre demandé, régulières, dans l’intervalle', () => {
    const ticks = dayTicks('2025-03-29', '2026-12-19', 4);
    expect(ticks.map((tick) => tick.day)).toEqual(['2025-07-01', '2026-01-01', '2026-07-01']);
    expect(dayTicks('2026-01-01', '2026-01-04', 6)).toHaveLength(4);
    expect(dayTicks('2026-01-01', '2026-01-01', 6)).toHaveLength(1);
  });
});

describe('nom latin', () => {
  it('un nom français rangé dans `canonicalName` ne passe pas pour le binôme', () => {
    expect(latinName({ canonicalName: 'Gecko Léopard', scientificName: 'Eublepharis macularius' })).toBe('Eublepharis macularius');
    expect(latinName({ canonicalName: 'Canis lupus familiaris', scientificName: 'Canis lupus familiaris Linnaeus, 1758' })).toBe('Canis lupus familiaris');
  });
});

describe('message d’un écran à l’autre', () => {
  it('se lit une seule fois', () => {
    setFlash('Supprimé.');
    expect(takeFlash()).toBe('Supprimé.');
    expect(takeFlash()).toBeNull();
  });
});
