import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { GradeModule } from '../grade/grade.module';
import { GradeService } from '../grade/grade.service';
import { MailModule } from '../mail/mail.module';
import { MailService } from '../mail/mail.service';
import { localDay } from '../common/timezone';
import { windowFromQuietHours } from '../common/delivery-window';
import { CareChanges } from './care-changes';
import { effectiveChannel, normalizeChannel } from './notification-channels';
import {
  MAX_DELIVERY_ATTEMPTS,
  NotificationDeliveryService,
} from './notification-delivery.service';
import {
  catchUpDays,
  DISPATCH_CONCURRENCY,
  FULL_PASS_EVERY_MS,
  MAX_ROUTINE_EMAILS_PER_DAY,
  NotificationsSchedulerService,
  REMINDERS_LOCK_KEY,
} from './notifications-scheduler.service';
import {
  PUSH_SENDER,
  PushDeliveryResult,
  PushReminderPayload,
} from './push-sender';
import { NATIVE_PUSH_RUN_BUDGET_MS } from './native-push-sender';

describe('reminder helpers', () => {
  it('couvre tous les jours locaux qui recouvrent les 26h de rattrapage', () => {
    expect(
      catchUpDays(
        new Date('2031-03-10T01:00:00Z'),
        'UTC',
        new Date('2031-03-07T01:00:00Z'),
      ),
    ).toEqual(['2031-03-08', '2031-03-09', '2031-03-10']);
    expect(
      catchUpDays(
        new Date('2031-03-10T12:00:00Z'),
        'Europe/Paris',
        new Date('2031-03-08T12:00:00Z'),
      ),
    ).toEqual(['2031-03-09', '2031-03-10']);
  });
  it('aucun checkpoint : jamais de génération rétroactive ; même jour ou checkpoint futur également', () => {
    const now = new Date('2031-03-10T12:00:00Z');
    expect(catchUpDays(now, 'UTC', null)).toEqual(['2031-03-10']);
    expect(catchUpDays(now, 'UTC', new Date('2031-03-10T01:00:00Z'))).toEqual([
      '2031-03-10',
    ]);
    expect(catchUpDays(now, 'UTC', new Date('2031-03-11T00:00:00Z'))).toEqual([
      '2031-03-10',
    ]);
  });
  it('computes the local day in the user timezone', () => {
    const now = new Date('2026-03-10T23:30:00Z');
    expect(localDay(now, 'Europe/Paris')).toBe('2026-03-11');
    expect(localDay(now, 'America/New_York')).toBe('2026-03-10');
    expect(localDay(now, 'Invalid/Zone')).toBe('2026-03-11'); // repli Europe/Paris
  });

  it('normalizes the delivery channel (push by default)', () => {
    expect(normalizeChannel('email')).toBe('email');
    expect(normalizeChannel('both')).toBe('both');
    expect(normalizeChannel('sms')).toBe('push');
    expect(normalizeChannel(undefined)).toBe('push');
  });

  it('push sans adresse (invité) ou tant que l’adresse n’est pas vérifiée', () => {
    const verified = new Date();
    expect(effectiveChannel('email', null, null)).toBe('push');
    expect(effectiveChannel('both', 'a@b.c', null)).toBe('push');
    expect(effectiveChannel('both', 'a@b.c', verified)).toBe('both');
    expect(effectiveChannel('email', 'a@b.c', verified)).toBe('email');
  });
});

/** Prisma réel sur la base de test (DATABASE_URL). */
const describeDb = process.env.DATABASE_URL ? describe : describe.skip;

