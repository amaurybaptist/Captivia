import { GradeService } from './grade.service';
import { AgendaService } from '../agenda/agenda.service';
import type { PrismaService } from '../prisma/prisma.service';
import { addDays, localDayBounds } from '../common/timezone';

/**
 * Rappels serveur des médicaments et routines (`NotificationEvent`) : mêmes instants que
 * l'Agenda (et donc que les rappels locaux de l'app). Prisma simulé, aucune base requise.
 * Fuseau Europe/Paris ; passage à l'heure d'hiver le dimanche 25/10/2026.
 */
const animal = { id: 'a1', name: 'Rex' };

interface Fixtures {
  medications?: Record<string, unknown>[];
  routines?: Record<string, unknown>[];
  vaccinations?: Record<string, unknown>[];
  appointments?: Record<string, unknown>[];
  preferences?: Record<string, unknown>;
}

/** Sources de soins simulées, communes au générateur de rappels et à l'agenda. */
const sources = (f: Fixtures) => ({
  routine: { findMany: () => Promise.resolve(f.routines ?? []) },
  medication: { findMany: () => Promise.resolve(f.medications ?? []) },
  vaccination: { findMany: () => Promise.resolve(f.vaccinations ?? []) },
  vetAppointment: { findMany: () => Promise.resolve(f.appointments ?? []) },
  notificationPreference: {
    findUnique: () => Promise.resolve(f.preferences ?? null),
  },
});

const medication = (id: string, over: Record<string, unknown>) => ({
  id,
  animalId: animal.id,
  animal,
  name: id,
  dose: '1 ml',
  unit: null,
  notes: null,
  frequency: 'daily',
  intervalHours: null,
  startDate: new Date('2026-10-21T00:00:00Z'), // mercredi
  endDate: null,
  active: true,
  createdAt: new Date('2026-10-01T10:00:00Z'),
  updatedAt: new Date('2026-10-01T10:00:00Z'),
  ...over,
});

const routine = (id: string, over: Record<string, unknown>) => ({
  id,
  animalId: animal.id,
  animal,
  name: id,
  type: 'nourrissage',
  frequency: 'daily',
  active: true,
  schedule: { time: '08:00', recurrence: 'daily' },
  createdAt: new Date('2026-10-01T10:00:00Z'),
  updatedAt: new Date('2026-10-01T10:00:00Z'),
  ...over,
});

/** Événements générés par `GradeService` pour le jour local `day` (rien de préexistant). */
async function eventsOn(
  f: Fixtures,
  day: string,
): Promise<{ sourceKey: string; scheduledAt: Date }[]> {
  let created: { sourceKey: string; scheduledAt: Date }[] = [];
  const prisma = {
    user: {
      findUnique: () => Promise.resolve({ timezone: 'Europe/Paris' }),
    },
    notificationEvent: {
      findMany: () =>
        Promise.resolve(
          created
            .map((e, i) => ({ id: `e${i}`, status: 'pending', ...e }))
            .sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime()),
        ),
      createMany: ({
        data,
      }: {
        data: { sourceKey: string; scheduledAt: Date }[];
      }) => {
        created = data;
        return Promise.resolve({ count: data.length });
      },
      count: () => Promise.resolve(0),
      deleteMany: () => Promise.resolve({ count: 0 }),
    },
    ...sources(f),
  } as unknown as PrismaService;
  await new GradeService(prisma).getOrCreateTodayEvents('u1', day);
  return created;
}

const keys = (evs: { sourceKey: string; scheduledAt: Date }[]) =>
  evs.map((e) => `${e.sourceKey}@${e.scheduledAt.toISOString()}`).sort();

