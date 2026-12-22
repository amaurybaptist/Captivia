import { AgendaService, MAX_AGENDA_ITEMS } from './agenda.service';
import type { PrismaService } from '../prisma/prisma.service';

/**
 * Non-régression (revue de sécurité, constats 4 et 5), d'après les tests de démonstration du
 * relecteur (agenda-tz.spec.ts, agenda-buffer.spec.ts) : Prisma simulé, aucune base requise.
 */
const NOW = new Date('2026-10-02T10:00:00Z');
const animal = { id: 'a1', name: 'Rex' };
const createdAt = new Date('2026-01-01T00:00:00Z');

interface Fixtures {
  timezone?: string | null;
  routines?: unknown[];
  medications?: unknown[];
  vaccinations?: unknown[];
  appointments?: unknown[];
  events?: { status: string }[];
  preferences?: { schedule?: unknown } & Record<string, unknown>;
}

function serviceWith(f: Fixtures): AgendaService {
  const user = {
    id: 'u1',
    locale: 'fr',
    timezone: f.timezone === undefined ? 'Europe/Paris' : f.timezone,
    notificationPreferences: f.preferences ? [f.preferences] : [],
  };
  const prisma = {
    user: { findUnique: () => Promise.resolve(user) },
    routine: { findMany: () => Promise.resolve(f.routines ?? []) },
    medication: { findMany: () => Promise.resolve(f.medications ?? []) },
    vaccination: { findMany: () => Promise.resolve(f.vaccinations ?? []) },
    vetAppointment: {
      findMany: () => Promise.resolve(f.appointments ?? []),
    },
    careShareEntry: { findMany: jest.fn().mockResolvedValue([]) },
    notificationEvent: {
      findMany: ({ where }: { where: { status?: { in: string[] } } }) =>
        Promise.resolve(
          (f.events ?? []).filter(
            (e) => where.status?.in.includes(e.status) ?? true,
          ),
        ),
    },
    notificationPreference: {
      findUnique: () => Promise.resolve(f.preferences ?? null),
    },
  } as unknown as PrismaService;
  return new AgendaService(prisma);
}

const routine = (id: string, schedule: Record<string, unknown>, name = id) => ({
  id,
  name,
  type: 'nourrissage',
  frequency: schedule.recurrence ?? 'daily',
  active: true,
  schedule,
  createdAt,
  animal,
});

/** Heure murale à Paris (Intl, indépendant du code testé). */
const parisTime = (iso: string) =>
  new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));

