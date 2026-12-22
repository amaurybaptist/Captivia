import { draftFromRoutine, newRoutineDraft, routineDraftError, routineRhythm, routineSchedule, routineTypeKey } from '../routines';

const TODAY = '2026-10-14'; // un mercredi
const t = (key: string, values?: Record<string, string | number>) => (values ? `${key} ${Object.values(values).join(' ')}` : key);

describe('horaire d’une routine', () => {
  it('garde les jours d’une routine hebdomadaire quand seule l’heure change', () => {
    const routine = { type: 'nourrissage', frequency: 'weekly', schedule: { days: [1, 3, 5], time: '08:00', startDate: '2026-01-01' } };
    const draft = { ...draftFromRoutine(routine, TODAY), time: '09:00' };
    expect(routineSchedule(draft, routine)).toMatchObject({ days: [1, 3, 5], time: '09:00', startDate: '2026-01-01' });
  });

  it('ne transforme pas le 31 du mois en 28 lors d’une modification en février', () => {
    const routine = { type: 'uvb', frequency: 'monthly', schedule: { time: '08:00', dayOfMonth: 31, startDate: '2026-01-01' } };
    expect(routineSchedule(draftFromRoutine(routine, '2026-02-28'), routine)).toMatchObject({ dayOfMonth: 31, startDate: '2026-01-01' });
  });

  it('retire les réglages de l’ancien rythme, sans toucher à la routine d’origine', () => {
    const routine = { type: 'nourrissage', frequency: 'custom', schedule: { hours: [8, 12] } };
    const next = routineSchedule({ ...draftFromRoutine(routine, TODAY), frequency: 'daily' }, routine);
    expect(next).toEqual({ recurrence: 'daily', time: '08:00' });
    expect(routine.schedule).toEqual({ hours: [8, 12] });
  });

  it('garde ce que le formulaire ne montre pas (saison)', () => {
    const routine = { type: 'uvb', frequency: 'daily', schedule: { time: '08:00', season: 'winter' } };
    expect(routineSchedule(draftFromRoutine(routine, TODAY), routine)).toMatchObject({ season: 'winter' });
  });

  it('un nouvel horaire l’emporte sur d’anciennes heures multiples', () => {
    const routine = { type: 'nourrissage', frequency: 'hourly', schedule: { hours: [8, 14], time: '08:00' } };
    const draft = { ...draftFromRoutine(routine, TODAY), time: '09:00', intervalHours: '3' };
    expect(routineSchedule(draft, routine)).toEqual({ recurrence: 'hourly', time: '09:00', intervalHours: 3 });
  });

  it('un soin ponctuel porte sa date et rien d’autre', () => {
    const draft = newRoutineDraft('2026-10-20', { frequency: 'once', startDate: '2026-10-01' });
    expect(routineSchedule(draft)).toEqual({ recurrence: 'once', time: '08:00', date: '2026-10-20' });
  });

  it('lit l’ancien « weekDay » et les jours en anglais des modèles', () => {
    expect(draftFromRoutine({ type: 'x', frequency: 'weekly', schedule: { weekDay: 4 } }, TODAY).days).toEqual([4]);
    expect(draftFromRoutine({ type: 'x', frequency: 'weekly', schedule: { days: ['sunday', 'monday'] } }, TODAY).days).toEqual([1, 0]);
    // Sans jour : celui d'aujourd'hui.
    expect(draftFromRoutine({ type: 'x', frequency: 'weekly' }, TODAY).days).toEqual([3]);
  });
});

describe('routineDraftError', () => {
  it.each([
    [{ time: '' }, 'time'],
    [{ time: '25:00' }, 'time'],
    [{ frequency: 'once', date: '' }, 'date'],
    [{ frequency: 'weekly', days: [] }, 'days'],
    [{ frequency: 'monthly', dayOfMonth: '32' }, 'dayOfMonth'],
    [{ frequency: 'hourly', intervalHours: '' }, 'intervalHours'],
    [{}, null],
  ])('%j → %s', (patch, error) => {
    expect(routineDraftError(newRoutineDraft(TODAY, patch))).toBe(error);
  });
});

describe('rythme en clair', () => {
  const rhythm = (patch: object) => routineRhythm(newRoutineDraft(TODAY, patch), t, 'fr', (day) => day);
  it('nomme les jours, et les sept jours valent « chaque jour »', () => {
    expect(rhythm({ frequency: 'weekly', days: [1, 4] })).toBe('care.rhythm.weekly lundi et jeudi');
    expect(rhythm({ frequency: 'weekly', days: [1, 2, 3, 4, 5, 6, 0] })).toBe('routines.frequencies.daily');
    expect(rhythm({ frequency: 'monthly', dayOfMonth: '15' })).toBe('care.rhythm.monthly 15');
    expect(rhythm({ frequency: 'hourly', intervalHours: '4' })).toBe('care.rhythm.hourly 4');
    expect(rhythm({ frequency: 'once', date: '2026-10-20' })).toBe('2026-10-20');
  });

  it('un type inconnu n’est pas traduit au hasard', () => {
    expect(routineTypeKey('nourrissage')).toBe('routines.types.feeding');
    expect(routineTypeKey('toString')).toBeUndefined();
    expect(routineTypeKey(null)).toBeUndefined();
  });
});
