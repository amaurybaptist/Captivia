import { randomUUID } from 'crypto';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { addDays } from '../src/common/timezone';
import { createTestApp } from './utils/create-app';
import { bodyOf } from './utils/http';

jest.setTimeout(60000);

const SPECIES_ID = 5221172;
const LONG_AGO = new Date('2026-01-01T00:00:00Z');
const today = new Date().toISOString().slice(0, 10);
const instant = (day: string, hhmm: string) => `${day}T${hhmm}:00.000Z`;

interface Item {
  type: string;
  sourceId: string;
  date: string;
  day: string;
  status: string;
  late: boolean;
  title: string;
  animalName: string | null;
  eventId: string | null;
  snoozedUntil: string | null;
}
interface Agenda {
  items: Item[];
  missed?: Item[];
  reminders?: { type: string; sourceId: string; at: string; title: string }[];
  timeZone: string;
}
interface Occurrence {
  status: string;
  eventId: string | null;
  snoozedUntil: string | null;
  pointsAwarded: number;
}
interface Changed {
  occurrence: Occurrence;
  occurrences: Occurrence[];
  grade: { points: number };
}

/** Un soin se coche, se passe et se décoche depuis l'agenda ; points et historique suivent. */
describe('Statut des soins E2E', () => {
  let app: INestApplication;
  let url: string;
  let prisma: PrismaService;
  const accounts: string[] = [];

  let token: string;
  let userId: string;
  let animalId: string;
  let routineId: string;
  let foreignRoutineId: string;

  /** Comptes créés en base : l'inscription est limitée par adresse, et testée ailleurs. */
  const register = async () => {
    const user = await prisma.user.create({
      data: {
        email: `care-${randomUUID()}@captivia.local`,
        passwordHash: 'local-test-only',
        timezone: 'UTC',
      },
    });
    accounts.push(user.id);
    return { token: app.get(JwtService).sign({ sub: user.id }), id: user.id };
  };
  const auth = (t = token) => ({ Authorization: `Bearer ${t}` });
  const put = (body: object, t = token) =>
    request(url).put('/users/me/agenda/occurrences').set(auth(t)).send(body);
  const agenda = async (qs: string, t = token) =>
    bodyOf<Agenda>(
      await request(url).get(`/users/me/agenda?${qs}`).set(auth(t)).expect(200),
    );
  const createRoutine = (id: string, name: string, over: object = {}) =>
    prisma.routine.create({
      data: {
        animalId: id,
        name,
        type: 'nourrissage',
        frequency: 'daily',
        schedule: { time: '08:00', recurrence: 'daily' },
        createdAt: LONG_AGO,
        updatedAt: LONG_AGO,
        ...over,
      },
    });

  beforeAll(async () => {
    ({ app, url } = await createTestApp());
    prisma = app.get(PrismaService);
    const other = await register();
    const theirs = await prisma.animal.create({
      data: { userId: other.id, speciesId: SPECIES_ID, name: 'Secret' },
    });
    foreignRoutineId = (await createRoutine(theirs.id, 'Soin secret')).id;
  });

  beforeEach(async () => {
    ({ token, id: userId } = await register());
    animalId = (
      await prisma.animal.create({
        data: { userId, speciesId: SPECIES_ID, name: 'Kiwi' },
      })
    ).id;
    routineId = (await createRoutine(animalId, 'Repas')).id;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: accounts } } });
    if (app) await app.close();
  });

  const points = async () =>
    (await prisma.user.findUniqueOrThrow({ where: { id: userId } })).points;
  const history = () => prisma.actionLog.findMany({ where: { animalId } });
  const occurrence = (over: object = {}) => ({
    type: 'routine',
    sourceId: routineId,
    scheduledAt: instant(today, '08:00'),
    status: 'done',
    ...over,
  });

  it('exige une authentification', async () => {
    await request(url)
      .put('/users/me/agenda/occurrences')
      .send(occurrence())
      .expect(401);
  });

  it('fait, répété, annulé : statut, points et historique toujours d’accord', async () => {
    const done = bodyOf<Changed>(await put(occurrence()).expect(200));
    expect(done.occurrence).toMatchObject({ status: 'done', pointsAwarded: 2 });
    expect(done.grade.points).toBe(2);
    // Répétition (double toucher, reprise hors ligne) : même réponse, rien de plus.
    const again = bodyOf<Changed>(await put(occurrence()).expect(200));
    expect(again).toEqual(done);
    expect(await history()).toHaveLength(1);
    expect((await history())[0]).toMatchObject({
      type: 'nourrissage',
      note: 'Repas',
    });
    const [item] = (await agenda(`from=${today}&to=${today}`)).items;
    expect(item).toMatchObject({
      status: 'done',
      late: false,
      eventId: done.occurrence.eventId,
    });

    // Même soin vu par la cloche : le rappel est traité.
    const events = await request(url)
      .get(`/users/me/notification-events?date=${today}`)
      .set(auth())
      .expect(200);
    expect(bodyOf<{ id: string; status: string }[]>(events)).toEqual([
      expect.objectContaining({
        id: done.occurrence.eventId,
        status: 'done',
      }),
    ]);

    const undone = bodyOf<Changed>(
      await put(occurrence({ status: 'pending' })).expect(200),
    );
    expect(undone.occurrence).toMatchObject({
      status: 'pending',
      pointsAwarded: 0,
    });
    expect(await points()).toBe(0);
    expect(await history()).toHaveLength(0);
  });

  it('gestes simultanés : un seul crédit, une seule ligne', async () => {
    const results = await Promise.all(
      Array.from({ length: 6 }, () => put(occurrence())),
    );
    expect(results.map((r) => r.status)).toEqual([
      200, 200, 200, 200, 200, 200,
    ]);
    expect(await points()).toBe(2);
    expect(await history()).toHaveLength(1);
    expect(await prisma.notificationEvent.count({ where: { userId } })).toBe(1);
  });

  it('déplacer l’heure d’une routine entre deux gestes ne crée pas de points', async () => {
    await put(occurrence()).expect(200);
    await prisma.routine.update({
      where: { id: routineId },
      data: { schedule: { time: '09:00', recurrence: 'daily' } },
    });
    const moved = bodyOf<Changed>(
      await put(occurrence({ scheduledAt: instant(today, '09:00') })).expect(
        200,
      ),
    );
    expect(moved.occurrence).toMatchObject({
      status: 'done',
      pointsAwarded: 0,
    });
    expect(await points()).toBe(2);
  });

  it('soin d’un autre compte, instant sans soin, source inconnue : 404, rien n’est créé', async () => {
    const tenDays = addDays(today, 10);
    for (const change of [
      { sourceId: foreignRoutineId },
      { scheduledAt: instant(today, '08:01') },
      { sourceId: 'inconnue' },
      { type: 'medication' },
      { type: 'reminder', sourceId: 'Bain' },
      { type: 'vet_appointment', scheduledAt: instant(tenDays, '08:00') },
    ]) {
      await put(occurrence(change)).expect(404);
    }
    expect(await prisma.notificationEvent.count()).toBe(
      await prisma.notificationEvent.count({
        where: { sourceKey: { not: `routine:${foreignRoutineId}` } },
      }),
    );
    expect(await prisma.notificationEvent.count({ where: { userId } })).toBe(0);
  });

  it.each([
    [{ status: 'hacked' }],
    [{ type: 'autre' }],
    [{ scheduledAt: today }],
    [{ scheduledAt: `${today}T08:00:00` }], // sans fuseau
    [{ scheduledAt: '2020-01-01T08:00:00Z' }],
    [{ snoozeMinutes: 15 }], // réservé à « pending »
    [{ status: 'pending', snoozeMinutes: 1440 }],
    [{ sourceId: 'a\u0000b' }], // refusé par PostgreSQL : 400, pas 500
    [{ inconnu: 1 }],
  ])('refuse %j (400)', async (over) => {
    await put(occurrence(over)).expect(400);
  });

  it('animal archivé : hors agenda, hors rappels, plus rien à cocher', async () => {
    await prisma.animal.update({
      where: { id: animalId },
      data: { archivedAt: new Date() },
    });
    const body = await agenda(`from=${today}&view=full&reminders=1`);
    expect(body.items).toEqual([]);
    expect(body.missed).toEqual([]);
    expect(body.reminders).toEqual([]);
    await put(occurrence()).expect(404);
  });

  it('« plus tard » : reporté, et l’app reçoit la nouvelle heure', async () => {
    const tomorrow = addDays(today, 1);
    const scheduledAt = instant(tomorrow, '08:00');
    const res = bodyOf<Changed>(
      await put(
        occurrence({ scheduledAt, status: 'pending', snoozeMinutes: 30 }),
      ).expect(200),
    );
    const snoozedUntil = instant(tomorrow, '08:30');
    expect(res.occurrence).toMatchObject({ status: 'pending', snoozedUntil });
    const body = await agenda(`from=${tomorrow}&to=${tomorrow}&reminders=1`);
    expect(body.items[0].snoozedUntil).toBe(snoozedUntil);
    expect(body.reminders?.map((r) => r.at)).toEqual([snoozedUntil]);
  });

  it('soins oubliés : à part, puis traités en une fois', async () => {
    const body = await agenda(`from=${today}&to=${today}&view=full`);
    const missed = body.missed ?? [];
    expect(missed).toHaveLength(7);
    expect(missed[0].day).toBe(addDays(today, -1));
    const res = bodyOf<Changed>(
      await request(url)
        .put('/users/me/agenda/occurrences/batch')
        .set(auth())
        .send({
          occurrences: missed.map((i) => ({
            type: i.type,
            sourceId: i.sourceId,
            scheduledAt: i.date,
            status: 'skipped',
          })),
        })
        .expect(200),
    );
    expect(res.occurrences.every((o) => o.status === 'skipped')).toBe(true);
    expect(res.grade.points).toBe(0);
    expect(
      (await agenda(`from=${today}&to=${today}&view=full`)).missed,
    ).toEqual([]);
  });

  it('« plus tard » annulé : le rappel revient à son heure, sans défaire le reste', async () => {
    const tomorrow = addDays(today, 1);
    const later = occurrence({
      scheduledAt: instant(tomorrow, '08:00'),
      status: 'pending',
      snoozeMinutes: 30,
    });
    await put(later).expect(200);
    const back = bodyOf<Changed>(
      await put({ ...later, snoozeMinutes: null }).expect(200),
    );
    expect(back.occurrence).toMatchObject({
      status: 'pending',
      snoozedUntil: null,
    });
    const body = await agenda(`from=${tomorrow}&to=${tomorrow}&reminders=1`);
    expect(body.reminders?.map((r) => r.at)).toEqual([
      instant(tomorrow, '08:00'),
    ]);

    // Heure déjà passée : le rappel annulé ne sonne pas une seconde fois.
    const past = occurrence({
      scheduledAt: instant(addDays(today, -1), '08:00'),
      status: 'pending',
      snoozeMinutes: 30,
    });
    await put(past).expect(200);
    await put({ ...past, snoozeMinutes: null }).expect(200);
    expect(
      await prisma.notificationEvent.findFirstOrThrow({
        where: { userId, scheduledAt: new Date(past.scheduledAt) },
      }),
    ).toMatchObject({ snoozedUntil: null, notifiedAt: expect.any(Date) });

    // Un soin reporté, coché puis décoché garde son report : seul `null` l'annule.
    await put(later).expect(200);
    await put({ ...later, status: 'done', snoozeMinutes: undefined }).expect(
      200,
    );
    const undone = bodyOf<Changed>(
      await put({ ...later, snoozeMinutes: undefined }).expect(200),
    );
    expect(undone.occurrence.snoozedUntil).toBe(instant(tomorrow, '08:30'));
  });

  it('plusieurs soins d’un coup : tout ou rien', async () => {
    await request(url)
      .put('/users/me/agenda/occurrences/batch')
      .set(auth())
      .send({
        occurrences: [occurrence(), occurrence({ sourceId: 'inconnue' })],
      })
      .expect(404);
    expect(await prisma.notificationEvent.count({ where: { userId } })).toBe(0);
    expect(await points()).toBe(0);
    expect(await history()).toHaveLength(0);
  });

  it('rendez-vous et vaccin : cochés à leur source, un rappel de moins', async () => {
    const day = addDays(today, 3);
    const rdv = await prisma.vetAppointment.create({
      data: {
        animalId,
        vetName: 'Dr Test',
        date: new Date(instant(day, '14:00')),
        reminderDays: [1],
      },
    });
    const vaccine = await prisma.vaccination.create({
      data: {
        animalId,
        name: 'Rage',
        date: LONG_AGO,
        nextDueDate: new Date(`${addDays(today, 8)}T00:00:00Z`),
        createdAt: LONG_AGO,
      },
    });
    const range = `from=${today}&to=${addDays(today, 10)}&view=full&reminders=1`;
    const of = (body: Agenda, type: string) =>
      body.reminders?.filter((r) => r.type === type).length;
    const before = await agenda(range);
    // Veille, jour même et deux heures avant ; J-7 et jour J.
    expect(of(before, 'vet_appointment')).toBe(3);
    expect(of(before, 'vaccination')).toBe(2);

    for (const item of before.items.filter((i) => i.type !== 'routine')) {
      await put({
        type: item.type,
        sourceId: item.sourceId,
        scheduledAt: item.date,
        status: 'done',
      }).expect(200);
    }
    const after = await agenda(range);
    expect(of(after, 'vet_appointment')).toBe(0);
    expect(of(after, 'vaccination')).toBe(0);
    expect(
      after.items.filter((i) => i.type !== 'routine').map((i) => i.status),
    ).toEqual(['done', 'done']);
    await expect(
      prisma.vetAppointment.findUniqueOrThrow({ where: { id: rdv.id } }),
    ).resolves.toMatchObject({ status: 'done' });
    expect(await points()).toBe(0);

    // Nouvelle injection : l'ancienne échéance disparaît de l'agenda.
    await prisma.vaccination.create({
      data: { animalId, name: 'RAGE ', date: new Date() },
    });
    expect(
      (await agenda(range)).items.some((i) => i.sourceId === vaccine.id),
    ).toBe(false);
  });

  it('un seul animal : filtré ; animal d’un autre compte : 404', async () => {
    const second = await prisma.animal.create({
      data: { userId, speciesId: SPECIES_ID, name: 'Moka' },
    });
    await createRoutine(second.id, 'Balade');
    const body = await agenda(
      `from=${today}&to=${today}&animalId=${second.id}`,
    );
    expect(body.items.map((i) => i.animalName)).toEqual(['Moka']);
    const { animalId: foreign } = await prisma.routine.findUniqueOrThrow({
      where: { id: foreignRoutineId },
    });
    await request(url)
      .get(`/users/me/agenda?animalId=${foreign}`)
      .set(auth())
      .expect(404);
  });

  it('une routine modifiée par sa route se lit dans l’agenda, dans la langue demandée', async () => {
    await request(url)
      .patch(`/users/me/animals/${animalId}/routines/${routineId}?locale=de`)
      .set(auth())
      .send({
        name: 'Nourrissage quotidien',
        schedule: { time: '23:45', recurrence: 'daily' },
      })
      .expect(200)
      .expect((res) =>
        expect(bodyOf<{ name: string }>(res).name).toBe('Tägliche Fütterung'),
      );
    const [item] = (await agenda(`from=${today}&to=${today}`)).items;
    expect(item).toMatchObject({
      date: instant(today, '23:45'),
      title: 'Nourrissage quotidien',
    });
    // L'écran est dans une autre langue que le compte : les noms recommandés suivent l'écran.
    const german = await agenda(`from=${today}&to=${today}&locale=de`);
    expect(german.items[0].title).toBe('Tägliche Fütterung');
    await request(url)
      .get('/users/me/agenda?locale=xx')
      .set(auth())
      .expect(400);
  });

  it('lire l’agenda n’écrit rien', async () => {
    await agenda(
      `from=${today}&to=${addDays(today, 60)}&view=full&reminders=1`,
    );
    expect(await prisma.notificationEvent.count({ where: { userId } })).toBe(0);
  });

  it('vue d’ensemble : tous les animaux suivis, sans fuite', async () => {
    await prisma.animalMeasurement.createMany({
      data: [30, 20, 10].map((ago, i) => ({
        animalId,
        weightKg: 4 + i / 10,
        measuredAt: new Date(Date.now() - ago * 86_400_000),
      })),
    });
    await prisma.vetAppointment.createMany({
      data: [200, 5].map((n) => ({
        animalId,
        vetName: `Dr ${n}`,
        date: new Date(instant(addDays(today, n), '10:00')),
      })),
    });
    await prisma.animal.create({
      data: {
        userId,
        speciesId: SPECIES_ID,
        name: 'Archivé',
        archivedAt: new Date(),
      },
    });
    const res = await request(url)
      .get('/users/me/agenda/overview')
      .set(auth())
      .expect(200);
    const { animals } = bodyOf<{
      animals: {
        name: string;
        measurements: { weightKg: number }[];
        nextAppointment: { vetName: string } | null;
      }[];
    }>(res);
    expect(animals).toHaveLength(1);
    expect(animals[0]).toMatchObject({
      name: 'Kiwi',
      nextAppointment: { vetName: 'Dr 5' },
    });
    expect(animals[0].measurements.map((m) => m.weightKg)).toEqual([4.2, 4.1]);
  });

  it('vue d’ensemble : un rappel de vaccin éteint n’est plus signalé comme à faire', async () => {
    const due = addDays(today, -2);
    const { id } = await prisma.vaccination.create({
      data: {
        animalId,
        name: 'Typhus',
        date: new Date(`${addDays(today, -367)}T00:00:00.000Z`),
        nextDueDate: new Date(`${due}T00:00:00.000Z`),
      },
    });
    const read = async () => {
      const res = await request(url)
        .get('/users/me/agenda/overview')
        .set(auth())
        .expect(200);
      return bodyOf<{
        animals: { vaccinations: { id: string; reminderSettled: boolean }[] }[];
      }>(res).animals[0].vaccinations.find((v) => v.id === id);
    };
    expect((await read())?.reminderSettled).toBe(false);
    const { items } = await agenda(`from=${due}&to=${due}`);
    await request(url)
      .put('/users/me/agenda/occurrences')
      .set(auth())
      .send({
        type: 'vaccination',
        sourceId: id,
        scheduledAt: items.find((i) => i.sourceId === id)?.date,
        status: 'done',
      })
      .expect(200);
    expect((await read())?.reminderSettled).toBe(true);
  });

  it('changement de fuseau dans les réglages : agenda et rappels suivent aussitôt', async () => {
    await request(url)
      .patch('/users/me/notification-preferences')
      .set(auth())
      .send({ timeZone: 'America/New_York' })
      .expect(200);
    const day = '2026-07-01';
    const body = await agenda(`from=${day}&to=${day}`);
    expect(body.timeZone).toBe('America/New_York');
    expect(body.items[0].date).toBe('2026-07-01T12:00:00.000Z');
  });

  const changeZone = (timeZone: string) =>
    request(url)
      .patch('/users/me/notification-preferences')
      .set(auth())
      .send({ timeZone })
      .expect(200);

  it('changement de fuseau : ce qui est fait le reste, sans points en double', async () => {
    // Quatre repas par jour : une heure libérée par l'un est reprise par un autre.
    await prisma.routine.update({
      where: { id: routineId },
      data: {
        schedule: { time: '00:30', recurrence: 'hourly', intervalHours: 6 },
      },
    });
    const days = [1, 2, 3, 4, 5, 6, 7].map((n) => addDays(today, -n));
    const hours = ['00:30', '06:30', '12:30', '18:30'];
    const done = days.flatMap((day) =>
      hours.map((hour) => occurrence({ scheduledAt: instant(day, hour) })),
    );
    await request(url)
      .put('/users/me/agenda/occurrences/batch')
      .set(auth())
      .send({ occurrences: done })
      .expect(200);
    const credited = await points();
    const statuses = async () => {
      const { items } = await agenda(`from=${days[6]}&to=${days[0]}`);
      return items.map((i) => `${i.day} ${i.status}`);
    };
    const before = await statuses();
    expect(before).toHaveLength(28);
    expect(new Set(before.map((s) => s.split(' ')[1]))).toEqual(
      new Set(['done']),
    );

    for (const zone of ['America/New_York', 'Asia/Kolkata', 'UTC']) {
      await changeZone(zone);
      expect(await statuses()).toEqual(before);
    }
    expect(await points()).toBe(credited);
    expect(
      await prisma.notificationEvent.findMany({
        where: { userId },
        select: { scheduledAt: true, sourceKey: true },
        orderBy: { scheduledAt: 'asc' },
      }),
    ).toEqual(
      done
        .map(({ scheduledAt }) => ({
          scheduledAt: new Date(scheduledAt),
          sourceKey: `routine:${routineId}`,
        }))
        .sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime()),
    );
  });

  it('changement de fuseau : deux heures confondues par l’heure d’été n’en font qu’une, la faite', async () => {
    await prisma.notificationEvent.createMany({
      // 02:30 n'existe pas ce jour-là à New York : même instant que 03:30.
      data: [
        { at: '2026-03-08T02:30:00Z', status: 'pending' },
        { at: '2026-03-08T03:30:00Z', status: 'done' },
      ].map(({ at, status }) => ({
        userId,
        type: 'nourrissage',
        scheduledAt: new Date(at),
        status,
        sourceKey: `routine:${routineId}`,
        routineId,
        animalId,
      })),
    });
    await changeZone('America/New_York');
    const events = await prisma.notificationEvent.findMany({
      where: { userId },
      select: { scheduledAt: true, status: true },
    });
    expect(events).toEqual([
      { scheduledAt: new Date('2026-03-08T07:30:00Z'), status: 'done' },
    ]);
  });

  it('changement de fuseau : un traitement « toutes les 8 heures » garde son rythme', async () => {
    const { id } = await prisma.medication.create({
      data: {
        animalId,
        name: 'Antibiotique',
        dose: '1 ml',
        frequency: 'every_x_hours',
        intervalHours: 8,
        times: ['08:00'],
        startDate: LONG_AGO,
        createdAt: LONG_AGO,
      },
    });
    const day = addDays(today, -3);
    const doses = async () =>
      (await agenda(`from=${addDays(day, -1)}&to=${addDays(day, 1)}`)).items
        .filter((i) => i.sourceId === id)
        .map((i) => ({ at: Date.parse(i.date), status: i.status }));
    await put({
      type: 'medication',
      sourceId: id,
      scheduledAt: instant(day, '08:00'),
      status: 'done',
    }).expect(200);
    await changeZone('Asia/Tokyo');
    const after = await doses();
    const taken = after.findIndex((d) => d.status === 'done');
    expect(after.filter((d) => d.status === 'done')).toHaveLength(1);
    // La prise faite est celle qui tombe le plus près de l'heure réelle.
    expect(
      Math.abs(after[taken].at - Date.parse(instant(day, '08:00'))),
    ).toBeLessThanOrEqual(4 * 3_600_000);
  });

  it('changement de fuseau : le rappel encore à venir est redonné, et le téléphone relu', async () => {
    const tomorrow = addDays(today, 1);
    const event = await prisma.notificationEvent.create({
      data: {
        userId,
        type: 'nourrissage',
        scheduledAt: new Date(instant(tomorrow, '08:00')),
        sourceKey: `routine:${routineId}`,
        routineId,
        animalId,
        notifiedAt: new Date(),
      },
    });
    const prefs = () =>
      prisma.notificationPreference.findUniqueOrThrow({ where: { userId } });
    await request(url)
      .get('/users/me/notification-preferences')
      .set(auth())
      .expect(200);
    const { updatedAt } = await prefs();
    await changeZone('Pacific/Honolulu');
    expect(
      await prisma.notificationEvent.findUniqueOrThrow({
        where: { id: event.id },
      }),
    ).toMatchObject({
      scheduledAt: new Date(instant(tomorrow, '18:00')),
      notifiedAt: null,
      deliveryVersion: 1,
    });
    expect((await prefs()).updatedAt.getTime()).toBeGreaterThan(
      updatedAt.getTime(),
    );
    // Même fuseau : rien ne bouge.
    const same = (await prefs()).updatedAt;
    await changeZone('Pacific/Honolulu');
    expect((await prefs()).updatedAt).toEqual(same);
  });

  it.each([
    'from=0000-01-01',
    'from=9999-12-31',
    'from=9999-12-01&to=9999-12-31&reminders=1',
  ])('refuse une période hors calendrier : %s (400)', async (qs) => {
    await request(url).get(`/users/me/agenda?${qs}`).set(auth()).expect(400);
  });
});
