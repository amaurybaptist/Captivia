import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  MAX_PUSH_SUBSCRIPTIONS_PER_USER,
  NotificationsService,
} from './notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { PushDispatcher } from './push-dispatcher';
import * as webPush from 'web-push';

describe('NotificationsService', () => {
  let service: NotificationsService;

  const mockUserId = 'user-id-123';
  const mockSubscription = {
    id: 'sub-id-456',
    userId: mockUserId,
    endpoint: 'https://fcm.googleapis.com/fcm/send/endpoint',
    keys: {
      p256dh: 'test-key',
      auth: 'test-auth',
    },
    createdAt: new Date(),
  };

  const mockPreferences = {
    id: 'pref-id-789',
    userId: mockUserId,
    types: {
      nourrissage: true,
      nettoyage: true,
      uvb: true,
      sante: true,
    },
    schedule: {
      start: '08:00',
      end: '22:00',
    },
    snooze: 15,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockPrismaService = {
    pushSubscription: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
    },
    notificationPreference: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    // Verrou User (SELECT … FOR UPDATE) + transaction interactive : le callback reçoit le mock.
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };

  const mockPushSender = { deliver: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
        { provide: PushDispatcher, useValue: mockPushSender },
      ],
    }).compile();

    service = module.get<NotificationsService>(NotificationsService);

    jest.clearAllMocks();
    mockPrismaService.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);
    mockPrismaService.pushSubscription.findMany.mockResolvedValue([]);
    mockPrismaService.$transaction.mockImplementation(
      (fn: (tx: typeof mockPrismaService) => unknown) => fn(mockPrismaService),
    );
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getCapabilities', () => {
    const saved = { ...process.env };
    afterEach(() => {
      process.env = { ...saved };
    });

    it('accepte des clés VAPID collées avec un retour à la ligne, comme le reste du push', () => {
      const keys = webPush.generateVAPIDKeys();
      process.env.VAPID_PUBLIC_KEY = `${keys.publicKey}\n`;
      process.env.VAPID_PRIVATE_KEY = ` ${keys.privateKey}\n`;
      expect(service.getCapabilities()).toMatchObject({
        push: true,
        publicKey: keys.publicKey,
      });
    });

    it('annonce le push éteint sans clés, ou avec une paire dépareillée', () => {
      delete process.env.VAPID_PUBLIC_KEY;
      delete process.env.VAPID_PRIVATE_KEY;
      const off = { push: false, publicKey: null };
      expect(service.getCapabilities()).toMatchObject(off);

      process.env.VAPID_PUBLIC_KEY = webPush.generateVAPIDKeys().publicKey;
      process.env.VAPID_PRIVATE_KEY = webPush.generateVAPIDKeys().privateKey;
      expect(service.getCapabilities()).toMatchObject(off);
    });
  });

  describe('subscribeToPush', () => {
    const subscriptionData = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/endpoint',
      keys: {
        p256dh: 'test-key',
        auth: 'test-auth',
      },
    };

    it('should create a new push subscription', async () => {
      mockPrismaService.pushSubscription.findUnique.mockResolvedValue(null);
      mockPrismaService.pushSubscription.create.mockResolvedValue(
        mockSubscription,
      );

      const result = await service.subscribeToPush(
        mockUserId,
        subscriptionData,
      );

      expect(result).toEqual(mockSubscription);
      expect(mockPrismaService.pushSubscription.create).toHaveBeenCalledWith({
        data: {
          userId: mockUserId,
          endpoint: subscriptionData.endpoint,
          keys: subscriptionData.keys,
        },
      });
    });

    it('should update the keys of the owner own subscription', async () => {
      mockPrismaService.pushSubscription.findUnique.mockResolvedValue(
        mockSubscription,
      );
      mockPrismaService.pushSubscription.update.mockResolvedValue(
        mockSubscription,
      );

      await service.subscribeToPush(mockUserId, subscriptionData);

      expect(mockPrismaService.pushSubscription.update).toHaveBeenCalledWith({
        where: { id: mockSubscription.id },
        data: { keys: subscriptionData.keys },
      });
      expect(mockPrismaService.pushSubscription.create).not.toHaveBeenCalled();
    });

    it('should refuse (403) an endpoint that belongs to another user', async () => {
      mockPrismaService.pushSubscription.findUnique.mockResolvedValue({
        ...mockSubscription,
        userId: 'someone-else',
      });

      await expect(
        service.subscribeToPush(mockUserId, subscriptionData),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrismaService.pushSubscription.update).not.toHaveBeenCalled();
      expect(mockPrismaService.pushSubscription.create).not.toHaveBeenCalled();
    });

    it('should refuse (403) when a concurrent creation by another user wins', async () => {
      mockPrismaService.pushSubscription.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ ...mockSubscription, userId: 'someone-else' });
      mockPrismaService.pushSubscription.create.mockRejectedValue({
        code: 'P2002',
      });

      await expect(
        service.subscribeToPush(mockUserId, subscriptionData),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrismaService.pushSubscription.update).not.toHaveBeenCalled();
    });

    it.each([
      'https://127.0.0.1:8443/internal',
      'https://169.254.169.254/latest/meta-data',
      'https://push.example.com/endpoint',
      'https://fcm.googleapis.com:8443/fcm/send/x',
      'http://fcm.googleapis.com/fcm/send/x',
    ])(
      'refuses (400) a non-allowed push endpoint, without touching the DB: %s',
      async (endpoint) => {
        await expect(
          service.subscribeToPush(mockUserId, {
            ...subscriptionData,
            endpoint,
          }),
        ).rejects.toThrow(BadRequestException);
        expect(mockPrismaService.$transaction).not.toHaveBeenCalled();
        expect(
          mockPrismaService.pushSubscription.create,
        ).not.toHaveBeenCalled();
      },
    );

    it(`caps subscriptions at ${MAX_PUSH_SUBSCRIPTIONS_PER_USER} per user: the oldest are replaced`, async () => {
      mockPrismaService.pushSubscription.findUnique.mockResolvedValue(null);
      mockPrismaService.pushSubscription.findMany.mockResolvedValue(
        Array.from({ length: MAX_PUSH_SUBSCRIPTIONS_PER_USER + 1 }, (_, i) => ({
          id: `old-${i}`,
        })),
      );
      mockPrismaService.pushSubscription.create.mockResolvedValue(
        mockSubscription,
      );

      await service.subscribeToPush(mockUserId, subscriptionData);

      expect(mockPrismaService.$queryRaw).toHaveBeenCalled(); // verrou User
      expect(
        mockPrismaService.pushSubscription.deleteMany,
      ).toHaveBeenCalledWith({
        where: { id: { in: ['old-0', 'old-1'] } },
      });
      expect(mockPrismaService.pushSubscription.create).toHaveBeenCalled();
    });
  });

  describe('unsubscribeFromPush', () => {
    it('should delete subscription if found', async () => {
      mockPrismaService.pushSubscription.findFirst.mockResolvedValue(
        mockSubscription,
      );
      mockPrismaService.pushSubscription.delete.mockResolvedValue(
        mockSubscription,
      );

      const result = await service.unsubscribeFromPush(
        mockUserId,
        mockSubscription.endpoint,
      );

      expect(result).toEqual({ success: true });
      expect(mockPrismaService.pushSubscription.delete).toHaveBeenCalledWith({
        where: { id: mockSubscription.id },
      });
    });

    it('should return success even if subscription not found', async () => {
      mockPrismaService.pushSubscription.findFirst.mockResolvedValue(null);

      const result = await service.unsubscribeFromPush(
        mockUserId,
        'invalid-endpoint',
      );

      expect(result).toEqual({ success: true });
      expect(mockPrismaService.pushSubscription.delete).not.toHaveBeenCalled();
    });
  });

  describe('getUserSubscriptions', () => {
    it('should return all user subscriptions', async () => {
      const subscriptions = [mockSubscription];
      mockPrismaService.pushSubscription.findMany.mockResolvedValue(
        subscriptions,
      );

      const result = await service.getUserSubscriptions(mockUserId);

      expect(result).toEqual(subscriptions);
      expect(mockPrismaService.pushSubscription.findMany).toHaveBeenCalledWith({
        where: { userId: mockUserId },
      });
    });
  });

  describe('sendNotification', () => {
    it('delegates to the push sender and only reports whether one send succeeded (no oracle)', async () => {
      mockPushSender.deliver.mockResolvedValue({
        sent: 2,
        failed: 1,
        removed: 1,
      });
      const payload = { title: 'Test Notification', body: 'Test message' };

      const result = await service.sendNotification(mockUserId, payload);

      expect(mockPushSender.deliver).toHaveBeenCalledWith(mockUserId, payload);
      expect(result).toEqual({ sent: true });
    });

    it('hides failures and purges behind a single false', async () => {
      mockPushSender.deliver.mockResolvedValue({
        sent: 0,
        failed: 3,
        removed: 2,
      });
      const result = await service.sendNotification(mockUserId, {
        title: 'T',
        body: 'B',
      });
      expect(result).toEqual({ sent: false });
    });

    it('reports nothing sent when push is disabled', async () => {
      mockPushSender.deliver.mockResolvedValue({
        sent: 0,
        failed: 0,
        removed: 0,
      });

      const result = await service.sendNotification(mockUserId, {
        title: 'T',
        body: 'B',
      });

      expect(result).toEqual({ sent: false });
    });
  });

  describe('getNotificationPreferences', () => {
    it('should return existing preferences', async () => {
      mockPrismaService.notificationPreference.findUnique.mockResolvedValue(
        mockPreferences,
      );

      const result = await service.getNotificationPreferences(mockUserId);

      expect(result).toEqual(mockPreferences);
    });

    it('should create default preferences if none exist', async () => {
      mockPrismaService.notificationPreference.findUnique.mockResolvedValue(
        null,
      );
      mockPrismaService.notificationPreference.create.mockResolvedValue(
        mockPreferences,
      );

      const result = await service.getNotificationPreferences(mockUserId);

      expect(result).toEqual(mockPreferences);
      expect(
        mockPrismaService.notificationPreference.create,
      ).toHaveBeenCalledWith({
        data: {
          userId: mockUserId,
          // Aucun rappel générique imposé (pas d'« UVB » quotidien chez un chat).
          types: {},
          schedule: {
            start: '08:00',
            end: '22:00',
          },
          snooze: 15,
          deliveryChannel: 'push',
        },
      });
    });
  });

  describe('updateNotificationPreferences', () => {
    it('should update preferences', async () => {
      mockPrismaService.notificationPreference.findUnique.mockResolvedValue(
        mockPreferences,
      );
      mockPrismaService.notificationPreference.update.mockResolvedValue({
        ...mockPreferences,
        snooze: 30,
      });

      const updateData = { snooze: 30 };

      const result = await service.updateNotificationPreferences(
        mockUserId,
        updateData,
      );

      expect(result.snooze).toEqual(30);
      expect(
        mockPrismaService.notificationPreference.update,
      ).toHaveBeenCalledWith({
        where: { id: mockPreferences.id },
        data: updateData,
      });
    });

    it.each([
      ['null (NaN sérialisé)', null],
      ['NaN', Number.NaN],
      ['décimal', 7.5],
    ])(
      "snooze %s : jamais écrit en base (pas d'erreur 500)",
      async (_label, snooze) => {
        mockPrismaService.notificationPreference.findUnique.mockResolvedValue(
          mockPreferences,
        );
        mockPrismaService.notificationPreference.update.mockResolvedValue(
          mockPreferences,
        );

        await service.updateNotificationPreferences(mockUserId, {
          snooze: snooze as number,
        });

        expect(
          mockPrismaService.notificationPreference.update,
        ).toHaveBeenCalledWith({
          where: { id: mockPreferences.id },
          data: {},
        });
      },
    );

    it('should create preferences if not exist before updating', async () => {
      mockPrismaService.notificationPreference.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(mockPreferences);
      mockPrismaService.notificationPreference.create.mockResolvedValue(
        mockPreferences,
      );
      mockPrismaService.notificationPreference.update.mockResolvedValue(
        mockPreferences,
      );

      await service.updateNotificationPreferences(mockUserId, { snooze: 20 });

      expect(
        mockPrismaService.notificationPreference.create,
      ).toHaveBeenCalled();
    });
  });

  describe('checkIfShouldNotify', () => {
    it('should return true if type is enabled and within time window', async () => {
      // Mock time to be 10:00
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-02-01T10:00:00'));

      mockPrismaService.notificationPreference.findUnique.mockResolvedValue(
        mockPreferences,
      );

      const result = await service.checkIfShouldNotify(
        mockUserId,
        'nourrissage',
      );

      expect(result).toBe(true);

      jest.useRealTimers();
    });

    it('should return false if type is disabled', async () => {
      mockPrismaService.notificationPreference.findUnique.mockResolvedValue({
        ...mockPreferences,
        types: {
          nourrissage: false,
        },
      });

      const result = await service.checkIfShouldNotify(
        mockUserId,
        'nourrissage',
      );

      expect(result).toBe(false);
    });

    it('should return false if outside time window (before start)', async () => {
      // Mock time to be 07:00 (before 08:00 start)
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-02-01T07:00:00'));

      mockPrismaService.notificationPreference.findUnique.mockResolvedValue(
        mockPreferences,
      );

      const result = await service.checkIfShouldNotify(
        mockUserId,
        'nourrissage',
      );

      expect(result).toBe(false);

      jest.useRealTimers();
    });

    it('should not throw when schedule or types are null (no time restriction)', async () => {
      mockPrismaService.notificationPreference.findUnique.mockResolvedValue({
        ...mockPreferences,
        schedule: null,
      });
      await expect(
        service.checkIfShouldNotify(mockUserId, 'nourrissage'),
      ).resolves.toBe(true);

      mockPrismaService.notificationPreference.findUnique.mockResolvedValue({
        ...mockPreferences,
        types: null,
      });
      await expect(
        service.checkIfShouldNotify(mockUserId, 'nourrissage'),
      ).resolves.toBe(false);
    });

    it('should return false if outside time window (after end)', async () => {
      // Mock time to be 23:00 (after 22:00 end)
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-02-01T23:00:00'));

      mockPrismaService.notificationPreference.findUnique.mockResolvedValue(
        mockPreferences,
      );

      const result = await service.checkIfShouldNotify(
        mockUserId,
        'nourrissage',
      );

      expect(result).toBe(false);

      jest.useRealTimers();
    });
  });
});