describe('AgendaService — fuseau de l’utilisateur (constat 4)', () => {
  it('routine « 08:00 » et « 23:30 » d’un utilisateur Europe/Paris : heures murales et jour J', async () => {
    const svc = serviceWith({
      routines: [
        routine('r1', { time: '08:00', recurrence: 'daily' }, 'Nourrissage'),
        routine('r2', { time: '23:30', recurrence: 'daily' }, 'Lampe off'),
      ],
    });
    const res = await svc.getAgenda('u1', '2026-10-03', '2026-10-03', NOW);
    expect(res.items.map((i) => [i.title, i.date, i.day])).toEqual([
      ['Nourrissage', '2026-10-03T06:00:00.000Z', '2026-10-03'],
      ['Lampe off', '2026-10-03T21:30:00.000Z', '2026-10-03'],
    ]);
    for (const i of res.items) {
      expect(parisTime(i.date)).toBe(
        i.title === 'Nourrissage' ? '08:00' : '23:30',
      );
    }
  });

  it('« aujourd’hui » par défaut = jour local (23:30Z le 2 oct. = 3 oct. à Paris)', async () => {
    const svc = serviceWith({});
    const late = new Date('2026-10-02T23:30:00Z');
    expect((await svc.getAgenda('u1', undefined, undefined, late)).from).toBe(
      '2026-10-03',
    );
    const utcUser = serviceWith({ timezone: 'UTC' });
    expect(
      (await utcUser.getAgenda('u1', undefined, undefined, late)).from,
    ).toBe('2026-10-02');
  });

  it('fuseau absent : Europe/Paris par défaut', async () => {
    const svc = serviceWith({
      timezone: null,
      routines: [routine('r1', { time: '08:00', recurrence: 'daily' })],
    });
    const res = await svc.getAgenda('u1', '2026-01-15', '2026-01-15', NOW);
    expect(res.items[0].date).toBe('2026-01-15T07:00:00.000Z');
  });

  it('médicament (08:00 locale) et RDV (jour local de l’instant)', async () => {
    const svc = serviceWith({
      medications: [
        {
          id: 'm1',
          name: 'Amox',
          dose: '2',
          unit: 'ml',
          frequency: 'daily',
          intervalHours: null,
          startDate: new Date('2026-10-03T00:00:00Z'),
          endDate: new Date('2026-10-03T00:00:00Z'),
          notes: null,
          animal,
        },
      ],
      appointments: [
        {
          id: 'v1',
          // 22:30Z le 3 = 00:30 le 4 à Paris
          date: new Date('2026-10-03T22:30:00Z'),
          status: 'scheduled',
          vetName: 'Dr Nuit',
          reason: null,
          location: null,
          animal,
        },
      ],
    });
    const res = await svc.getAgenda('u1', '2026-10-03', '2026-10-04', NOW);
    const med = res.items.find((i) => i.type === 'medication');
    expect(med).toMatchObject({
      date: '2026-10-03T06:00:00.000Z',
      day: '2026-10-03',
    });
    const vet = res.items.find((i) => i.type === 'vet_appointment');
    expect(vet).toMatchObject({ day: '2026-10-04' });
  });
});

describe('AgendaService — le tampon n’efface plus les sources (constat 5)', () => {
  const hourly = Array.from({ length: 5 }, (_, i) =>
    routine(
      `r${i}`,
      { time: '00:00', recurrence: 'hourly', intervalHours: 1 },
      `Brumisation ${i}`,
    ),
  );
  const vet = {
    id: 'v1',
    date: new Date('2026-10-03T09:00:00Z'),
    status: 'scheduled',
    vetName: 'Dr Vet',
    reason: 'Contrôle',
    location: null,
    animal,
  };
  const farVet = {
    ...vet,
    id: 'v2',
    vetName: 'Dr Loin',
    date: new Date('2026-12-20T09:00:00Z'),
  };
  const vaccine = {
    id: 'vac1',
    name: 'Rage',
    notes: null,
    nextDueDate: new Date('2026-12-15T00:00:00Z'),
    animal,
  };

  it('5 routines horaires + RDV sur 92 jours : RDV présents dans le JSON et dans l’ICS', async () => {
    const svc = serviceWith({
      routines: hourly,
      appointments: [vet, farVet],
      vaccinations: [vaccine],
    });
    const res = await svc.getAgenda('u1', '2026-10-02', '2027-01-01', NOW);
    expect(res.truncated).toBe(true);
    expect(res.items).toHaveLength(MAX_AGENDA_ITEMS);
    const titles = res.items.map((i) => i.title);
    expect(titles).toContain('Dr Vet');
    expect(titles).toContain('Dr Loin');
    expect(titles).toContain('Rage');
    const dates = res.items.map((i) => i.date);
    expect([...dates].sort()).toEqual(dates);

    const ics = await svc.getFeedByToken('A'.repeat(43), NOW);
    expect(ics).toContain('Dr Vet');
    expect(ics).toContain('Dr Loin');
    expect(ics).toContain('Rage');
  });

  it('sur 30 jours aussi, et sans troncature quand tout tient', async () => {
    const svc = serviceWith({
      routines: hourly.slice(0, 1),
      appointments: [vet],
    });
    const res = await svc.getAgenda('u1', '2026-10-02', undefined, NOW);
    expect(res.truncated).toBe(false);
    expect(res.items.filter((i) => i.type === 'vet_appointment')).toHaveLength(
      1,
    );
    // 1 routine horaire × 24 × 30 jours : la grille suit les heures murales 0–23 h, y compris le
    // 25 octobre (jour de 25 h : l'heure répétée n'est comptée qu'une fois).
    expect(res.items.filter((i) => i.type === 'routine')).toHaveLength(24 * 30);
  });
});

