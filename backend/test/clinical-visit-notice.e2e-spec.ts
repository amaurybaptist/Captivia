import { randomUUID } from 'crypto';
import { PrismaService } from '../src/prisma/prisma.service';
import { ClinicalVisitNoticeService } from '../src/notifications/clinical-visit-notice.service';
import type { MailService } from '../src/mail/mail.service';
import type { PushDispatcher } from '../src/notifications/push-dispatcher';
import type { PushReminderPayload } from '../src/notifications/push-sender';

const describeDb = process.env.DATABASE_URL ? describe : describe.skip;
describeDb('Confirmation durable de consultation (PostgreSQL réel)', () => {
  const prisma = new PrismaService();
  const speciesId = 2147483002;
  const now = new Date('2031-04-04T10:00:00Z');
  let userId: string;
  let animalId: string;
  beforeAll(async () => {
    await prisma.$connect();
    await prisma.speciesProfile.upsert({
      where: { speciesId },
      update: {},
      create: {
        speciesId,
        commonNameFr: 'Espèce de test consultation',
        scientificName: 'Test consultation',
        category: 'reptile',
        domesticationType: 'NAC',
      },
    });
  });
  beforeEach(async () => {
    const user = await prisma.user.create({
      data: {
        email: `test-${randomUUID()}@example.test`,
        emailVerifiedAt: now,
        passwordHash: 'local-fixture',
        notificationPreferences: {
          create: {
            types: {},
            schedule: {},
            deliveryChannel: 'both',
          },
        },
      },
    });
    userId = user.id;
    animalId = (
      await prisma.animal.create({
        data: { userId, speciesId, name: 'Test' },
      })
    ).id;
  });
  afterEach(async () => {
    if (userId) await prisma.user.delete({ where: { id: userId } });
  });
  afterAll(async () => {
    await prisma.speciesProfile.deleteMany({ where: { speciesId } });
    await prisma.$disconnect();
  });

  it('reprend une réservation expirée sans renvoyer le canal accepté', async () => {
    const notice = await prisma.clinicalVisitNotice.create({
      data: {
        userId,
        animalId,
        createdAt: now,
        nextAttemptAt: now,
        leaseUntil: new Date(now.getTime() + 60_000),
        deliveries: { create: { channel: 'push:one', sentAt: now } },
      },
    });
    const first = jest.fn().mockResolvedValue(undefined);
    const second = jest.fn().mockResolvedValue(undefined);
    const push = {
      deliver: jest.fn(async (_id: string, payload: PushReminderPayload) => {
        await payload.sendChannel!('push:one', first);
        await payload.sendChannel!('push:two', second);
        return { sent: 2, failed: 0, removed: 0 };
      }),
    };
    const mail = {
      simulated: false,
      send: jest
        .fn()
        .mockResolvedValue({ sent: true, simulated: false, attempts: 1 }),
    };
    const make = () =>
      new ClinicalVisitNoticeService(
        prisma,
        mail as unknown as MailService,
        push as unknown as PushDispatcher,
      );
    await make().sendPending(notice.id, now);
    expect(push.deliver).not.toHaveBeenCalled();
    const after = new Date(now.getTime() + 60_000);
    await Promise.all([
      make().sendPending(notice.id, after),
      make().sendPending(notice.id, after),
    ]);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(mail.send).toHaveBeenCalledTimes(1);
    expect(
      await prisma.clinicalVisitNotice.findUnique({ where: { id: notice.id } }),
    ).toBeNull();
    expect(
      await prisma.clinicalVisitDelivery.count({
        where: { noticeId: notice.id },
      }),
    ).toBe(0);
  });
});
