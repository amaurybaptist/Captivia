/**
 * @jest-environment ./jest.timezone-environment.ts
 * @jest-environment-options {"timezone": "America/Martinique"}
 */
import type { Medication, Vaccination } from '../api';
import { currentMedications } from '../carnet';
import { addDays, dayKey, formatDay, localDayKey } from '../dates';
import { nextIntakes } from '../medications';
import { ageOf, animalAlerts, daysFrom, sheetTimeline } from '../today';

const vaccine = (over: Partial<Vaccination>): Vaccination => ({ id: 'v', name: 'Rage', date: '2025-10-02T00:00:00.000Z', ...over });
const treatment = (over: Partial<Medication>): Medication => ({
  id: 'm',
  name: 'Metacam',
  dose: '0,2',
  frequency: 'daily',
  startDate: '2026-09-28T00:00:00.000Z',
  active: true,
  ...over,
});
const animal = { id: 'a', name: 'Kaa' };
const TODAY = '2026-10-02T00:00:00.000Z';

/**
 * Constat CARNET-03 : une date calendaire est un jour, pas un instant. `calendar-days.*` rejoue ce
 * fichier à Auckland, Paris, Montréal, Tokyo et Nouméa.
 */
describe(`dates calendaires (${Intl.DateTimeFormat().resolvedOptions().timeZone})`, () => {
  it('le fuseau demandé est bien appliqué', () => {
    expect(new Date(2026, 9, 2, 12).getTimezoneOffset()).not.toBe(0);
  });

  it.each([
    ['au petit matin', new Date(2026, 9, 2, 0, 30)],
    ['tard le soir', new Date(2026, 9, 2, 23, 30)],
  ])('aujourd’hui reste aujourd’hui %s', (_moment, now) => {
    expect(dayKey(TODAY)).toBe('2026-10-02');
    expect(daysFrom(TODAY, now)).toBe(0);
    expect(daysFrom('2026-10-01', now)).toBe(-1);
    expect(daysFrom('2026-10-03T00:00:00.000Z', now)).toBe(1);
  });

  it.each([
    ['au petit matin', new Date(2026, 9, 2, 0, 30)],
    ['tard le soir', new Date(2026, 9, 2, 23, 30)],
  ])('rappel, traitement et âge comptés sur le jour écrit %s', (_moment, now) => {
    // Rappel dû aujourd'hui : à prévoir, pas en retard.
    expect(animalAlerts({ animal, vaccinations: [vaccine({ nextDueDate: TODAY })] }, now)[0]).toMatchObject({ kind: 'vaccineSoon', days: 0 });
    // Traitement qui commence aujourd'hui : en cours. Le dernier jour se donne encore.
    expect(animalAlerts({ animal, medications: [treatment({ startDate: TODAY })] }, now)).toHaveLength(1);
    expect(currentMedications([treatment({ endDate: TODAY })], now)).toHaveLength(1);
    expect(currentMedications([treatment({ endDate: '2026-10-01T00:00:00.000Z' })], now)).toHaveLength(0);

    expect(ageOf('2025-10-02T00:00:00.000Z', now)).toEqual({ value: 1, unit: 'year' });
    expect(ageOf('2025-10-03T00:00:00.000Z', now)).toEqual({ value: 11, unit: 'month' });

    const events = sheetTimeline(
      { vetAppointments: [], vaccinations: [vaccine({ nextDueDate: TODAY })], measurements: [], healthRecords: [], medications: [] },
      now,
    );
    expect(events.find((event) => event.kind === 'vaccineDue')).toMatchObject({ status: 'due', date: '2026-10-02T12:00:00' });
  });

  it('une date calendaire s’affiche telle qu’elle a été écrite', () => {
    expect(formatDay('2026-03-01T00:00:00.000Z', 'fr')).toBe('1 mars 2026');
    expect(formatDay('2026-03-01', 'fr')).toBe('1 mars 2026');
  });

  it('un instant garde le jour de l’appareil', () => {
    const evening = new Date(2026, 9, 2, 23, 30).toISOString();
    expect(dayKey(evening)).toBe('2026-10-02');
    expect(formatDay(evening, 'fr')).toBe('2 oct. 2026');
  });

  it('un an de jours, changements d’heure et 29 février compris : saisi, enregistré, relu sans glisser', () => {
    // 2028 est bissextile. À chaque jour, les heures où un fuseau ou une heure d'été font déraper un calcul.
    const start = new Date(2027, 11, 30);
    for (let i = 0; i < 400; i++) {
      for (const hour of [0, 2, 3, 12, 23]) {
        const now = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i, hour, 30);
        const typed = localDayKey(now);
        const stored = `${typed}T00:00:00.000Z`;
        if (dayKey(stored) !== typed || daysFrom(stored, now) !== 0) throw new Error(`${typed} ${hour} h : ${dayKey(stored)}, écart ${daysFrom(stored, now)}`);
        if (daysFrom(addDays(typed, 1), now) !== 1 || daysFrom(addDays(typed, -1), now) !== -1) throw new Error(`voisins du ${typed} à ${hour} h`);
        const shown = formatDay(stored, 'fr', { day: '2-digit', month: '2-digit', year: 'numeric' });
        if (shown?.split('/').reverse().join('-') !== typed) throw new Error(`${typed} affiché ${shown}`);
      }
    }
  });

  it('né un 29 février : un an de plus le 1er mars, les années ordinaires', () => {
    const born = '2024-02-29T00:00:00.000Z';
    expect(ageOf(born, new Date(2025, 1, 28, 23, 30))).toEqual({ value: 11, unit: 'month' });
    expect(ageOf(born, new Date(2025, 2, 1, 0, 30))).toEqual({ value: 1, unit: 'year' });
    expect(ageOf(born, new Date(2028, 1, 29, 0, 30))).toEqual({ value: 4, unit: 'year' });
  });

  describe('prochaine dose d’un traitement espacé', () => {
    const monthly = (over: Partial<Medication> = {}) =>
      treatment({ frequency: 'every_x_months', intervalCount: 1, startDate: '2027-01-31T00:00:00.000Z', ...over });

    it.each([
      ['2027-01-31', '2027-01-31', '2027-02-28'],
      ['2027-02-01', '2027-02-28', '2027-03-31'],
      ['2027-03-01', '2027-03-31', '2027-04-30'],
      ['2028-02-15', '2028-02-29', '2028-03-31'],
    ])('tous les mois depuis le 31 janvier, vu le %s : %s puis %s', (today, day, following) => {
      expect(nextIntakes(monthly(), today)).toEqual({ day, following });
    });

    it('semaines, jours et mois se comptent depuis le premier jour, même des années après', () => {
      expect(nextIntakes(treatment({ frequency: 'weekly', startDate: '2026-10-21T00:00:00.000Z' }), '2026-10-29')?.day).toBe('2026-11-04');
      expect(nextIntakes(treatment({ frequency: 'every_x_days', intervalCount: 15, startDate: '2026-03-20T00:00:00.000Z' }), '2026-04-01')?.day).toBe('2026-04-04');
      expect(nextIntakes(monthly({ intervalCount: 3, startDate: '2016-11-30T00:00:00.000Z' }), '2027-02-01')?.day).toBe('2027-02-28');
    });

    it('à venir : le premier jour ; borné par la date de fin ; rien si clos ou donné chaque jour', () => {
      expect(nextIntakes(monthly(), '2026-12-25')?.day).toBe('2027-01-31');
      expect(nextIntakes(monthly({ endDate: '2027-02-28T00:00:00.000Z' }), '2027-02-28')).toEqual({ day: '2027-02-28', following: null });
      expect(nextIntakes(monthly({ endDate: '2027-03-15T00:00:00.000Z' }), '2027-03-01')).toBeNull();
      expect(nextIntakes(monthly({ active: false }), '2027-02-01')).toBeNull();
      expect(nextIntakes(treatment({}), '2026-10-02')).toBeNull();
      expect(nextIntakes(treatment({ frequency: 'every_x_hours', intervalHours: 8 }), '2026-10-02')).toBeNull();
    });
  });
});
