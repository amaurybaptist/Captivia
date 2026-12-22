import {
  MedicationOccurrenceSource,
  medicationOccurrencesOn,
  routineOccurrencesOn,
  routinePlan,
} from './care-occurrences';
import { addDays, makeLocalTimeResolver } from './timezone';

/**
 * Prises de médicament par fréquence — source unique des rappels serveur, de l'Agenda et des
 * rappels locaux de l'app. Fuseau Europe/Paris ; changements d'heure 2026 : dimanche 29 mars
 * (02:00 → 03:00) et dimanche 25 octobre (03:00 → 02:00).
 */
const paris = makeLocalTimeResolver('Europe/Paris');
const iso = (dates: Date[]) => dates.map((d) => d.toISOString());

/** Heure murale à Paris (Intl, indépendant du code testé). */
const parisWall = (d: Date) =>
  new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);

const med = (
  over: Partial<MedicationOccurrenceSource>,
): MedicationOccurrenceSource => ({
  startDate: new Date('2026-10-21T00:00:00Z'),
  endDate: null,
  frequency: 'daily',
  intervalHours: null,
  ...over,
});

/** Toutes les prises sur `n` jours locaux à partir de `from`. */
const takes = (m: MedicationOccurrenceSource, from: string, n: number) =>
  Array.from({ length: n }, (_, i) => addDays(from, i)).flatMap((d) =>
    medicationOccurrencesOn(m, d, paris),
  );

describe('medicationOccurrencesOn — quotidien', () => {
  it('08:00 locale chaque jour de [début ; fin], rien avant ni après', () => {
    const m = med({
      startDate: new Date('2026-10-23T00:00:00Z'),
      endDate: new Date('2026-10-27T00:00:00Z'),
    });
    expect(iso(takes(m, '2026-10-20', 10))).toEqual([
      '2026-10-23T06:00:00.000Z', // vendredi, heure d'été
      '2026-10-24T06:00:00.000Z',
      '2026-10-25T07:00:00.000Z', // dimanche du passage à l'heure d'hiver : toujours 08:00
      '2026-10-26T07:00:00.000Z',
      '2026-10-27T07:00:00.000Z', // date de fin incluse
    ]);
  });

  it('médicament inactif : aucune prise', () => {
    expect(takes(med({ active: false }), '2026-10-21', 14)).toEqual([]);
  });

  it('fréquence inconnue (donnée historique) : comme quotidien', () => {
    expect(takes(med({ frequency: 'custom' }), '2026-10-21', 3)).toHaveLength(
      3,
    );
  });
});

describe('medicationOccurrencesOn — hebdomadaire', () => {
  it('uniquement le jour de la semaine du début, à 08:00 locale, à travers le passage à l’heure d’hiver', () => {
    // Début le mercredi 21/10/2026 ; passage à l'heure d'hiver le dimanche 25/10.
    const all = takes(med({ frequency: 'weekly' }), '2026-10-14', 28);
    expect(iso(all)).toEqual([
      '2026-10-21T06:00:00.000Z', // 08:00 CEST
      '2026-10-28T07:00:00.000Z', // 08:00 CET
      '2026-11-04T07:00:00.000Z',
    ]);
    for (const d of all) expect(parisWall(d)).toBe('mercredi 08:00');
  });

  it('à travers le passage à l’heure d’été, y compris un début le dimanche du changement', () => {
    const wed = takes(
      med({
        frequency: 'weekly',
        startDate: new Date('2026-03-25T00:00:00Z'),
      }),
      '2026-03-20',
      20,
    );
    expect(iso(wed)).toEqual([
      '2026-03-25T07:00:00.000Z', // 08:00 CET
      '2026-04-01T06:00:00.000Z', // 08:00 CEST
      '2026-04-08T06:00:00.000Z',
    ]);
    const sunday = takes(
      med({
        frequency: 'weekly',
        startDate: new Date('2026-03-29T00:00:00Z'),
      }),
      '2026-03-22',
      15,
    );
    expect(iso(sunday)).toEqual([
      '2026-03-29T06:00:00.000Z',
      '2026-04-05T06:00:00.000Z',
    ]);
    for (const d of sunday) expect(parisWall(d)).toBe('dimanche 08:00');
  });

  it('aucune prise les 6 autres jours de la semaine, ni après la fin du traitement', () => {
    const m = med({
      frequency: 'weekly',
      endDate: new Date('2026-11-03T00:00:00Z'), // mardi : le mercredi 04/11 est exclu
    });
    for (let i = 1; i <= 6; i++) {
      expect(
        medicationOccurrencesOn(m, addDays('2026-10-21', i), paris),
      ).toEqual([]);
    }
    expect(iso(takes(m, '2026-10-21', 21))).toEqual([
      '2026-10-21T06:00:00.000Z',
      '2026-10-28T07:00:00.000Z',
    ]);
  });
});

