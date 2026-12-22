/**
 * @jest-environment ./jest.timezone-environment.ts
 * @jest-environment-options {"timezone": "America/Martinique"}
 */
import type { Medication, Vaccination } from '../api';
import { currentMedications } from '../carnet';
import { dayKey, formatDay } from '../dates';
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
 * Constat CARNET-03 : une date calendaire est un jour, pas un instant. `calendar-days.auckland`
 * rejoue ce fichier à l'est de Greenwich.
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
});