describe('AgendaService — douze mois', () => {
  it.each([
    ['2027-03-01', '2028-02-29', 366],
    ['2026-10-03', '2027-10-02', 365],
  ])(
    'génère chaque routine quotidienne sur %s → %s',
    async (from, to, count) => {
      const svc = serviceWith({
        timezone: 'Europe/Brussels',
        routines: [routine('year', { time: '08:00', recurrence: 'daily' })],
      });
      const res = await svc.getAgenda('u1', from, to, NOW);
      expect(res.items).toHaveLength(count);
      expect(res.items[0].day).toBe(from);
      expect(res.items.at(-1)?.day).toBe(to);
      expect(res.truncated).toBe(false);
      for (const occurrence of res.items)
        expect(parisTime(occurrence.date)).toBe('08:00');
    },
  );
  it('conserve le plafond et signale la troncature sur douze mois', async () => {
    const svc = serviceWith({
      routines: [
        routine('hourly-year', {
          time: '08:00',
          recurrence: 'hourly',
          intervalHours: 1,
        }),
      ],
    });
    const res = await svc.getAgenda('u1', '2028-01-01', '2028-12-31', NOW);
    expect(res.items).toHaveLength(MAX_AGENDA_ITEMS);
    expect(res.truncated).toBe(true);
  });
});

