import { Logger } from '@nestjs/common';
import type { PrismaService } from '../../prisma/prisma.service';
import type { CommunityAccessService } from '../community-access.service';
import { CommunityMediaService } from './community-media.service';
import type { MediaStorage } from './media-storage';

const SINCE = new Date('2026-09-26T00:00:00.000Z');

interface Post {
  id: string;
  status: string;
  hiddenAt: Date | null;
}

/** Une image par publication ; `restored` : publications rétablies depuis `SINCE`. */
function setup(posts: Post[], restored: string[]) {
  const moves: string[] = [];
  const storage = {
    driver: 's3',
    hide: jest.fn((key: string) => Promise.resolve(moves.push(`hide ${key}`))),
    publish: jest.fn((key: string) =>
      Promise.resolve(moves.push(`publish ${key}`)),
    ),
  };
  const prisma = {
    communityPost: {
      findMany: jest.fn(
        ({
          where,
        }: {
          where: { status: string | { not: string }; id?: { in: string[] } };
        }) =>
          Promise.resolve(
            posts.filter((p) =>
              where.status === 'VISIBLE'
                ? p.status === 'VISIBLE' && where.id?.in.includes(p.id)
                : p.status !== 'VISIBLE' && p.hiddenAt! >= SINCE,
            ),
          ),
      ),
    },
    communityModerationAction: {
      findMany: jest
        .fn()
        .mockResolvedValue(restored.map((targetId) => ({ targetId }))),
    },
    communityMedia: {
      findMany: jest.fn(({ where }: { where: { postId: string } }) =>
        Promise.resolve([{ key: where.postId }]),
      ),
    },
  };
  const service = new CommunityMediaService(
    prisma as unknown as PrismaService,
    {} as CommunityAccessService,
    storage as unknown as MediaStorage,
  );
  return { service, storage, prisma, moves };
}

describe('CommunityMediaService.reconcile', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('retire de nouveau les images masquées, remet celles des publications rétablies', async () => {
    const { service, prisma, moves } = setup(
      [
        { id: 'masquee', status: 'HIDDEN_AUTO', hiddenAt: SINCE },
        { id: 'retablie', status: 'VISIBLE', hiddenAt: null },
        { id: 'jamais-masquee', status: 'VISIBLE', hiddenAt: null },
      ],
      ['retablie', 'masquee'],
    );
    await service.reconcile(SINCE);
    expect(moves).toEqual(['hide masquee', 'publish retablie']);
    expect(prisma.communityModerationAction.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          action: 'RESTORE',
          targetType: 'POST',
          createdAt: { gte: SINCE },
        },
      }),
    );
  });

  it('une panne du stockage n’arrête pas les suivantes', async () => {
    const { service, storage, moves } = setup(
      [
        { id: 'a', status: 'VISIBLE', hiddenAt: null },
        { id: 'b', status: 'VISIBLE', hiddenAt: null },
      ],
      ['a', 'b'],
    );
    storage.publish.mockRejectedValueOnce(new Error('R2 indisponible'));
    await service.reconcile(SINCE);
    expect(moves).toEqual(['publish b']);
  });
});