describeDb('NotificationsSchedulerService (Prisma réel)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let scheduler: NotificationsSchedulerService;
  let mail: MailService;
  let sendCareReminder: jest.SpyInstance<
    ReturnType<MailService['sendCareReminder']>,
    Parameters<MailService['sendCareReminder']>
  >;
  const REACHED: PushDeliveryResult = { sent: 1, failed: 0, removed: 0 };
  const NO_DEVICE: PushDeliveryResult = { sent: 0, failed: 0, removed: 0 };
  const FAILED: PushDeliveryResult = { sent: 0, failed: 1, removed: 0 };
  const deliver = jest.fn<
    Promise<PushDeliveryResult>,
    [string, PushReminderPayload]
  >();
  const push = { deliver };
  const pushesTo = (userId: string) =>
    deliver.mock.calls.filter((c) => c[0] === userId);
  const pushOnce = (outcome: PushDeliveryResult, userId: string) =>
    deliver.mockImplementation((id) =>
      Promise.resolve(id === userId ? outcome : REACHED),
    );
  const userIds: string[] = [];

  // Date fixe dans le futur : isole les événements du test des données de seed « réelles ».
  const NOW = new Date('2031-03-10T08:03:00Z');

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [PrismaModule, GradeModule, MailModule],
      providers: [
        NotificationsSchedulerService,
        NotificationDeliveryService,
        CareChanges,
        { provide: PUSH_SENDER, useValue: push },
      ],
    }).compile();
    prisma = moduleRef.get(PrismaService);
    scheduler = moduleRef.get(NotificationsSchedulerService);
    mail = moduleRef.get(MailService);
    await prisma.$connect();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    deliver.mockReset().mockResolvedValue(REACHED);
    sendCareReminder = jest
      .spyOn(mail, 'sendCareReminder')
      .mockResolvedValue({ sent: true, simulated: false, attempts: 1 });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    // Événements générés pour les comptes de seed à la date fictive du test.
    await prisma.notificationEvent.deleteMany({
      where: {
        // Jour local du 10 mars 2031 dans tous les fuseaux (de UTC+14 à UTC-12).
        scheduledAt: {
          gte: new Date('2031-03-09T00:00:00Z'),
          lt: new Date('2031-03-12T00:00:00Z'),
        },
      },
    });
    await prisma.$disconnect();
  });

  async function createUser(
    deliveryChannel: string | null,
    extra: {
      locale?: string;
      timezone?: string;
      emailVerifiedAt?: Date | null;
      schedule?: object;
    } = {},
  ) {
    const user = await prisma.user.create({
      data: {
        email: `reminders-${randomUUID()}@example.test`,
        passwordHash: 'x',
        locale: extra.locale ?? 'fr',
        timezone: extra.timezone ?? 'Europe/Paris',
        emailVerifiedAt:
          extra.emailVerifiedAt === undefined
            ? new Date('2026-01-01T00:00:00Z')
            : extra.emailVerifiedAt,
      },
    });
    userIds.push(user.id);
    if (deliveryChannel) {
      await prisma.notificationPreference.create({
        data: {
          userId: user.id,
          types: {},
          schedule: extra.schedule ?? {},
          deliveryChannel,
        },
      });
    }
    return user;
  }

  function createDueEvent(
    userId: string,
    scheduledAt = new Date(NOW.getTime() - 60_000),
  ) {
    return prisma.notificationEvent.create({
      data: {
        userId,
        type: 'medication',
        label: 'Vermifuge',
        scheduledAt,
        status: 'pending',
        sourceKey: `test:${randomUUID()}`,
      },
    });
  }

  const createAnimal = (userId: string, name: string) =>
    prisma.animal.create({ data: { userId, speciesId: 5221172, name } });

  const createRoutine = (
    animalId: string,
    over: {
      name?: string;
      type?: string;
      time?: string;
      createdAt?: Date;
    } = {},
  ) =>
    prisma.routine.create({
      data: {
        animalId,
        name: over.name ?? null,
        type: over.type ?? 'nourrissage',
        frequency: 'daily',
        schedule: { time: over.time ?? '08:00', recurrence: 'daily' },
        createdAt: over.createdAt ?? new Date('2031-03-01T00:00:00Z'),
      },
    });

  const eventsOf = (userId: string) =>
    prisma.notificationEvent.findMany({
      where: { userId },
      orderBy: { scheduledAt: 'asc' },
    });

  const mailsTo = (email: string | null) =>
    sendCareReminder.mock.calls.filter((c) => c[0] === email);

  it('does nothing when another instance holds the advisory lock', async () => {
    const user = await createUser('email');
    const ev = await createDueEvent(user.id);

    let release!: () => void;
    let acquired!: () => void;
    const lockTaken = new Promise<void>((r) => (acquired = r));
    const holder = prisma.$transaction(
      async (tx) => {
        await tx.$queryRawUnsafe(
          `SELECT pg_advisory_xact_lock(${REMINDERS_LOCK_KEY}::bigint)::text AS ok`,
        );
        acquired();
        await new Promise<void>((r) => (release = r));
      },
      { timeout: 30_000 },
    );
    await lockTaken;

    try {
      const res = await scheduler.runOnce(NOW);
      expect(res.locked).toBe(false);
      expect(sendCareReminder).not.toHaveBeenCalled();
      expect(deliver).not.toHaveBeenCalled();
      const after = await prisma.notificationEvent.findUnique({
        where: { id: ev.id },
      });
      expect(after?.notifiedAt).toBeNull();
    } finally {
      release();
      await holder;
    }
  });

  it('sends one localized e-mail for a due event and sets notifiedAt; a rerun sends no duplicate', async () => {
    const user = await createUser('email', {
      locale: 'en',
      timezone: 'America/New_York',
    });
    const ev = await createDueEvent(user.id);

    const first = await scheduler.runOnce(NOW);
    expect(first.locked).toBe(true);
    expect(mailsTo(user.email)).toHaveLength(1);
    const [, locale, data] = mailsTo(user.email)[0];
    expect(locale).toBe('en');
    expect(data).toMatchObject({
      label: 'Vermifuge',
      timezone: 'America/New_York',
    });
    expect(pushesTo(user.id)).toHaveLength(0);

    const after = await prisma.notificationEvent.findUnique({
      where: { id: ev.id },
    });
    expect(after?.notifiedAt?.getTime()).toBe(NOW.getTime());

    const second = await scheduler.runOnce(new Date(NOW.getTime() + 60_000));
    expect(second.locked).toBe(true);
    expect(mailsTo(user.email)).toHaveLength(1);
  });

  it('W6-07 : chaque rappel dit à quelle heure, et depuis quel état, un téléphone a pu le programmer', async () => {
    const user = await createUser('push', { timezone: 'UTC' });
    const animal = await createAnimal(user.id, 'Kaa');
    // Tous générés à 08:00 (UTC) le 10/03/2031 ; NOW = 08:03 : tous dus.
    const routine = await createRoutine(animal.id, {
      name: 'Brumisation',
      type: 'entretien',
    });
    const medication = await prisma.medication.create({
      data: {
        animalId: animal.id,
        name: 'Vermifuge',
        dose: '1',
        frequency: 'daily',
        startDate: new Date('2031-03-01T00:00:00Z'),
      },
    });
    // Rendez-vous le 13 à 14:00, rappelé trois jours avant ; un autre le jour même à 15:00.
    const appointment = (
      vetName: string,
      date: string,
      reminderDays: number[],
    ) =>
      prisma.vetAppointment.create({
        data: {
          animalId: animal.id,
          vetName,
          date: new Date(date),
          reminderDays,
        },
      });
    const far = await appointment('Dr Loin', '2031-03-13T14:00:00Z', [3]);
    await appointment('Dr Jour', '2031-03-10T15:00:00Z', []);
    const prefs = await prisma.notificationPreference.update({
      where: { userId: user.id },
      data: { types: { Bain: true } },
    });

    const before = Date.now();
    await scheduler.runOnce(NOW);
    const payloads = pushesTo(user.id).map((c) => c[1]);
    expect(payloads).toHaveLength(5);
    const at = new Date('2031-03-10T08:00:00Z');
    // Les réglages de rappel ont changé en dernier : un téléphone synchronisé avant l'ignore.
    const covered = [{ at, sourceUpdatedAt: prefs.updatedAt }];
    expect(
      Math.max(...[routine, medication, far].map((r) => r.updatedAt.getTime())),
    ).toBeLessThanOrEqual(prefs.updatedAt.getTime());
    expect(
      Object.fromEntries(payloads.map((p) => [p.title, p.localReminders])),
    ).toEqual({
      Brumisation: covered,
      'Vermifuge (1)': covered,
      'Rendez-vous vétérinaire dans 3 jours : Dr Loin': covered,
      "Rendez-vous vétérinaire aujourd'hui à 15:00 : Dr Jour": covered,
      Bain: covered,
    });
    // Le toucher peut ouvrir le soin précis.
    expect(payloads.find((p) => p.title === 'Brumisation')?.data).toMatchObject(
      {
        careType: 'routine',
        sourceId: routine.id,
        animalId: animal.id,
        scheduledAt: at.toISOString(),
      },
    );

    // Échéance du canal natif posée pour toute l'exécution.
    for (const p of payloads) {
      expect(p.nativeDeadline).toBeGreaterThanOrEqual(
        before + NATIVE_PUSH_RUN_BUDGET_MS,
      );
      expect(p.nativeDeadline).toBeLessThanOrEqual(
        Date.now() + NATIVE_PUSH_RUN_BUDGET_MS,
      );
    }
  });

  it('rappel de médicament qui ne correspond plus à sa source (hebdomadaire un autre jour, désactivé) : pas envoyé, supprimé', async () => {
    const user = await createUser('push', { timezone: 'UTC' });
    const animal = await prisma.animal.create({
      data: { userId: user.id, speciesId: 5221172, name: 'Kaa' },
    });
    // Début le mercredi 05/03/2031 ; NOW = lundi 10/03 08:03 UTC.
    const weekly = await prisma.medication.create({
      data: {
        animalId: animal.id,
        name: 'Hebdo',
        dose: '1',
        frequency: 'weekly',
        startDate: new Date('2031-03-05T00:00:00Z'),
      },
    });
    const inactive = await prisma.medication.create({
      data: {
        animalId: animal.id,
        name: 'Stoppé',
        dose: '1',
        frequency: 'daily',
        startDate: new Date('2031-03-01T00:00:00Z'),
        active: false,
      },
    });
    const daily = await prisma.medication.create({
      data: {
        animalId: animal.id,
        name: 'Quotidien',
        dose: '1',
        frequency: 'daily',
        startDate: new Date('2031-03-01T00:00:00Z'),
      },
    });
    // Rappels de 08:00 déjà en base (ancien générateur : un par jour pour chaque médicament).
    const at8 = new Date('2031-03-10T08:00:00Z');
    const stale = (medicationId: string, label: string) =>
      prisma.notificationEvent.create({
        data: {
          userId: user.id,
          type: 'medication',
          label,
          scheduledAt: at8,
          status: 'pending',
          medicationId,
          animalId: animal.id,
          sourceKey: `medication:${medicationId}`,
        },
      });
    const wrongDay = await stale(weekly.id, 'Hebdo');
    const stopped = await stale(inactive.id, 'Stoppé');
    const valid = await stale(daily.id, 'Quotidien');

    await scheduler.runOnce(NOW);
    expect(pushesTo(user.id).map((c) => c[1].title)).toEqual(['Quotidien (1)']);
    const left = await prisma.notificationEvent.findMany({
      where: { id: { in: [wrongDay.id, stopped.id, valid.id] } },
      select: { id: true },
    });
    expect(left.map((e) => e.id)).toEqual([valid.id]);
  });

  it('guest (no e-mail) with channel "both": push only, never an e-mail', async () => {
    const guest = await prisma.user.create({
      data: { isGuest: true, email: null, passwordHash: null },
    });
    userIds.push(guest.id);
    await prisma.notificationPreference.create({
      data: {
        userId: guest.id,
        types: {},
        schedule: {},
        deliveryChannel: 'both',
      },
    });
    await createDueEvent(guest.id);

    await scheduler.runOnce(NOW);

    expect(mailsTo(null)).toHaveLength(0);
    expect(pushesTo(guest.id)).toHaveLength(1);
  });

  it('push-only channel: no e-mail, one push', async () => {
    const user = await createUser('push');
    const ev = await createDueEvent(user.id);

    await scheduler.runOnce(NOW);

    expect(mailsTo(user.email)).toHaveLength(0);
    expect(pushesTo(user.id)).toHaveLength(1);
    expect(pushesTo(user.id)[0][1].data?.eventId).toBe(ev.id);
    // locale transmise au service worker pour le préfixe d'URL du clic
    expect(pushesTo(user.id)[0][1].data?.locale).toBe('fr');
    const after = await prisma.notificationEvent.findUnique({
      where: { id: ev.id },
    });
    expect(after?.notifiedAt).not.toBeNull();
  });

  it('"both" sends e-mail and push; ignores future and handled events', async () => {
    const user = await createUser('both');
    const due = await createDueEvent(user.id);
    const future = await createDueEvent(
      user.id,
      new Date(NOW.getTime() + 60_000),
    );
    const done = await createDueEvent(user.id);
    await prisma.notificationEvent.update({
      where: { id: done.id },
      data: { status: 'done' },
    });

    await scheduler.runOnce(NOW);

    expect(mailsTo(user.email)).toHaveLength(1);
    expect(pushesTo(user.id)).toHaveLength(1);
    const rows = await prisma.notificationEvent.findMany({
      where: { id: { in: [due.id, future.id, done.id] } },
    });
    const notified = rows.filter((r) => r.notifiedAt).map((r) => r.id);
    expect(notified).toEqual([due.id]);
  });

  it('releases the claim when every channel fails, so the next tick retries', async () => {
    const user = await createUser('email');
    const ev = await createDueEvent(user.id);
    sendCareReminder.mockResolvedValueOnce({
      sent: false,
      simulated: false,
      attempts: 3,
    });

    const first = await scheduler.runOnce(NOW);
    expect(first.failed).toBeGreaterThanOrEqual(1);
    let row = await prisma.notificationEvent.findUnique({
      where: { id: ev.id },
    });
    expect(row?.notifiedAt).toBeNull();

    await scheduler.runOnce(new Date(NOW.getTime() + 5 * 60_000));
    expect(mailsTo(user.email)).toHaveLength(2);
    row = await prisma.notificationEvent.findUnique({ where: { id: ev.id } });
    expect(row?.notifiedAt).not.toBeNull();
  });

  it('generates today events (user timezone) from routines, then notifies them', async () => {
    const user = await createUser('email', { timezone: 'Europe/Paris' });
    const species = await prisma.speciesProfile.findFirstOrThrow({
      select: { speciesId: true },
    });
    const animal = await prisma.animal.create({
      data: { userId: user.id, speciesId: species.speciesId, name: 'Rex' },
    });
    await prisma.routine.create({
      data: {
        animalId: animal.id,
        type: 'nourrissage',
        frequency: 'daily',
        // Heure LOCALE (Paris, heure d'hiver UTC+1) : 09:00 → 08:00Z.
        schedule: { time: '09:00', recurrence: 'daily' },
        createdAt: new Date('2031-03-01T00:00:00Z'),
      },
    });
    // Même instant UTC pour un utilisateur de New York (heure d'été depuis le 9 mars 2031, UTC-4).
    const ny = await createUser('email', { timezone: 'America/New_York' });
    const nyAnimal = await prisma.animal.create({
      data: { userId: ny.id, speciesId: species.speciesId, name: 'Milo' },
    });
    await prisma.routine.create({
      data: {
        animalId: nyAnimal.id,
        type: 'nourrissage',
        frequency: 'daily',
        schedule: { time: '04:00', recurrence: 'daily' },
        createdAt: new Date('2031-03-01T00:00:00Z'),
      },
    });

    const res = await scheduler.runOnce(NOW);
    expect(res.generated).toBeGreaterThanOrEqual(2);

    for (const u of [user, ny]) {
      const events = await prisma.notificationEvent.findMany({
        where: { userId: u.id },
      });
      expect(events).toHaveLength(1);
      expect(events[0].scheduledAt.toISOString()).toBe(
        '2031-03-10T08:00:00.000Z',
      );
      expect(events[0].notifiedAt).not.toBeNull();
      expect(mailsTo(u.email)).toHaveLength(1);
    }
    expect(mailsTo(user.email)[0][2]).toMatchObject({ animalName: 'Rex' });
  });

  it('sends OUTSIDE the advisory-lock transaction: a slow push service no longer holds the lock', async () => {
    const user = await createUser('push');
    const ev = await createDueEvent(user.id);
    let lockFreeDuringSend: boolean | undefined;
    deliver.mockImplementation(async (userId) => {
      if (userId === user.id) {
        // Pendant l'envoi, une autre instance doit pouvoir prendre le verrou.
        lockFreeDuringSend = await prisma.$transaction(async (tx) => {
          const rows = await tx.$queryRawUnsafe<{ locked: boolean }[]>(
            `SELECT pg_try_advisory_xact_lock(${REMINDERS_LOCK_KEY}::bigint) AS locked`,
          );
          return rows[0]?.locked === true;
        });
      }
      return REACHED;
    });

    const res = await scheduler.runOnce(NOW);

    expect(res.locked).toBe(true);
    expect(lockFreeDuringSend).toBe(true);
    const after = await prisma.notificationEvent.findUnique({
      where: { id: ev.id },
    });
    expect(after?.notifiedAt?.getTime()).toBe(NOW.getTime());
  });

  it(`sends in bounded batches (≤ ${DISPATCH_CONCURRENCY} in flight), each reminder exactly once, even with an overlapping run`, async () => {
    const user = await createUser('push');
    const events = await Promise.all(
      Array.from({ length: 25 }, () => createDueEvent(user.id)),
    );
    let inFlight = 0;
    let maxInFlight = 0;
    let overlapping: Promise<unknown> | undefined;
    // Seconde instance (même base) : elle obtient le verrou pendant les envois de la première,
    // mais ne doit rien renvoyer (les rappels sont déjà réservés).
    const other = new NotificationsSchedulerService(
      prisma,
      moduleRef.get(GradeService),
      mail,
      push,
      moduleRef.get(NotificationDeliveryService),
      new CareChanges(),
    );
    deliver.mockImplementation(async (userId) => {
      if (userId !== user.id) return REACHED;
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      overlapping ??= other.runOnce(new Date(NOW.getTime() + 1_000));
      await new Promise((r) => setTimeout(r, 20));
      inFlight--;
      return REACHED;
    });

    const res = await scheduler.runOnce(NOW);
    const second = (await overlapping) as { locked: boolean };

    expect(second.locked).toBe(true);
    expect(maxInFlight).toBeGreaterThan(1);
    expect(maxInFlight).toBeLessThanOrEqual(DISPATCH_CONCURRENCY);
    expect(res.pushed).toBe(25);
    const sentIds = pushesTo(user.id).map((c) => c[1].data?.eventId);
    expect(sentIds).toHaveLength(25);
    expect(new Set(sentIds).size).toBe(25);
    expect(new Set(sentIds)).toEqual(new Set(events.map((e) => e.id)));
  });

  it('a throwing channel does not stop the batch; the failed reminder is released for a retry', async () => {
    const user = await createUser('email');
    const okUser = await createUser('email');
    const failing = await createDueEvent(user.id);
    const ok = await createDueEvent(okUser.id);
    sendCareReminder.mockImplementation((to: string) =>
      to === user.email
        ? Promise.reject(new Error('SMTP down'))
        : Promise.resolve({ sent: true, simulated: false, attempts: 1 }),
    );

    const res = await scheduler.runOnce(NOW);

    expect(res.failed).toBeGreaterThanOrEqual(1);
    const rows = await prisma.notificationEvent.findMany({
      where: { id: { in: [failing.id, ok.id] } },
    });
    const byId = new Map(rows.map((r) => [r.id, r.notifiedAt]));
    expect(byId.get(failing.id)).toBeNull();
    expect(byId.get(ok.id)).not.toBeNull();
  });

  it('does not mark a simulated email as delivered', async () => {
    const user = await createUser('email');
    const event = await createDueEvent(user.id);
    sendCareReminder.mockImplementation((recipient) =>
      Promise.resolve({
        sent: true,
        simulated: recipient === user.email,
        attempts: 1,
      }),
    );
    await scheduler.runOnce(NOW);
    expect(mailsTo(user.email)).toHaveLength(1);
    const row = await prisma.notificationEvent.findUniqueOrThrow({
      where: { id: event.id },
    });
    expect(row.notifiedAt).toBeNull();
  });

  describe('aucun rappel perdu', () => {
    it('reprise après un arrêt brutal : une réservation expirée est envoyée une seule fois', async () => {
      const user = await createUser('push');
      const event = await createDueEvent(user.id);
      const lease = new Date(NOW.getTime() + 60_000);
      await prisma.notificationEvent.update({
        where: { id: event.id },
        data: {
          notifiedAt: new Date(NOW.getTime() - 30_000),
          dispatchLeaseUntil: lease,
        },
      });
      await scheduler.runOnce(NOW);
      expect(pushesTo(user.id)).toHaveLength(0);
      await scheduler.runOnce(lease);
      expect(pushesTo(user.id)).toHaveLength(1);
      const row = await prisma.notificationEvent.findUniqueOrThrow({
        where: { id: event.id },
      });
      expect(row.dispatchLeaseUntil).toBeNull();
      expect(row.notifiedAt).toEqual(lease);
      await scheduler.runOnce(new Date(lease.getTime() + 60_000));
      expect(pushesTo(user.id)).toHaveLength(1);
    });
    it('un démarrage à froid récupère un rappel non généré la veille', async () => {
      const user = await createUser('push', { timezone: 'UTC' });
      const animal = await createAnimal(user.id, 'Moka');
      await createRoutine(animal.id, { name: 'Repas', time: '22:00' });
      const fresh = new NotificationsSchedulerService(
        prisma,
        moduleRef.get(GradeService),
        mail,
        push,
        moduleRef.get(NotificationDeliveryService),
        moduleRef.get(CareChanges),
      );
      const checkpoint = await prisma.automationJobState.findUnique({
        where: { name: 'reminders' },
      });
      const earlier = new Date('2031-03-09T20:00:00Z');
      await prisma.automationJobState.upsert({
        where: { name: 'reminders' },
        create: { name: 'reminders', lastCompletedAt: earlier },
        update: { lastCompletedAt: earlier },
      });
      try {
        await fresh.runOnce(NOW);
        expect(pushesTo(user.id)).toHaveLength(1);
        expect(pushesTo(user.id)[0][1].body).toContain('Moka');
        const yesterday = await prisma.notificationEvent.findFirstOrThrow({
          where: {
            userId: user.id,
            scheduledAt: new Date('2031-03-09T22:00:00Z'),
          },
        });
        expect(yesterday.notifiedAt).not.toBeNull();
        await fresh.runOnce(new Date(NOW.getTime() + 60_000));
        expect(pushesTo(user.id)).toHaveLength(1);
        expect(
          (
            await prisma.automationJobState.findUniqueOrThrow({
              where: { name: 'reminders' },
            })
          ).lastCompletedAt,
        ).toEqual(new Date(NOW.getTime() + 60_000));
      } finally {
        if (checkpoint)
          await prisma.automationJobState.update({
            where: { name: 'reminders' },
            data: { lastCompletedAt: checkpoint.lastCompletedAt },
          });
        else
          await prisma.automationJobState.deleteMany({
            where: { name: 'reminders' },
          });
      }
    });

    const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000);

    it('ne renvoie pas une ancienne occurrence si le soin suivant est déjà effectué', async () => {
      const user = await createUser('push', { timezone: 'UTC' });
      const animal = await createAnimal(user.id, 'Moka');
      await createRoutine(animal.id, { name: 'Repas', time: '08:00' });
      await moduleRef
        .get(GradeService)
        .getOrCreateTodayEvents(user.id, '2031-03-10');
      await prisma.notificationEvent.updateMany({
        where: {
          userId: user.id,
          scheduledAt: new Date('2031-03-10T08:00:00Z'),
        },
        data: { status: 'done' },
      });
      const checkpoint = await prisma.automationJobState.findUnique({
        where: { name: 'reminders' },
      });
      const earlier = new Date('2031-03-09T06:00:00Z');
      await prisma.automationJobState.upsert({
        where: { name: 'reminders' },
        create: { name: 'reminders', lastCompletedAt: earlier },
        update: { lastCompletedAt: earlier },
      });
      try {
        const fresh = new NotificationsSchedulerService(
          prisma,
          moduleRef.get(GradeService),
          mail,
          push,
          moduleRef.get(NotificationDeliveryService),
          moduleRef.get(CareChanges),
        );
        await fresh.runOnce(NOW);
        expect(pushesTo(user.id)).toHaveLength(0);
        const yesterday = await prisma.notificationEvent.findFirstOrThrow({
          where: {
            userId: user.id,
            scheduledAt: new Date('2031-03-09T08:00:00Z'),
          },
        });
        expect(yesterday.notifiedAt).not.toBeNull();
      } finally {
        if (checkpoint)
          await prisma.automationJobState.update({
            where: { name: 'reminders' },
            data: { lastCompletedAt: checkpoint.lastCompletedAt },
          });
        else
          await prisma.automationJobState.deleteMany({
            where: { name: 'reminders' },
          });
      }
    });
    it('serveur arrêté 45 minutes : un seul message, avec la dernière occurrence de chaque soin', async () => {
      const user = await createUser('push', { timezone: 'UTC' });
      const animal = await createAnimal(user.id, 'Moka');
      await createRoutine(animal.id, { name: 'Repas', time: '07:30' });
      await createRoutine(animal.id, { name: 'Balade', time: '07:45' });
      await prisma.medication.create({
        data: {
          animalId: animal.id,
          name: 'Collyre',
          dose: '1',
          frequency: 'every_x_hours',
          intervalHours: 1,
          startDate: new Date('2031-03-10T00:00:00Z'),
          times: ['05:50'],
        },
      });

      // Premier passage à 08:03 : 05:50, 06:50 et 07:50 sont passés pour le collyre.
      await scheduler.runOnce(NOW);
      expect(pushesTo(user.id)).toHaveLength(1);
      const [, payload] = pushesTo(user.id)[0];
      expect(payload.title).toBe('3 rappels de soins');
      expect(payload.body).toBe(
        'Repas (Moka) ; Balade (Moka) ; Collyre (1) (Moka)',
      );
      expect(payload.data).toMatchObject({ type: 'digest', count: 3 });

      // Rien ne se répète au passage suivant.
      await scheduler.runOnce(minutes(1));
      expect(pushesTo(user.id)).toHaveLength(1);
    });

    it('seul rappel en retard : l’heure d’origine est dite', async () => {
      const user = await createUser('push', { timezone: 'UTC' });
      const animal = await createAnimal(user.id, 'Moka');
      await createRoutine(animal.id, { name: 'Repas', time: '07:15' });
      await scheduler.runOnce(NOW);
      expect(pushesTo(user.id)[0][1]).toMatchObject({
        title: 'Repas',
        body: 'Moka, prévu à 07:15',
      });
    });

    it('heures calmes : le rappel de 07:00 part à leur fin, le traitement à son heure', async () => {
      const user = await createUser('push', {
        timezone: 'UTC',
        schedule: windowFromQuietHours({ start: '22:00', end: '08:30' }),
      });
      const animal = await createAnimal(user.id, 'Moka');
      await createRoutine(animal.id, { name: 'Repas', time: '07:58' });
      await prisma.medication.create({
        data: {
          animalId: animal.id,
          name: 'Insuline',
          dose: '2 UI',
          frequency: 'daily',
          startDate: new Date('2031-03-01T00:00:00Z'),
        },
      });
      await scheduler.runOnce(NOW);
      expect(pushesTo(user.id).map((c) => c[1].title)).toEqual([
        'Insuline (2 UI)',
      ]);
      await scheduler.tick(minutes(26)); // 08:29
      expect(pushesTo(user.id)).toHaveLength(1);
      await scheduler.tick(minutes(27)); // 08:30
      expect(pushesTo(user.id).map((c) => c[1].title)).toEqual([
        'Insuline (2 UI)',
        'Repas',
      ]);
    });

    it('routine créée à 08:01 pour 07:00 : aucun rappel « en retard »', async () => {
      const user = await createUser('push', { timezone: 'UTC' });
      const animal = await createAnimal(user.id, 'Moka');
      await createRoutine(animal.id, {
        time: '07:00',
        createdAt: new Date('2031-03-10T08:01:00Z'),
      });
      await scheduler.runOnce(NOW);
      expect(await eventsOf(user.id)).toHaveLength(0);
      expect(pushesTo(user.id)).toHaveLength(0);
    });
  });

  describe('rien d’inutile', () => {
    it('rendez-vous annulé et animal archivé après la génération : rappels supprimés, pas envoyés', async () => {
      const user = await createUser('push', { timezone: 'UTC' });
      const [kept, archived] = [
        await createAnimal(user.id, 'Présent'),
        await createAnimal(user.id, 'Parti'),
      ];
      await createRoutine(kept.id, { name: 'Repas' });
      await createRoutine(archived.id, { name: 'Bain' });
      const rdv = await prisma.vetAppointment.create({
        data: {
          animalId: kept.id,
          vetName: 'Dr M',
          date: new Date('2031-03-10T15:00:00Z'),
          reminderDays: [],
        },
      });
      const early = new Date('2031-03-10T06:00:00Z');
      await scheduler.runOnce(early);
      // Deux routines, et le rendez-vous à 08:00 puis deux heures avant.
      expect(await eventsOf(user.id)).toHaveLength(4);

      await prisma.vetAppointment.update({
        where: { id: rdv.id },
        data: { status: 'cancelled' },
      });
      await prisma.animal.update({
        where: { id: archived.id },
        data: { archivedAt: early },
      });
      await scheduler.runOnce(NOW);
      expect(pushesTo(user.id).map((c) => c[1].title)).toEqual(['Repas']);
      // Le rappel de 13:00 du rendez-vous annulé n'est plus montré non plus.
      const listed = await moduleRef
        .get(GradeService)
        .getOrCreateTodayEvents(user.id, '2031-03-10');
      expect(listed.map((e) => e.label)).toEqual(['Repas']);
    });

    it('au repos : aucune requête, jusqu’au prochain rappel ou au passage complet', async () => {
      const user = await createUser('push', { timezone: 'UTC' });
      const animal = await createAnimal(user.id, 'Moka');
      await createRoutine(animal.id, { name: 'Repas', time: '08:20' });
      await scheduler.runOnce(NOW);

      const transaction = jest.spyOn(prisma, '$transaction');
      const users = jest.spyOn(prisma.user, 'findMany');
      const events = jest.spyOn(prisma.notificationEvent, 'findFirst');
      try {
        for (let m = 1; m < 17; m++) {
          await expect(scheduler.tick(minutes(m))).resolves.toBeNull();
        }
        for (const spy of [transaction, users, events]) {
          expect(spy).not.toHaveBeenCalled();
        }
        // 08:20 : rappel donné à l'heure.
        await expect(scheduler.tick(minutes(17))).resolves.toMatchObject({
          due: 1,
        });
        expect(pushesTo(user.id)).toHaveLength(1);
        await expect(scheduler.tick(minutes(18))).resolves.toBeNull();
        // Filet : passage complet au bout de 30 minutes.
        await expect(
          scheduler.tick(new Date(NOW.getTime() + FULL_PASS_EVERY_MS)),
        ).resolves.toMatchObject({ locked: true });
      } finally {
        [transaction, users, events].forEach((spy) => spy.mockRestore());
      }
    });

    it('soin ajouté entre deux passages : rappelé à l’heure, dès que le compte est signalé', async () => {
      const user = await createUser('push', { timezone: 'UTC' });
      await scheduler.runOnce(NOW);
      const animal = await createAnimal(user.id, 'Moka');
      await createRoutine(animal.id, { name: 'Repas', time: '08:10' });
      await expect(scheduler.tick(minutes(1))).resolves.toBeNull();
      moduleRef.get(CareChanges).mark(user.id);
      await expect(scheduler.tick(minutes(2))).resolves.toMatchObject({
        generated: 1,
      });
      await scheduler.tick(minutes(7));
      expect(pushesTo(user.id)).toHaveLength(1);
    });

    const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000);
  });

  describe('canaux', () => {
    it('adresse non vérifiée : jamais d’e-mail, même demandé', async () => {
      const user = await createUser('email', { emailVerifiedAt: null });
      const other = await createUser('push', { emailVerifiedAt: null });
      await createDueEvent(user.id);
      await createDueEvent(other.id);
      deliver.mockResolvedValue(NO_DEVICE);
      await scheduler.runOnce(NOW);
      expect(mailsTo(user.email)).toHaveLength(0);
      expect(mailsTo(other.email)).toHaveLength(0);
      expect(pushesTo(user.id)).toHaveLength(1); // le push prend le relais
    });

    it('push sans aucun appareil : e-mail de repli, sauf refus', async () => {
      const user = await createUser('push');
      const refused = await createUser('push', {
        schedule: { emailFallback: false },
      });
      await createDueEvent(user.id);
      await createDueEvent(refused.id);
      deliver.mockResolvedValue(NO_DEVICE);
      await scheduler.runOnce(NOW);
      expect(mailsTo(user.email)).toHaveLength(1);
      expect(mailsTo(refused.email)).toHaveLength(0);
      const [event] = await eventsOf(user.id);
      expect(event.notifiedAt).not.toBeNull();
    });

    it('push en échec : retenté avec un délai croissant, puis e-mail au dernier essai', async () => {
      const user = await createUser('push');
      const ev = await createDueEvent(user.id);
      pushOnce(FAILED, user.id);
      let at = NOW;
      for (let i = 0; i < MAX_DELIVERY_ATTEMPTS; i++) {
        expect(mailsTo(user.email)).toHaveLength(0);
        await scheduler.runOnce(at);
        expect(pushesTo(user.id)).toHaveLength(i + 1);
        at = new Date(at.getTime() + 16 * 60_000);
      }
      expect(mailsTo(user.email)).toHaveLength(1);
      const row = await prisma.notificationEvent.findUnique({
        where: { id: ev.id },
      });
      expect(row?.notifiedAt).not.toBeNull();
      await scheduler.runOnce(at);
      expect(pushesTo(user.id)).toHaveLength(MAX_DELIVERY_ATTEMPTS);
    });

    it('plusieurs rappels à la même minute : un seul e-mail', async () => {
      const user = await createUser('email', { timezone: 'UTC' });
      const animal = await createAnimal(user.id, 'Moka');
      await createRoutine(animal.id, { name: 'Repas' });
      await createRoutine(animal.id, { name: 'Voir https://exemple.test/x' });
      await scheduler.runOnce(NOW);
      expect(mailsTo(user.email)).toHaveLength(1);
      const [, , data] = mailsTo(user.email)[0];
      expect(data.label).toContain('Repas (Moka)');
      expect(data.label).not.toContain('exemple.test');
    });

    it('plafond quotidien d’e-mails : les routines s’arrêtent, jamais un traitement', async () => {
      const user = await createUser('email', { timezone: 'UTC' });
      const animal = await createAnimal(user.id, 'Moka');
      const past = await createDueEvent(
        user.id,
        new Date('2031-03-09T12:00:00Z'),
      );
      await prisma.notificationEvent.update({
        where: { id: past.id },
        data: { status: 'done' },
      });
      await prisma.notificationDelivery.createMany({
        data: Array.from({ length: MAX_ROUTINE_EMAILS_PER_DAY }, (_, i) => ({
          eventId: past.id,
          channel: 'email',
          version: i,
          sentAt: new Date(NOW.getTime() - (i + 1) * 60_000),
        })),
      });
      await createRoutine(animal.id, { name: 'Repas' });
      await scheduler.runOnce(NOW);
      expect(mailsTo(user.email)).toHaveLength(0);

      await prisma.medication.create({
        data: {
          animalId: animal.id,
          name: 'Insuline',
          dose: '2 UI',
          frequency: 'daily',
          startDate: new Date('2031-03-01T00:00:00Z'),
          times: ['08:10'],
        },
      });
      await scheduler.runOnce(new Date('2031-03-10T08:10:00Z'));
      expect(mailsTo(user.email).map((c) => c[2].label)).toEqual([
        'Insuline (2 UI)',
      ]);
    });
  });

  it('honors both scheduler flags and remains disabled in tests', async () => {
    const spy = jest.spyOn(scheduler, 'runOnce');
    expect(scheduler.enabled).toBe(false);
    await scheduler.handleCron();
    expect(spy).not.toHaveBeenCalled();
    const previous = {
      NODE_ENV: process.env.NODE_ENV,
      REMINDERS_ENABLED: process.env.REMINDERS_ENABLED,
      NOTIFICATIONS_SCHEDULER_ENABLED:
        process.env.NOTIFICATIONS_SCHEDULER_ENABLED,
    };
    try {
      process.env.NODE_ENV = 'development';
      process.env.NOTIFICATIONS_SCHEDULER_ENABLED = 'true';
      process.env.REMINDERS_ENABLED = 'false';
      expect(scheduler.enabled).toBe(false);
      process.env.REMINDERS_ENABLED = 'true';
      expect(scheduler.enabled).toBe(true);
      process.env.NOTIFICATIONS_SCHEDULER_ENABLED = 'false';
      expect(scheduler.enabled).toBe(false);
    } finally {
      for (const [name, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });
});