describe('GradeService — rappels de médicaments', () => {
  it('hebdomadaire : rappel UNIQUEMENT le jour de la semaine du début, à 08:00 locale', async () => {
    const f = { medications: [medication('m1', { frequency: 'weekly' })] };
    const byDay: Record<string, string[]> = {};
    for (let i = 0; i < 15; i++) {
      const day = addDays('2026-10-21', i);
      byDay[day] = keys(await eventsOn(f, day));
    }
    expect(Object.entries(byDay).filter(([, k]) => k.length > 0)).toEqual([
      ['2026-10-21', ['medication:m1@2026-10-21T06:00:00.000Z']], // 08:00 CEST
      ['2026-10-28', ['medication:m1@2026-10-28T07:00:00.000Z']], // 08:00 CET
      ['2026-11-04', ['medication:m1@2026-11-04T07:00:00.000Z']],
    ]);
  });

  it('quotidien : un rappel à 08:00 locale, bornes [début ; fin] incluses', async () => {
    const f = {
      medications: [
        medication('m1', { endDate: new Date('2026-10-25T00:00:00Z') }),
      ],
    };
    expect(keys(await eventsOn(f, '2026-10-20'))).toEqual([]);
    expect(keys(await eventsOn(f, '2026-10-25'))).toEqual([
      'medication:m1@2026-10-25T07:00:00.000Z',
    ]);
    expect(keys(await eventsOn(f, '2026-10-26'))).toEqual([]);
  });

  it('toutes les N heures : un rappel par prise (et non plus un seul à 08:00)', async () => {
    const f = {
      medications: [
        medication('m1', { frequency: 'every_x_hours', intervalHours: 8 }),
      ],
    };
    expect(keys(await eventsOn(f, '2026-10-22'))).toEqual([
      'medication:m1@2026-10-21T22:00:00.000Z', // 00:00 locale
      'medication:m1@2026-10-22T06:00:00.000Z', // 08:00
      'medication:m1@2026-10-22T14:00:00.000Z', // 16:00
    ]);
  });

  it('médicament inactif : aucun rappel', async () => {
    const f = { medications: [medication('m1', { active: false })] };
    expect(await eventsOn(f, '2026-10-22')).toEqual([]);
  });
});

