import {
  AppointmentReminderSource,
  CARE_TYPES,
  CareSources,
  appointmentReminderInstants,
  careRemindersOn,
  careSourceKey,
  careTypeOfKey,
  latestVaccinations,
  loadCareSources,
  personalReminders,
  vaccineReminderInstants,
} from './care-engine';
import { makeLocalTimeResolver } from './timezone';

const TZ = 'Europe/Paris';
const paris = makeLocalTimeResolver(TZ);
const iso = (dates: Date[]) => dates.map((d) => d.toISOString());
const day = (d: string) => new Date(`${d}T00:00:00Z`);

describe('clés de source', () => {
  it('chaque type a sa clé, reconnue dans les deux sens', () => {
    for (const type of CARE_TYPES) {
      expect(careTypeOfKey(careSourceKey(type, 'x:y'))).toBe(type);
    }
    expect(careTypeOfKey('autre:1')).toBeNull();
    expect(careTypeOfKey(null)).toBeNull();
  });
});

describe('rappels d’un rendez-vous', () => {
  // Rendez-vous le vendredi 16 octobre 2026 à 14:30 (heure de Paris).
  const rdv = (
    over: Partial<AppointmentReminderSource> = {},
  ): AppointmentReminderSource => ({
    date: new Date('2026-10-16T12:30:00Z'),
    status: 'scheduled',
    reminderDays: [7, 1],
    reminderHours: 2,
    createdAt: new Date('2026-09-01T00:00:00Z'),
    ...over,
  });
  const at = (a: AppointmentReminderSource) =>
    iso(appointmentReminderInstants(a, TZ, paris));

  it('J-7, J-1 et le jour même à 08:00, puis deux heures avant', () => {
    expect(at(rdv())).toEqual([
      '2026-10-09T06:00:00.000Z',
      '2026-10-15T06:00:00.000Z',
      '2026-10-16T06:00:00.000Z',
      '2026-10-16T10:30:00.000Z',
    ]);
  });

  it('tôt le matin : le rappel des heures remplace celui de 08:00, rien après l’heure', () => {
    const early = rdv({
      date: new Date('2026-10-16T07:00:00Z'), // 09:00
      reminderDays: [],
    });
    expect(at(early)).toEqual(['2026-10-16T05:00:00.000Z']);
    expect(at({ ...early, reminderHours: null })).toEqual([
      '2026-10-16T06:00:00.000Z',
    ]);
    const dawn = rdv({
      date: new Date('2026-10-16T05:30:00Z'), // 07:30
      reminderDays: [],
      reminderHours: null,
    });
    expect(at(dawn)).toEqual([]);
  });

  it('pris la veille : aucun rappel antérieur à la saisie', () => {
    expect(at(rdv({ createdAt: new Date('2026-10-15T10:00:00Z') }))).toEqual([
      '2026-10-16T06:00:00.000Z',
      '2026-10-16T10:30:00.000Z',
    ]);
  });

  it.each(['done', 'cancelled'])('%s : aucun rappel', (status) => {
    expect(at(rdv({ status }))).toEqual([]);
  });
});

describe('vaccins', () => {
  it('rappels à J-30, J-7 et le jour même, à 08:00 locale', () => {
    expect(
      iso(vaccineReminderInstants({ nextDueDate: day('2026-11-10') }, paris)),
    ).toEqual([
      '2026-10-11T06:00:00.000Z',
      '2026-11-03T07:00:00.000Z',
      '2026-11-10T07:00:00.000Z',
    ]);
    expect(vaccineReminderInstants({ nextDueDate: null }, paris)).toEqual([]);
  });

  it('dernière injection par animal et par nom, sans tenir compte de la casse ni des accents', () => {
    const row = (id: string, animalId: string, name: string, date: string) => ({
      id,
      animalId,
      name,
      date: day(date),
    });
    const kept = latestVaccinations([
      row('ancien', 'a', 'Leucose féline', '2025-05-01'),
      row('récent', 'a', ' LEUCOSE  FELINE', '2026-05-01'),
      row('autre vaccin', 'a', 'Typhus', '2024-01-01'),
      row('autre animal', 'b', 'Leucose féline', '2023-01-01'),
    ]).map((v) => v.id);
    expect(kept.sort()).toEqual(['autre animal', 'autre vaccin', 'récent']);
  });
});