describe('AgendaService : statut, oublis et rappels à programmer', () => {
  const at = (iso: string) => new Date(iso);
  const event = (
    sourceKey: string,
    scheduledAt: string,
    over: Record<string, unknown> = {},
  ) => ({
    id: `ev-${scheduledAt}`,
    sourceKey,
    scheduledAt: at(scheduledAt),
    status: 'pending',
    snoozedUntil: null,
    createdAt,
    ...over,
  });

  it('statut de chaque occurrence ; soins oubliés des 7 derniers jours à part', async () => {
    const svc = serviceWith({
      routines: [routine('r1', { time: '08:00', recurrence: 'daily' })],
      events: [
        event('routine:r1', '2026-10-02T06:00:00.000Z', { status: 'done' }),
        event('routine:r1', '2026-10-01T06:00:00.000Z', { status: 'skipped' }),
        event('routine:r1', '2026-09-30T06:00:00.000Z', {
          status: 'dismissed',
        }),
      ],
    });
    const res = await svc.getAgenda('u1', '2026-10-02', '2026-10-03', NOW, {
      full: true,
    });
    expect(res.items.map((i) => [i.day, i.status, i.eventId])).toEqual([
      ['2026-10-02', 'done', 'ev-2026-10-02T06:00:00.000Z'],
      ['2026-10-03', 'pending', null],
    ]);
    expect(res.missed?.map((i) => i.day)).toEqual([
      '2026-09-29',
      '2026-09-28',
      '2026-09-27',
      '2026-09-26',
      '2026-09-25',
    ]);
    expect(res.missed?.every((i) => i.late)).toBe(true);
    // Période qui ne contient pas aujourd'hui : rien d'oublié à montrer.
    const later = await svc.getAgenda('u1', '2026-11-01', '2026-11-02', NOW, {
      full: true,
    });
    expect(later.missed).toEqual([]);
  });

  it('routine créée ou déplacée après l’heure : jamais « en retard »', async () => {
    const svc = serviceWith({
      routines: [
        {
          ...routine('créée', { time: '08:00', recurrence: 'daily' }),
          createdAt: at('2026-10-02T09:00:00Z'),
        },
        {
          ...routine('déplacée', { time: '08:00', recurrence: 'daily' }),
          updatedAt: at('2026-10-02T09:00:00Z'),
        },
        routine('oubliée', { time: '08:00', recurrence: 'daily' }),
      ],
    });
    const res = await svc.getAgenda('u1', '2026-10-02', '2026-10-02', NOW);
    expect(res.items.map((i) => [i.sourceId, i.late])).toEqual([
      ['déplacée', false],
      ['oubliée', true],
    ]);
  });

  it('« en retard » une heure après l’heure prévue, ou dès le lendemain', async () => {
    const svc = serviceWith({
      routines: [routine('soir', { time: '23:30', recurrence: 'daily' })],
    });
    // 23:30 à Paris = 21:30 UTC.
    const lateAt = async (now: string) =>
      (await svc.getAgenda('u1', '2026-10-02', '2026-10-02', at(now))).items[0]
        .late;
    expect(await lateAt('2026-10-02T21:29:00Z')).toBe(false);
    expect(await lateAt('2026-10-02T21:50:00Z')).toBe(false);
    expect(await lateAt('2026-10-02T22:10:00Z')).toBe(true);
    const morning = serviceWith({
      routines: [routine('matin', { time: '08:00', recurrence: 'daily' })],
    });
    const morningLate = async (now: string) =>
      (await morning.getAgenda('u1', '2026-10-02', '2026-10-02', at(now)))
        .items[0].late;
    expect(await morningLate('2026-10-02T06:59:00Z')).toBe(false);
    expect(await morningLate('2026-10-02T07:01:00Z')).toBe(true);
  });

  it('un client d’une version précédente ne reçoit pas les rappels personnels', async () => {
    const svc = serviceWith({
      preferences: {
        types: { Bain: true },
        typeSchedules: { Bain: { time: '18:00', recurrence: 'daily' } },
        createdAt,
        updatedAt: createdAt,
      },
    });
    const day = '2026-10-03';
    expect((await svc.getAgenda('u1', day, day, NOW)).items).toEqual([]);
    const full = await svc.getAgenda('u1', day, day, NOW, { full: true });
    expect(full.items).toEqual([
      expect.objectContaining({
        type: 'reminder',
        sourceId: 'Bain',
        title: 'Bain',
        animalId: null,
        date: '2026-10-03T16:00:00.000Z',
      }),
    ]);
  });

  it('rappels : reports, heures calmes et soins déjà faits pris en compte, une seule fois par période', async () => {
    const svc = serviceWith({
      timezone: 'UTC',
      routines: [
        routine('soir', { time: '23:00', recurrence: 'daily' }),
        routine('matin', { time: '09:00', recurrence: 'daily' }),
      ],
      preferences: {
        types: {},
        schedule: { start: '08:00', end: '21:59', chosen: true },
        createdAt,
        updatedAt: createdAt,
      },
      events: [
        event('routine:matin', '2026-10-03T09:00:00.000Z', { status: 'done' }),
        event('routine:matin', '2026-10-04T09:00:00.000Z', {
          snoozedUntil: at('2026-10-04T09:30:00Z'),
        }),
      ],
    });
    const list = async (from: string, to: string) =>
      (
        await svc.getAgenda('u1', from, to, at('2026-10-03T00:30:00Z'), {
          reminders: true,
        })
      ).reminders?.map((r) => [r.sourceId, r.at.slice(0, 16)]);
    // Le rappel de 23:00 la veille sonne à la fin des heures calmes, le lendemain à 08:00.
    const first = [
      ['soir', '2026-10-03T08:00'],
      ['soir', '2026-10-04T08:00'],
      ['matin', '2026-10-04T09:30'],
    ];
    const second = [
      ['soir', '2026-10-05T08:00'],
      ['matin', '2026-10-05T09:00'],
    ];
    await expect(list('2026-10-03', '2026-10-04')).resolves.toEqual(first);
    await expect(list('2026-10-05', '2026-10-05')).resolves.toEqual(second);
    await expect(list('2026-10-03', '2026-10-05')).resolves.toEqual([
      ...first,
      ...second,
    ]);
  });
});
