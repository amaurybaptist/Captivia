import {
  dayInZone,
  daysBetween,
  formatTime,
  isDayKey,
  LocalTimeError,
  monthCells,
  sameClock,
  shiftDay,
  shiftDayByMonths,
  shiftMonth,
  weekDayOf,
  zonedInput,
  zonedInstant,
} from '../zoned-time';

describe('jours du calendrier', () => {
  it('compose une grille de 42 jours commençant le lundi, y compris à cheval sur les années', () => {
    const cells = monthCells('2027-01');
    expect(cells).toHaveLength(42);
    expect(cells[0]).toBe('2026-12-28');
    expect(cells[41]).toBe('2027-02-07');
  });

  it('respecte février bissextile et les changements de mois', () => {
    expect(shiftDay('2024-02-28', 1)).toBe('2024-02-29');
    expect(shiftDay('2024-02-29', 1)).toBe('2024-03-01');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });

  it('un mois plus tard tombe au dernier jour si le mois est plus court', () => {
    expect(shiftDayByMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(shiftDayByMonths('2026-03-31', -1)).toBe('2026-02-28');
    expect(shiftDayByMonths('2026-03-15', 1)).toBe('2026-04-15');
  });

  it('compte les jours sans se tromper au changement d’heure', () => {
    expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2);
    expect(daysBetween('2026-03-30', '2026-03-28')).toBe(-2);
    expect(weekDayOf('2026-12-22')).toBe(2);
  });

  it('reconnaît un jour valide', () => {
    expect(isDayKey('2026-02-28')).toBe(true);
    for (const bad of ['2026-02-30', '2026-2-3', '', null, 'demain']) expect(isDayKey(bad)).toBe(false);
  });
});

describe('heures du compte', () => {
  it.each([
    ['2026-01-15T09:30', '2026-01-15T08:30:00.000Z'],
    ['2026-07-15T09:30', '2026-07-15T07:30:00.000Z'],
  ])('convertit %s dans le fuseau du compte', (input, iso) => {
    expect(zonedInstant(input, 'Europe/Brussels')).toBe(iso);
    expect(zonedInput(iso, 'Europe/Brussels')).toBe(input);
  });

  it('refuse une heure sautée au passage à l’heure d’été, en disant pourquoi', () => {
    expect(() => zonedInstant('2026-03-29T02:30', 'Europe/Brussels')).toThrow(LocalTimeError);
    expect(() => zonedInstant('2026-03-29T02:30', 'Europe/Brussels')).toThrow('skipped');
  });

  it('une heure doublée à l’automne vaut la première', () => {
    expect(zonedInstant('2026-10-25T02:30', 'Europe/Brussels')).toBe('2026-10-25T00:30:00.000Z');
  });

  it('refuse les dates impossibles', () => {
    expect(() => zonedInstant('2026-02-30T08:00', 'Europe/Brussels')).toThrow('invalid');
    expect(() => zonedInstant('', 'Europe/Brussels')).toThrow('invalid');
  });

  it('donne le jour du compte autour de minuit', () => {
    expect(dayInZone('2026-10-17T22:30:00Z', 'Europe/Brussels')).toBe('2026-10-18');
    expect(dayInZone('2026-10-17T01:00:00Z', 'America/Toronto')).toBe('2026-10-16');
  });

  it('affiche l’heure du compte dans la langue de la personne', () => {
    expect(formatTime('2026-07-03T06:35:00Z', 'fr', 'Europe/Brussels')).toBe('08:35');
    expect(formatTime('2026-07-03T18:35:00Z', 'en', 'UTC')).toMatch(/^06:35\sPM$/);
  });
});

describe('sameClock', () => {
  const winter = new Date('2026-01-10T12:00:00Z');
  it('Paris et Bruxelles : même heure, rien à proposer', () => {
    expect(sameClock('Europe/Paris', 'Europe/Brussels', winter)).toBe(true);
    expect(sameClock('Europe/Paris', 'Europe/Lisbon', winter)).toBe(false);
  });
  it('un fuseau inconnu du navigateur ne propose rien', () => {
    expect(sameClock('Europe/Paris', 'Mars/Olympus', winter)).toBe(true);
  });
});