describe('rappels personnels', () => {
  const prefs = {
    types: { Bain: true, uvb: false, Pesée: true },
    typeSchedules: {
      Bain: {
        time: '18:00',
        recurrence: 'daily',
        since: '2026-10-10T12:00:00.000Z',
        changedAt: '2026-10-11T12:00:00.000Z',
      },
    },
    schedule: {},
    createdAt: day('2026-01-01'),
    updatedAt: day('2026-10-12'),
  };

  it('seulement les sujets activés, datés de leur propre activation', () => {
    expect(personalReminders(prefs)).toEqual([
      expect.objectContaining({
        id: 'Bain',
        createdAt: new Date('2026-10-10T12:00:00Z'),
        updatedAt: new Date('2026-10-11T12:00:00Z'),
      }),
      expect.objectContaining({
        id: 'Pesée',
        schedule: { time: '08:00' },
        createdAt: prefs.createdAt,
      }),
    ]);
  });

  it('préférences absentes ou illisibles : aucun rappel', () => {
    expect(personalReminders(null)).toEqual([]);
    expect(personalReminders({ ...prefs, types: 'x' })).toEqual([]);
  });
});

describe('careRemindersOn', () => {
  it('sert les soins par priorité : une routine fréquente n’évince jamais un rendez-vous', () => {
    const animal = { id: 'a', name: 'Moka' };
    const createdAt = day('2026-01-01');
    const base = { animal, createdAt, updatedAt: createdAt };
    const sources: CareSources = {
      routines: [
        {
          ...base,
          id: 'r',
          name: null,
          type: 'uvb',
          frequency: 'hourly',
          schedule: { time: '00:00', recurrence: 'hourly', intervalHours: 1 },
        },
      ],
      personal: [],
      medications: [
        {
          ...base,
          id: 'm',
          name: 'M',
          dose: '1',
          unit: null,
          notes: null,
          startDate: createdAt,
          endDate: null,
          frequency: 'daily',
          intervalHours: null,
        },
      ],
      vaccinations: [
        {
          ...base,
          id: 'v',
          name: 'Rage',
          notes: null,
          date: createdAt,
          nextDueDate: day('2026-10-16'),
        },
      ],
      appointments: [
        {
          ...base,
          id: 'rdv',
          vetName: 'Dr M',
          reason: null,
          location: null,
          status: 'scheduled',
          date: new Date('2026-10-17T12:00:00Z'),
          reminderDays: [1],
          reminderHours: null,
        },
      ],
      capped: false,
    };
    const reminders = careRemindersOn(sources, '2026-10-16', TZ, paris);
    expect(reminders.slice(0, 4).map((r) => r.type)).toEqual([
      'vet_appointment',
      'vaccination',
      'medication',
      'routine',
    ]);
    expect(reminders).toHaveLength(27);
    // Un rappel donné à l'avance porte l'instant du soin qu'il annonce.
    expect(reminders[0].at.toISOString()).toBe('2026-10-16T06:00:00.000Z');
    expect(reminders[0].occurrenceAt.toISOString()).toBe(
      '2026-10-17T12:00:00.000Z',
    );
  });
});

describe('loadCareSources', () => {
  it('ne lit que les animaux du compte, hors archives', async () => {
    const wheres: { animal?: unknown }[] = [];
    const findMany = (q: { where: { animal?: unknown } }) => {
      wheres.push(q.where);
      return Promise.resolve([]);
    };
    const findUnique = jest.fn().mockResolvedValue(null);
    const prisma = {
      routine: { findMany },
      medication: { findMany },
      vaccination: { findMany },
      vetAppointment: { findMany },
      notificationPreference: { findUnique },
    } as unknown as Parameters<typeof loadCareSources>[0];
    const query = {
      userId: 'u',
      fromDay: '2026-10-01',
      toDay: '2026-10-02',
      timeZone: TZ,
    };
    await loadCareSources(prisma, query);
    expect(wheres).toHaveLength(4);
    for (const where of wheres) {
      expect(where.animal).toEqual({ userId: 'u', archivedAt: null });
    }
    expect(findUnique).toHaveBeenCalledTimes(1);

    // Un seul animal : les rappels personnels, qui n'en concernent aucun, sont exclus.
    wheres.length = 0;
    await loadCareSources(prisma, { ...query, animalId: 'a' });
    expect(wheres[0].animal).toEqual({
      userId: 'u',
      archivedAt: null,
      id: 'a',
    });
    expect(findUnique).toHaveBeenCalledTimes(1);
  });
});