describe('medicationOccurrencesOn — toutes les N heures', () => {
  it('grille depuis 08:00 locale du premier jour (toutes les 6 h)', () => {
    const m = med({ frequency: 'every_x_hours', intervalHours: 6 });
    expect(iso(medicationOccurrencesOn(m, '2026-10-20', paris))).toEqual([]);
    expect(iso(medicationOccurrencesOn(m, '2026-10-21', paris))).toEqual([
      '2026-10-21T06:00:00.000Z', // 08:00
      '2026-10-21T12:00:00.000Z', // 14:00
      '2026-10-21T18:00:00.000Z', // 20:00
    ]);
    expect(iso(medicationOccurrencesOn(m, '2026-10-22', paris))).toEqual([
      '2026-10-22T00:00:00.000Z', // 02:00
      '2026-10-22T06:00:00.000Z',
      '2026-10-22T12:00:00.000Z',
      '2026-10-22T18:00:00.000Z',
    ]);
  });

  it('intervalles RÉELS conservés au passage à l’heure d’été (toutes les 8 h)', () => {
    const m = med({
      frequency: 'every_x_hours',
      intervalHours: 8,
      startDate: new Date('2026-03-28T00:00:00Z'),
    });
    const all = takes(m, '2026-03-28', 2);
    expect(iso(all)).toEqual([
      '2026-03-28T07:00:00.000Z', // 08:00 CET
      '2026-03-28T15:00:00.000Z', // 16:00 CET
      '2026-03-28T23:00:00.000Z', // 00:00 le 29 (CET)
      '2026-03-29T07:00:00.000Z', // 09:00 CEST
      '2026-03-29T15:00:00.000Z', // 17:00 CEST
    ]);
    for (let i = 1; i < all.length; i++) {
      expect(all[i].getTime() - all[i - 1].getTime()).toBe(8 * 3_600_000);
    }
  });

  it('sans intervalle valide : une prise à 08:00 (comme quotidien)', () => {
    const m = med({ frequency: 'every_x_hours', intervalHours: null });
    expect(iso(medicationOccurrencesOn(m, '2026-10-22', paris))).toEqual([
      '2026-10-22T06:00:00.000Z',
    ]);
  });
});

describe('routineOccurrencesOn — inactive / avant la création', () => {
  const r = {
    schedule: { time: '07:30', recurrence: 'daily' },
    frequency: 'daily',
    createdAt: new Date('2026-10-21T10:00:00Z'),
  };

  it('créée à midi pour 07:30 : commence le lendemain, jamais « en retard » le jour même', () => {
    const plan = routinePlan(r, 'Europe/Paris');
    expect(plan).not.toBeNull();
    expect(routineOccurrencesOn(plan!, '2026-10-20', paris)).toEqual([]);
    expect(routineOccurrencesOn(plan!, '2026-10-21', paris)).toEqual([]);
    expect(iso(routineOccurrencesOn(plan!, '2026-10-22', paris))).toEqual([
      '2026-10-22T05:30:00.000Z',
    ]);
    expect(iso(routineOccurrencesOn(plan!, '2026-10-26', paris))).toEqual([
      '2026-10-26T06:30:00.000Z',
    ]);
  });

  it('routine inactive : aucun plan', () => {
    expect(routinePlan({ ...r, active: false }, 'Europe/Paris')).toBeNull();
  });
});

describe('medicationOccurrencesOn : heures de prise, jours et mois', () => {
  it('une prise à chacune des heures choisies, triées, sans doublon ni heure invalide', () => {
    const m = med({ times: ['20:30', '07:15', '20:30', '25:00'] });
    expect(iso(medicationOccurrencesOn(m, '2026-10-22', paris))).toEqual([
      '2026-10-22T05:15:00.000Z',
      '2026-10-22T18:30:00.000Z',
    ]);
  });

  it('saisi à 10 h : la prise de 08:00 du jour même n’est pas due, celle de 20:00 l’est', () => {
    const m = med({
      times: ['08:00', '20:00'],
      createdAt: new Date('2026-10-21T08:00:00Z'), // 10:00 à Paris
    });
    expect(iso(takes(m, '2026-10-21', 2))).toEqual([
      '2026-10-21T18:00:00.000Z',
      '2026-10-22T06:00:00.000Z',
      '2026-10-22T18:00:00.000Z',
    ]);
  });

  it('tous les 10 jours, compté depuis le début, à travers le changement d’heure', () => {
    const m = med({ frequency: 'every_x_days', intervalCount: 10 });
    expect(iso(takes(m, '2026-10-15', 40))).toEqual([
      '2026-10-21T06:00:00.000Z',
      '2026-10-31T07:00:00.000Z',
      '2026-11-10T07:00:00.000Z',
      '2026-11-20T07:00:00.000Z',
    ]);
  });

  it('tous les 3 mois un 31 : dernier jour des mois plus courts', () => {
    const m = med({
      frequency: 'every_x_months',
      intervalCount: 3,
      startDate: new Date('2026-08-31T00:00:00Z'),
      times: ['09:00'],
    });
    expect(iso(takes(m, '2026-08-01', 310)).map((d) => d.slice(0, 10))).toEqual(
      ['2026-08-31', '2026-11-30', '2027-02-28', '2027-05-31'],
    );
  });

  it('toutes les 8 h : la grille part de la première heure de prise', () => {
    const m = med({
      frequency: 'every_x_hours',
      intervalHours: 8,
      times: ['06:30'],
    });
    expect(
      medicationOccurrencesOn(m, '2026-10-22', paris).map((d) =>
        parisWall(d).slice(-5),
      ),
    ).toEqual(['06:30', '14:30', '22:30']);
  });
});

