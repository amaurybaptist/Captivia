import { ClinicalVisitNoticeService } from './clinical-visit-notice.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { MailService } from '../mail/mail.service';
import type { PushDispatcher } from './push-dispatcher';
import type { PushReminderPayload } from './push-sender';

describe('ClinicalVisitNoticeService', () => {
  const now = new Date('2031-03-10T08:03:00Z');
  function setup(channel = 'both', fallback = true, simulated = false) {
    const notice = {
      id: 'n',
      userId: 'u',
      animalId: 'a',
      createdAt: now,
      attempts: 0,
      nextAttemptAt: now,
      leaseUntil: null,
    };
    const rows = new Map<string, Date | null>();
    const state = { notice };
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const deleteMany = jest.fn().mockResolvedValue({ count: 1 });
    const prisma = {
      clinicalVisitNotice: {
        findUnique: jest.fn(() => Promise.resolve(state.notice)),
        updateMany,
        deleteMany,
        count: jest.fn().mockResolvedValue(1),
      },
      clinicalVisitDelivery: {
        upsert: jest.fn(({ create }: { create: { channel: string } }) =>
          Promise.resolve({
            id: create.channel,
            sentAt: rows.get(create.channel) ?? null,
          }),
        ),
        updateMany: jest.fn(
          ({
            where,
            data,
          }: {
            where: { id: string };
            data: { sentAt: Date };
          }) => {
            rows.set(where.id, data.sentAt);
            return Promise.resolve({ count: 1 });
          },
        ),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue({
          locale: 'fr',
          email: 'verified@example.test',
          emailVerifiedAt: now,
          animals: [{ id: 'a' }],
          notificationPreferences: [
            {
              deliveryChannel: channel,
              schedule: { emailFallback: fallback },
            },
          ],
        }),
      },
    };
    const mail = {
      simulated,
      send: jest
        .fn()
        .mockResolvedValue({ sent: true, simulated: false, attempts: 1 }),
    };
    const push = { deliver: jest.fn() };
    const service = new ClinicalVisitNoticeService(
      prisma as unknown as PrismaService,
      mail as unknown as MailService,
      push as unknown as PushDispatcher,
    );
    return { service, mail, push, state, updateMany, deleteMany, rows };
  }
  it('réessaie le seul appareil en échec, pas le premier ni le mail déjà accepté', async () => {
    const { service, mail, push, state, updateMany, rows, deleteMany } =
      setup();
    const first = jest.fn().mockResolvedValue(undefined),
      second = jest.fn().mockResolvedValue(undefined);
    let run = 0;
    push.deliver.mockImplementation(
      async (_uid: string, payload: PushReminderPayload) => {
        run++;
        await payload.sendChannel!('push:one', first);
        if (run === 1) return { sent: 1, failed: 1, removed: 0 };
        await payload.sendChannel!('native:two', second);
        return { sent: 2, failed: 0, removed: 0 };
      },
    );
    await service.sendPending('n', now);
    expect(updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ attempts: { increment: 1 } }),
      }),
    );
    expect(deleteMany).not.toHaveBeenCalled();
    expect(rows.get('email')).toEqual(now);
    state.notice.attempts = 1;
    await service.sendPending('n', new Date(now.getTime() + 60_000));
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(mail.send).toHaveBeenCalledTimes(1);
    expect(deleteMany).toHaveBeenCalledTimes(1);
  });
  it('un canal push injoignable déclenche le repli autorisé, même avec application fermée', async () => {
    const { service, mail, push } = setup('push');
    push.deliver.mockResolvedValue({ sent: 0, failed: 0, removed: 0 });
    await service.sendPending('n', now);
    expect(mail.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'verified@example.test',
        subject: 'Captivia',
      }),
    );
  });
  it('respecte le refus du repli e-mail', async () => {
    const { service, mail, push } = setup('push', false);
    push.deliver.mockResolvedValue({ sent: 0, failed: 0, removed: 0 });
    await service.sendPending('n', now);
    expect(mail.send).not.toHaveBeenCalled();
  });
  it('un e-mail simulé ne valide pas la confirmation', async () => {
    const { service, mail, deleteMany, updateMany } = setup(
      'email',
      true,
      true,
    );
    await service.sendPending('n', now);
    expect(mail.send).not.toHaveBeenCalled();
    expect(deleteMany).not.toHaveBeenCalled();
    expect(updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ attempts: { increment: 1 } }),
      }),
    );
  });
});
