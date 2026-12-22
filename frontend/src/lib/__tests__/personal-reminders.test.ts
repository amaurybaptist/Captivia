import {
  personalReminders,
  putReminder,
  remainingSuggestions,
  reminderDraft,
  reminderKeyFrom,
  reminderNameError,
  reminderSchedule,
  removeReminder,
} from '../personal-reminders';

const TODAY = '2026-12-22';
const tables = {
  types: { Mue: true, Bain: false },
  typeSchedules: { Mue: { time: '9:00', recurrence: 'weekly', weekDay: 2, custom: 'gardé' } },
};

describe('rappels personnels', () => {
  it('complète une ancienne entrée pour qu’elle reste acceptée par l’API', () => {
    expect(personalReminders(tables)).toEqual([
      { key: 'Mue', enabled: true, schedule: { time: '09:00', recurrence: 'weekly', weekDay: 2, custom: 'gardé' } },
      { key: 'Bain', enabled: false, schedule: { time: '08:00', recurrence: 'daily' } },
    ]);
  });

  it('un ancien rythme que l’API refuse ne bloque pas les autres rappels', () => {
    const old = {
      types: { Mue: true, Lampe: true, Gaz: true },
      typeSchedules: { Mue: { time: '08:00', recurrence: 'once' }, Lampe: { time: '08:00', recurrence: 'custom' }, Gaz: { time: '08:00', recurrence: 'once', date: '2027-01-02' } },
    };
    const paused = { enabled: false, schedule: { time: '08:00', recurrence: 'daily' } };
    expect(personalReminders(old)).toEqual([
      { key: 'Mue', ...paused },
      { key: 'Lampe', ...paused },
      { key: 'Gaz', enabled: true, schedule: old.typeSchedules.Gaz },
    ]);
  });

  it('modifie un rappel sans perdre ni déplacer les autres', () => {
    const [mue] = personalReminders(tables);
    const next = putReminder(tables, 'Mue', { ...mue, enabled: false });
    expect(Object.keys(next.types)).toEqual(['Mue', 'Bain']);
    expect(next.types).toEqual({ Mue: false, Bain: false });
    expect(next.typeSchedules.Mue).toMatchObject({ weekDay: 2, custom: 'gardé' });
  });

  it('renomme, ajoute et supprime dans les deux tables à la fois', () => {
    const lamp = { key: 'Lampe', enabled: true, schedule: { time: '10:00', recurrence: 'monthly', dayOfMonth: 1 } };
    expect(Object.keys(putReminder(tables, 'Bain', lamp).types)).toEqual(['Mue', 'Lampe']);
    expect(Object.keys(putReminder(tables, null, lamp).typeSchedules)).toEqual(['Mue', 'Bain', 'Lampe']);
    const without = removeReminder(tables, 'Mue');
    expect(without.types).toEqual({ Bain: false });
    expect(Object.keys(without.typeSchedules)).toEqual(['Bain']);
  });

  it('une idée déjà reprise n’est plus proposée, même sous son ancien nom', () => {
    const list = remainingSuggestions(personalReminders({ types: { uvb: true, Mue: true }, typeSchedules: {} }));
    expect(list).not.toContain('UVB / éclairage');
    expect(list).not.toContain('Mue');
    expect(list).toContain('Bain');
  });

  it('une idée traduite garde son identifiant ; un nom libre est nettoyé', () => {
    const german: Record<string, string> = { Mue: 'Häutung' };
    const labelOf = (key: string) => german[key] ?? key;
    expect(reminderKeyFrom(' häutung ', labelOf)).toBe('Mue');
    expect(reminderKeyFrom(' Futter bestellen ', labelOf)).toBe('Futter bestellen');
  });

  it('refuse un nom vide, trop long, déjà pris ou réservé', () => {
    expect(reminderNameError('', null, tables)).toBe('required');
    expect(reminderNameError('__proto__', null, tables)).toBe('required');
    expect(reminderNameError('x'.repeat(61), null, tables)).toBe('tooLong');
    expect(reminderNameError('x'.repeat(60), null, tables)).toBeNull();
    expect(reminderNameError('Bain', null, tables)).toBe('taken');
    expect(reminderNameError('Bain', 'Bain', tables)).toBeNull();
  });

  it('n’envoie que les champs du rythme choisi', () => {
    const draft = reminderDraft({ time: '08:00', recurrence: 'weekly', weekDay: 2 }, TODAY);
    expect(reminderSchedule(draft)).toEqual({ time: '08:00', recurrence: 'weekly', weekDay: 2 });
    expect(reminderSchedule({ ...draft, frequency: 'once', date: '2027-01-02' })).toEqual({ time: '08:00', recurrence: 'once', date: '2027-01-02' });
    expect(reminderSchedule({ ...draft, frequency: 'hourly', intervalHours: '6' })).toEqual({ time: '08:00', recurrence: 'hourly', intervalHours: 6 });
  });
});