describe('GradeService — même source de vérité que l’Agenda', () => {
  const fixtures: Fixtures = {
    medications: [
      medication('daily', {}),
      medication('weekly', { frequency: 'weekly' }),
      medication('weekly-sun', {
        frequency: 'weekly',
        startDate: new Date('2026-10-25T00:00:00Z'),
        endDate: new Date('2026-11-08T00:00:00Z'),
      }),
      medication('every-5h', { frequency: 'every_x_hours', intervalHours: 5 }),
      medication('every-24h', {
        frequency: 'every_x_hours',
        intervalHours: 24,
      }),
    ],
    routines: [
      routine('r-daily', {}),
      routine('r-new', {
        schedule: { time: '02:30', recurrence: 'daily' },
        createdAt: new Date('2026-10-24T09:00:00Z'),
      }),
      routine('r-weekly', {
        schedule: { time: '19:00', recurrence: 'weekly', weekDay: 0 },
      }),
      routine('r-2d', {
        schedule: { time: '07:15', recurrence: 'every_2_days' },
      }),
      routine('r-3d', {
        frequency: 'every_3_days',
        schedule: { time: '21:00' },
      }),
      routine('r-month', {
        schedule: { time: '10:00', recurrence: 'monthly', dayOfMonth: 1 },
      }),
      routine('r-hourly', {
        schedule: { time: '00:00', recurrence: 'hourly', intervalHours: 5 },
      }),
    ],
  };

  const AGENDA_USER = {
    id: 'u1',
    locale: 'fr',
    timezone: 'Europe/Paris',
    notificationPreferences: [],
  };
  const agendaOf = (f: Fixtures) =>
    new AgendaService({
      user: { findUnique: () => Promise.resolve(AGENDA_USER) },
      careShareEntry: { findMany: () => Promise.resolve([]) },
      notificationEvent: { findMany: () => Promise.resolve([]) },
      ...sources(f),
    } as unknown as PrismaService);

  it.each([
    ['passage à l’heure d’hiver', '2026-10-15', '2026-11-08'],
    ['passage à l’heure d’été', '2027-03-20', '2027-04-05'],
  ])(
    '%s : instants des rappels serveur = instants de l’Agenda',
    async (_label, from, to) => {
      const agenda = await agendaOf(fixtures).getAgenda(
        'u1',
        from,
        to,
        new Date(`${from}T12:00:00Z`),
      );
      expect(agenda.truncated).toBe(false);
      const fromAgenda = agenda.items
        .map((i) => `${i.type}:${i.sourceId}@${i.date}`)
        .sort();

      const fromReminders: string[] = [];
      for (let d = from; d <= to; d = addDays(d, 1)) {
        fromReminders.push(...keys(await eventsOn(fixtures, d)));
      }
      expect(fromReminders.sort()).toEqual(fromAgenda);
      // Garde-fous : la fenêtre contient bien chaque source.
      for (const id of ['weekly', 'every-5h', 'r-new', 'r-3d', 'r-month']) {
        expect(fromAgenda.some((k) => k.includes(`:${id}@`))).toBe(true);
      }
    },
  );

  /**
   * Une année entière et ses deux changements d'heure : l'agenda, la liste programmée par l'app,
   * les événements du serveur et le flux iCalendar décrivent les mêmes soins, au même instant.
   */
  it('400 jours, toutes les sources : agenda, rappels de l’app, événements et iCalendar concordent', async () => {
    const createdAt = new Date('2026-10-01T10:00:00Z');
    const dated = { animalId: animal.id, animal, createdAt, notes: null };
    const f: Fixtures = {
      medications: [
        medication('jours', {
          frequency: 'every_x_days',
          intervalCount: 9,
          times: ['07:45', '21:15'],
        }),
        medication('mois', {
          frequency: 'every_x_months',
          intervalCount: 1,
          startDate: new Date('2026-10-31T00:00:00Z'),
          kind: 'antiparasitic',
        }),
        medication('heures', {
          frequency: 'every_x_hours',
          intervalHours: 36,
          times: ['06:20'],
        }),
      ],
      routines: [
        routine('nuit', { schedule: { time: '02:30', recurrence: 'daily' } }),
        routine('grille', {
          schedule: {
            time: '07:35',
            recurrence: 'every_3_days',
          },
        }),
      ],
      vaccinations: [
        {
          ...dated,
          id: 'v',
          name: 'Rage',
          updatedAt: createdAt,
          date: createdAt,
          nextDueDate: new Date('2027-09-20T00:00:00Z'),
        },
      ],
      appointments: [
        {
          ...dated,
          id: 'rdv',
          vetName: 'Dr M',
          reason: null,
          location: null,
          status: 'scheduled',
          updatedAt: createdAt,
          date: new Date('2027-03-28T12:00:00Z'),
          reminderDays: [7, 1],
          reminderHours: 2,
        },
      ],
      preferences: {
        types: { Bain: true },
        typeSchedules: {
          Bain: { time: '18:10', recurrence: 'monthly', dayOfMonth: 31 },
        },
        schedule: {},
        createdAt,
        updatedAt: createdAt,
      },
    };
    const from = '2026-10-02';
    const to = addDays(from, 399);
    const now = new Date('2026-10-01T22:00:00Z'); // minuit à Paris
    const service = agendaOf(f);
    const half = addDays(from, 199);
    const pages = [
      await service.getAgenda('u1', from, half, now, {
        full: true,
        reminders: true,
      }),
      await service.getAgenda('u1', addDays(half, 1), to, now, {
        full: true,
        reminders: true,
      }),
    ];
    const reminders = pages.flatMap((p) => p.reminders ?? []);
    const items = pages.flatMap((p) => p.items);

    const events: string[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) {
      events.push(...keys(await eventsOn(f, d)));
    }
    const prefix: Record<string, string> = {
      vet_appointment: 'appointment',
      reminder: 'pref',
    };
    const appKeys = reminders
      .map((r) => `${prefix[r.type] ?? r.type}:${r.sourceId}@${r.at}`)
      // Le premier instant (00:00) est déjà passé quand l'app se synchronise.
      .sort();
    expect(events.sort()).toEqual(appKeys);
    expect(reminders.filter((r) => r.type === 'vet_appointment')).toHaveLength(
      4,
    );
    expect(reminders.filter((r) => r.type === 'vaccination')).toHaveLength(3);

    // Soins ponctuels : un rappel à l'heure même de chaque élément d'agenda.
    const timed = (type: string) =>
      !['vet_appointment', 'vaccination'].includes(type);
    expect(
      items
        .filter((i) => timed(i.type))
        .map((i) => `${i.sourceId}@${i.date}`)
        .sort(),
    ).toEqual(
      reminders
        .filter((r) => timed(r.type))
        .map((r) => `${r.sourceId}@${r.at}`)
        .sort(),
    );

    // Flux : rendez-vous et vaccins sur 400 jours, le reste sur 84.
    const ics = buildIcsStarts(await feedOf(f, now));
    const feedEnd = localDayBounds(addDays(from, 84), 'Europe/Paris').end;
    const expected = items
      .filter((i) => !timed(i.type) || new Date(i.date) <= feedEnd)
      .map((i) =>
        i.allDay
          ? i.day.replace(/-/g, '')
          : i.date.replace(/[-:]|\.\d{3}/g, ''),
      )
      .sort();
    expect(ics).toEqual(expected);
  }, 60_000);

  const feedOf = (f: Fixtures, now: Date) => {
    const service = agendaOf(f);
    return service.getFeedByToken('a'.repeat(43), now);
  };
  const buildIcsStarts = (ics: string): string[] =>
    [...ics.matchAll(/^DTSTART[^:]*:(\S+)$/gm)].map((m) => m[1]).sort();
});