/** Repris des tests de l'ancien calcul des rappels personnels : même moteur désormais. */
describe('routineOccurrencesOn : récurrences', () => {
  const on = (
    day: string,
    schedule: Record<string, unknown>,
    createdAt = new Date('2026-01-01T00:00:00Z'),
  ) => {
    const plan = routinePlan(
      { schedule, frequency: 'daily', createdAt },
      'Europe/Paris',
    );
    return plan ? routineOccurrencesOn(plan, day, paris) : [];
  };
  const wall = (dates: Date[]) => dates.map((d) => parisWall(d).slice(-5));

  it('08:30 reste 08:30 en hiver, en été et les jours de 23 ou 25 heures', () => {
    for (const day of [
      '2026-01-20',
      '2026-07-20',
      '2026-03-29',
      '2026-10-25',
    ]) {
      expect(wall(on(day, { time: '08:30' }))).toEqual(['08:30']);
    }
  });

  it('une heure inexistante au passage à l’heure d’été est décalée, pas perdue', () => {
    expect(wall(on('2026-03-29', { time: '02:30' }))).toEqual(['03:30']);
  });

  it('toutes les N heures : minutes conservées, la grille repart chaque jour de l’heure de début', () => {
    const schedule = { time: '07:35', recurrence: 'hourly', intervalHours: 4 };
    const expected = ['07:35', '11:35', '15:35', '19:35', '23:35'];
    expect(wall(on('2026-07-01', schedule))).toEqual(expected);
    // Le lendemain, aucune occurrence en pleine nuit.
    expect(wall(on('2026-07-02', schedule))).toEqual(expected);
  });

  it('chaque heure : 23 instants le jour de 23 heures, 24 heures murales le jour de 25', () => {
    const schedule = { time: '00:00', recurrence: 'hourly', intervalHours: 1 };
    expect(on('2026-03-29', schedule)).toHaveLength(23);
    const autumn = on('2026-10-25', schedule);
    expect(autumn).toHaveLength(24);
    expect(new Set(iso(autumn)).size).toBe(24);
  });

  it('tous les deux jours depuis la date de départ choisie, rien avant', () => {
    const schedule = {
      time: '08:00',
      recurrence: 'every_2_days',
      startDate: '2026-07-02',
    };
    const days = ['2026-06-30', '2026-07-02', '2026-07-03', '2026-07-04'];
    expect(days.filter((d) => on(d, schedule).length > 0)).toEqual([
      '2026-07-02',
      '2026-07-04',
    ]);
  });

  it('plusieurs jours par semaine (modèles d’espèce) ; jour du départ à défaut', () => {
    const twice = {
      time: '19:00',
      recurrence: 'weekly',
      days: ['tuesday', 'friday'],
    };
    const week = Array.from({ length: 7 }, (_, i) => addDays('2026-07-06', i));
    expect(week.filter((d) => on(d, twice).length > 0)).toEqual([
      '2026-07-07',
      '2026-07-10',
    ]);
    const plain = { time: '19:00', recurrence: 'weekly' };
    // Créée le jeudi 1er janvier 2026.
    expect(week.filter((d) => on(d, plain).length > 0)).toEqual(['2026-07-09']);
  });

  it('une seule fois ; le 31 du mois tombe le dernier jour des mois courts', () => {
    const once = { time: '09:00', recurrence: 'once', date: '2026-07-04' };
    expect(on('2026-07-04', once)).toHaveLength(1);
    expect(on('2026-07-05', once)).toHaveLength(0);
    const monthly = { time: '10:00', recurrence: 'monthly', dayOfMonth: 31 };
    expect(on('2026-02-28', monthly)).toHaveLength(1);
    expect(on('2026-02-27', monthly)).toHaveLength(0);
    expect(on('2026-04-30', monthly)).toHaveLength(1);
  });

  it('heure ou date impossible : aucun rappel, jamais une exception', () => {
    expect(on('2026-07-04', { time: '25:00' })).toEqual([]);
    expect(
      on('2026-03-02', {
        time: '09:00',
        recurrence: 'once',
        date: '2026-02-30',
      }),
    ).toEqual([]);
  });
});
