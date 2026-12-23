import type { PrismaService } from '../prisma/prisma.service';
import { guestExpiryText } from './guest-expiry-labels';
import { GuestExpiryNoticeService } from './guest-expiry-notice.service';
import type { PushDispatcher } from './push-dispatcher';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = new Date('2026-12-22T18:23:00.000Z');
const END = new Date('2026-12-22T18:00:00.000Z').getTime();

interface Where {
  lastActiveAt: { gte: Date; lt: Date };
}

function setup(locked = true) {
  const windows: Where['lastActiveAt'][] = [];
  const guests = [
    {
      id: 'g1',
      locale: 'de',
      animals: [{ id: 'a1', name: 'Kaa' }],
    },
  ];
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ locked }]),
    user: {
      findMany: jest.fn(({ where }: { where: Where }) => {
        windows.push(where.lastActiveAt);
        return Promise.resolve(windows.length === 1 ? guests : []);
      }),
    },
  };
  const deliver = jest
    .fn()
    .mockResolvedValue({ sent: 1, failed: 0, removed: 0 });
  const service = new GuestExpiryNoticeService(
    {
      $transaction: (run: (client: typeof tx) => unknown) => run(tx),
    } as unknown as PrismaService,
    { deliver } as unknown as PushDispatcher,
  );
  return { service, windows, deliver, tx };
}

describe('Alerte avant l’effacement d’un carnet sans compte', () => {
  it('regarde une heure de dernières visites pour 14 jours, puis pour 2 jours', async () => {
    const { service, windows } = setup();
    await service.runOnce(NOW, 90);
    expect(windows).toEqual(
      [76, 88].map((days) => ({
        gte: new Date(END - HOUR - days * DAY),
        lt: new Date(END - days * DAY),
      })),
    );
  });

  it('écrit dans la langue de l’invité et mène à son animal', async () => {
    const { service, deliver } = setup();
    expect(await service.runOnce(NOW, 90)).toBe(1);
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(deliver).toHaveBeenCalledWith('g1', {
      title: 'Kaa: Das Heft wird in 14 Tagen gelöscht',
      body: expect.stringContaining('kostenlosen Konto') as string,
      data: { type: 'guest_expiry', animalId: 'a1', locale: 'de' },
      ttlSeconds: 7 * 24 * 3600,
    });
  });

  it('ne repasse pas sur une heure déjà traitée et rattrape celles manquées', async () => {
    const { service, windows } = setup();
    await service.runOnce(NOW, 90);
    await service.runOnce(new Date(NOW.getTime() + 10 * 60 * 1000), 90);
    expect(windows).toHaveLength(2);

    await service.runOnce(new Date(NOW.getTime() + 3 * HOUR), 90);
    expect(windows[2].gte).toEqual(windows[0].lt);
    expect(windows[2].lt.getTime() - windows[2].gte.getTime()).toBe(3 * HOUR);

    // Au-delà d'un jour d'arrêt, le rattrapage est borné.
    await service.runOnce(new Date(NOW.getTime() + 5 * DAY), 90);
    expect(windows[4].lt.getTime() - windows[4].gte.getTime()).toBe(DAY);
  });

  it('un passage en échec est repris au suivant', async () => {
    const { service, windows, tx } = setup();
    await service.runOnce(NOW, 90);
    tx.$queryRaw.mockRejectedValueOnce(new Error('base injoignable'));
    const next = new Date(NOW.getTime() + HOUR);
    await expect(service.runOnce(next, 90)).rejects.toThrow();
    await service.runOnce(new Date(NOW.getTime() + 2 * HOUR), 90);
    expect(windows[2].gte).toEqual(windows[0].lt);
  });

  it('n’envoie rien si une autre instance travaille', async () => {
    const { service, windows, deliver } = setup(false);
    expect(await service.runOnce(NOW, 90)).toBe(0);
    expect(windows).toHaveLength(0);
    expect(deliver).not.toHaveBeenCalled();
  });

  it('une conservation très courte n’annonce pas l’effacement dès la création', async () => {
    const { service, windows } = setup();
    await service.runOnce(NOW, 20);
    expect(windows.map((w) => (END - w.lt.getTime()) / DAY)).toEqual([18]);
  });

  it('un envoi en échec n’arrête pas les autres', async () => {
    const { service, deliver } = setup();
    deliver.mockRejectedValueOnce(new Error('service push'));
    await expect(service.runOnce(NOW, 90)).resolves.toBe(0);
  });

  it('langue inconnue : français', () => {
    expect(guestExpiryText('xx', 'Kaa', 2).title).toBe(
      'Kaa : son carnet sera effacé dans 2 jours',
    );
  });
});
