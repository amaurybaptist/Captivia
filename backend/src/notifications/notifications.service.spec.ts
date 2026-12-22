import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  MAX_PUSH_SUBSCRIPTIONS_PER_USER,
  NotificationsService,
  stampTypeSchedules,
} from './notifications.service';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { PushDispatcher } from './push-dispatcher';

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
    typeSchedules: null,
    schedule: {},
    deliveryChannel: 'push',
    snooze: 15,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockPrismaService = {
    user: { findUniqueOrThrow: jest.fn(), update: jest.fn() },
    deviceToken: { findMany: jest.fn() },
    pushSubscription: {
      count: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
    },
    notificationPreference: {
      upsert: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    // Déplacement des événements au changement de fuseau : éprouvé en base (care-status.e2e).
    notificationEvent: { findMany: jest.fn().mockResolvedValue([]) },
    medication: { findMany: jest.fn().mockResolvedValue([]) },
    // Verrou User (SELECT … FOR UPDATE) + transaction interactive : le callback reçoit le mock.
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };

  const mockPushSender = {
    deliver: jest.fn(),
    webPublicKey: 'public-key' as string | null,
    nativeEnabled: false,
  };
  const mockMail = { sendCareReminder: jest.fn(), simulated: false };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
        { provide: PushDispatcher, useValue: mockPushSender },
        { provide: MailService, useValue: mockMail },
      ],
    }).compile();

    service = module.get<NotificationsService>(NotificationsService);

    jest.clearAllMocks();
    mockPrismaService.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);
    mockPrismaService.pushSubscription.findMany.mockResolvedValue([]);
    mockPrismaService.$transaction.mockImplementation(
      (fn: (tx: typeof mockPrismaService) => unknown) => fn(mockPrismaService),
    );
    mockPushSender.webPublicKey = 'public-key';
    mockPushSender.nativeEnabled = false;
    mockMail.simulated = false;
    mockMail.sendCareReminder.mockResolvedValue({
      sent: true,
      simulated: false,
      attempts: 1,
    });
    mockPrismaService.pushSubscription.count.mockResolvedValue(0);
    mockPrismaService.deviceToken.findMany.mockResolvedValue([]);
    mockPrismaService.notificationPreference.upsert.mockResolvedValue(
      mockPreferences,
    );
    mockPrismaService.notificationPreference.update.mockImplementation(
      ({ data }: { data: object }) =>
        Promise.resolve({ ...mockPreferences, ...data }),
    );
    account();
  });

  /** Compte lu par le service : adresse vérifiée par défaut. */
  const account = (over: Record<string, unknown> = {}) =>
    mockPrismaService.user.findUniqueOrThrow.mockResolvedValue({
      email: 'a@example.test',
      emailVerifiedAt: new Date(),
      locale: 'fr',
      timezone: 'Europe/Paris',
      notificationPreferences: [],
      ...over,
    });

  it('should be defined', () => {
    expect(service).toBeDefined();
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

  describe('sendTestNotification', () => {
    const delivered = (sent: number) =>
      mockPushSender.deliver.mockResolvedValue({
        sent,
        failed: 3,
        removed: 2,
      });

    it('push reçu : aucun e-mail ; seuls des booléens sortent (aucun oracle)', async () => {
      delivered(2);
      await expect(service.sendTestNotification(mockUserId)).resolves.toEqual({
        sent: true,
        push: true,
        email: false,
      });
      expect(mockMail.sendCareReminder).not.toHaveBeenCalled();
    });

    it('aucun appareil : e-mail de repli vers l’adresse vérifiée, comme un vrai rappel', async () => {
      delivered(0);
      await expect(service.sendTestNotification(mockUserId)).resolves.toEqual({
        sent: true,
        push: false,
        email: true,
      });
    });

    it.each([
      ['adresse non vérifiée', { emailVerifiedAt: null }],
      ['compte sans adresse', { email: null, emailVerifiedAt: null }],
      [
        'repli refusé',
        {
          notificationPreferences: [
            { deliveryChannel: 'push', schedule: { emailFallback: false } },
          ],
        },
      ],
    ])('%s : aucun e-mail', async (_label, over) => {
      account(over);
      delivered(0);
      await expect(service.sendTestNotification(mockUserId)).resolves.toEqual({
        sent: false,
        push: false,
        email: false,
      });
      expect(mockMail.sendCareReminder).not.toHaveBeenCalled();
    });
  });

  describe('getReachability', () => {
    const reachable = async () =>
      (await service.getReachability(mockUserId)).reachable;

    it('vrai dès qu’un canal peut porter un rappel, faux sinon', async () => {
      account({ emailVerifiedAt: null });
      await expect(reachable()).resolves.toBe(false);

      mockPrismaService.pushSubscription.count.mockResolvedValue(1);
      await expect(reachable()).resolves.toBe(true);
      mockPushSender.webPublicKey = null; // push non configuré sur ce serveur
      await expect(reachable()).resolves.toBe(false);

      account(); // adresse vérifiée : repli par e-mail
      await expect(reachable()).resolves.toBe(true);
      mockMail.simulated = true; // aucun serveur d'envoi
      await expect(reachable()).resolves.toBe(false);
    });

    it('téléphone : joignable par ses rappels programmés, même sans push natif', async () => {
      account({ email: null, emailVerifiedAt: null });
      const until = new Date(Date.now() + 86_400_000);
      mockPrismaService.deviceToken.findMany.mockResolvedValue([
        { localRemindersUntil: null },
      ]);
      await expect(reachable()).resolves.toBe(false);
      mockPrismaService.deviceToken.findMany.mockResolvedValue([
        { localRemindersUntil: until },
      ]);
      await expect(service.getReachability(mockUserId)).resolves.toEqual({
        reachable: true,
        channel: 'push',
        effectiveChannel: 'push',
        browsers: 0,
        phones: 1,
        email: 'none',
        emailFallback: true,
      });
    });

    it('« e-mail » choisi mais adresse non vérifiée : le push prend le relais', async () => {
      account({
        emailVerifiedAt: null,
        notificationPreferences: [{ deliveryChannel: 'email', schedule: {} }],
      });
      await expect(service.getReachability(mockUserId)).resolves.toMatchObject({
        channel: 'email',
        effectiveChannel: 'push',
        email: 'unverified',
      });
    });
  });

  describe('getNotificationPreferences', () => {
    it('réglages par défaut : aucun sujet imposé, aucune heure calme supposée', async () => {
      await service.getNotificationPreferences(mockUserId);
      expect(
        mockPrismaService.notificationPreference.upsert,
      ).toHaveBeenCalledWith({
        where: { userId: mockUserId },
        update: {},
        create: {
          userId: mockUserId,
          types: {},
          schedule: {},
          snooze: 15,
          deliveryChannel: 'push',
        },
      });
    });

    it('le fuseau est celui du compte ; l’ancienne plage imposée n’apparaît pas', async () => {
      account({ timezone: 'America/New_York' });
      mockPrismaService.notificationPreference.upsert.mockResolvedValue({
        ...mockPreferences,
        timeZone: 'Asia/Tokyo',
        schedule: { start: '08:00', end: '22:00' },
        typeSchedules: {
          Bain: { time: '18:00', recurrence: 'daily', since: 'x' },
        },
      });
      const prefs = await service.getNotificationPreferences(mockUserId);
      expect(prefs).toMatchObject({
        timeZone: 'America/New_York',
        schedule: {},
        quietHours: null,
        medicationsAnytime: true,
        emailFallback: true,
        // Les dates posées par le serveur ne sortent pas.
        typeSchedules: { Bain: { time: '18:00', recurrence: 'daily' } },
      });
    });
  });

  describe('updateNotificationPreferences', () => {
    const written = () =>
      (
        mockPrismaService.notificationPreference.update.mock.calls[0] as [
          { data: Record<string, unknown> },
        ]
      )[0].data;

    it('n’écrit que ce qui est envoyé', async () => {
      const result = await service.updateNotificationPreferences(mockUserId, {
        snooze: 30,
      });
      expect(result.snooze).toBe(30);
      expect(written()).toEqual({ snooze: 30 });
    });

    it.each([
      ['null (NaN sérialisé)', null],
      ['NaN', Number.NaN],
      ['décimal', 7.5],
    ])(
      "snooze %s : jamais écrit en base (pas d'erreur 500)",
      async (_label, snooze) => {
        await service.updateNotificationPreferences(mockUserId, {
          snooze: snooze as number,
        });
        expect(written()).toEqual({});
      },
    );

    it('heures calmes : relues telles quelles, effacées par null, sans toucher au reste', async () => {
      const quietHours = { start: '22:00', end: '08:00' };
      const saved = await service.updateNotificationPreferences(mockUserId, {
        quietHours,
        emailFallback: false,
      });
      expect(saved).toMatchObject({ quietHours, emailFallback: false });

      mockPrismaService.notificationPreference.upsert.mockResolvedValue({
        ...mockPreferences,
        schedule: written().schedule,
      });
      mockPrismaService.notificationPreference.update.mockClear();
      const cleared = await service.updateNotificationPreferences(mockUserId, {
        quietHours: null,
      });
      expect(cleared).toMatchObject({ quietHours: null, emailFallback: false });
    });

    it('fuseau : écrit sur le compte ; inconnu : refusé sans rien écrire', async () => {
      await service.updateNotificationPreferences(mockUserId, {
        timeZone: 'Atlantic/Azores',
      });
      expect(mockPrismaService.user.update).toHaveBeenCalledWith({
        where: { id: mockUserId },
        data: { timezone: 'Atlantic/Azores' },
      });
      await expect(
        service.updateNotificationPreferences(mockUserId, {
          timeZone: 'Mars/Olympus',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockPrismaService.user.update).toHaveBeenCalledTimes(1);
    });

    it('sujet supprimé : son horaire part avec lui', async () => {
      mockPrismaService.notificationPreference.upsert.mockResolvedValue({
        ...mockPreferences,
        types: { Bain: true, Pesée: true },
        typeSchedules: { Bain: { time: '18:00' }, Pesée: { time: '09:00' } },
      });
      await service.updateNotificationPreferences(mockUserId, {
        types: { Bain: true },
      });
      expect(Object.keys(written().typeSchedules as object)).toEqual(['Bain']);
    });
  });

  describe('stampTypeSchedules', () => {
    const now = new Date('2026-10-10T12:00:00Z');
    const later = new Date('2026-10-12T12:00:00Z');
    const bain = { time: '18:00', recurrence: 'daily' };
    const stamp = (
      previous: Parameters<typeof stampTypeSchedules>[0],
      enabled: boolean,
      schedule: object,
      at: Date,
    ) =>
      stampTypeSchedules(
        previous,
        { types: { Bain: enabled }, typeSchedules: { Bain: schedule } },
        at,
        'Europe/Paris',
      );

    it('activation, puis enregistrement sans changement, puis nouvel horaire', () => {
      const first = stamp({ types: {}, typeSchedules: null }, true, bain, now);
      expect(first.Bain).toEqual({
        ...bain,
        startDate: '2026-10-10',
        since: now.toISOString(),
        changedAt: now.toISOString(),
      });
      const previous = { types: { Bain: true }, typeSchedules: first };
      expect(stamp(previous, true, bain, later)).toEqual(first);

      // Nouvel horaire : le point de départ et l'activation restent, le changement est daté.
      const moved = stamp(previous, true, { ...bain, time: '07:00' }, later);
      expect(moved.Bain).toMatchObject({
        startDate: '2026-10-10',
        since: now.toISOString(),
        changedAt: later.toISOString(),
      });
      // Coupé puis réactivé : nouvelle activation, pas de rappel antérieur.
      const off = stamp(previous, false, bain, later);
      const again = stamp(
        { types: { Bain: false }, typeSchedules: off },
        true,
        bain,
        later,
      );
      expect(again.Bain.since).toBe(later.toISOString());
    });
  });
});
