import type { MockExpense } from './mock-api';

const at = (daysAgo: number, hour = 14) => {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  date.setHours(hour, 0, 0, 0);
  return date;
};
const localDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const NO_VALUE = { temperatureC: null, hotspotC: null, humidity: null, ph: null, salinity: null, ammonia: null, nitrite: null, nitrate: null, gh: null, kh: null, waterChangePercent: null, notes: null };

/** Trois relevés de terrarium en une semaine : de quoi dessiner des courbes. */
export const sampleReadings = () =>
  [
    [1, 27, 33],
    [3, 29, 31],
    [6, 26, 34],
  ].map(([daysAgo, temperatureC, hotspotC], i) => ({ ...NO_VALUE, id: `r${i}`, takenAt: at(daysAgo).toISOString(), temperatureC, hotspotC, humidity: 60 + i }));

/** Trois dépenses d'aujourd'hui, en deux devises. */
export const sampleExpenses = (): MockExpense[] =>
  (
    [
      ['vet', 6500, 'EUR', 'Visite annuelle'],
      ['food', 1890, 'EUR', null],
      ['equipment', 4200, 'CHF', 'Ampoule UVB'],
    ] as const
  ).map(([category, amountCents, currency, label], i) => ({ id: `e${i}`, category, amountCents, currency, label, spentAt: localDay(new Date()), createdAt: at(0, i).toISOString(), animal: null }));
