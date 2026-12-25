import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CommunityAccessService } from './community-access.service';
import { CommunityActivityService } from './community-activity.service';
import { CommunityTopicsService } from './community-topics.service';
import {
  CommunityErrorCode,
  FOLLOWS_PER_HOUR,
  SUGGESTED_MEMBERS_MAX,
  SUGGESTION_WINDOW_DAYS,
} from './community.constants';
import { badRequest } from './community.errors';
import {
  afterCursor,
  decodeCursor,
  decodeKeyCursor,
  encodeKeyCursor,
  paginate,
} from './cursor';
import { handleKey } from './handle';
import { CommunityMediaService } from './media/community-media.service';
import { literal } from './text-filters';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export interface MemberView {
  handle: string;
  avatarUrl: string | null;
  bio: string | null;
  followedByMe: boolean;
}

interface PageQuery {
  cursor?: string;
  limit: number;
}

/**
 * Suivi entre membres, propositions et recherche de membres. Les listes d'abonnés et d'abonnements
 * ne sont lues que par le membre concerné ; les autres n'en voient que le nombre.
 */
@Injectable()
export class CommunitySocialService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CommunityAccessService,
    private readonly activity: CommunityActivityService,
    private readonly media: CommunityMediaService,
    private readonly topics: CommunityTopicsService,
  ) {}

  /** Suivre un membre : idempotent, permis pendant une suspension (rien n'est publié). */
  async follow(userId: string, handle: string): Promise<{ following: true }> {
    await this.access.requireMember(userId);
    const followedId = await this.access.resolveVisibleHandle(userId, handle);
    if (followedId === userId) {
      throw badRequest(
        CommunityErrorCode.CANNOT_FOLLOW_SELF,
        'You cannot follow yourself.',
      );
    }
    const created = await this.prisma.$transaction(
      async (tx) => {
        await this.access.lockVisiblePair(tx, userId, followedId);
        const already = await tx.communityFollow.count({
          where: { followerId: userId, followedId },
        });
        if (already) return false;
        await this.access.consumeRate(
          tx,
          userId,
          'follows',
          FOLLOWS_PER_HOUR,
          HOUR_MS,
        );
        await tx.communityFollow.create({
          data: { followerId: userId, followedId },
        });
        return true;
      },
      { maxWait: 15_000, timeout: 20_000 },
    );
    if (created) await this.activity.followed(followedId, userId);
    return { following: true };
  }

  async unfollow(
    userId: string,
    handle: string,
  ): Promise<{ following: false }> {
    await this.access.loadActor(userId);
    const followedId = await this.access.resolveVisibleHandle(userId, handle);
    await this.breakFollow(userId, followedId);
    return { following: false };
  }

  /** Retirer un abonné, sans le bloquer ; il n'en est pas averti. */
  async removeFollower(userId: string, handle: string): Promise<void> {
    await this.access.loadActor(userId);
    const followerId = await this.access.resolveVisibleHandle(userId, handle);
    await this.breakFollow(followerId, userId);
  }

  private async breakFollow(
    followerId: string,
    followedId: string,
  ): Promise<void> {
    const { count } = await this.prisma.communityFollow.deleteMany({
      where: { followerId, followedId },
    });
    if (count > 0) await this.activity.unfollowed(followedId, followerId);
  }

  /** Mes abonnés ou mes abonnements, le plus récent d'abord. */
  async listFollows(
    userId: string,
    side: 'followers' | 'following',
    q: PageQuery,
  ) {
    await this.access.loadActor(userId);
    const other = side === 'followers' ? 'follower' : 'followed';
    const rows = await this.prisma.communityFollow.findMany({
      where: {
        AND: [
          side === 'followers'
            ? { followedId: userId }
            : { followerId: userId },
          { [other]: this.access.visibleAuthor(userId) },
          afterCursor(decodeCursor(q.cursor)),
        ],
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: q.limit + 1,
      select: { id: true, createdAt: true, followerId: true, followedId: true },
    });
    const page = paginate(rows, q.limit);
    return {
      items: await this.members(
        userId,
        page.items.map((r) => r[`${other}Id`]),
      ),
      nextCursor: page.nextCursor,
    };
  }

  /** Membres dont le pseudo contient le texte cherché, par ordre alphabétique. */
  async searchMembers(userId: string, q: PageQuery & { q: string }) {
    await this.access.loadActor(userId);
    const term = handleKey(q.q);
    const after = decodeKeyCursor(q.cursor);
    if (!term) return { items: [], nextCursor: null };
    const rows = await this.prisma.communityProfile.findMany({
      where: {
        handleKey: {
          contains: literal(term),
          ...(after ? { gt: after } : {}),
        },
        user: this.access.visibleAuthor(userId),
      },
      orderBy: { handleKey: 'asc' },
      take: q.limit + 1,
      select: { userId: true, handleKey: true },
    });
    const page = rows.slice(0, q.limit);
    return {
      items: await this.members(
        userId,
        page.map((r) => r.userId),
      ),
      nextCursor:
        rows.length > q.limit
          ? encodeKeyCursor(page[page.length - 1].handleKey)
          : null,
    };
  }

  /**
   * De quoi remplir un fil vide : membres qui ont publié ces 30 derniers jours, du plus récent au
   * plus ancien, puis thèmes. La date est le seul critère : ni popularité, ni profil publicitaire.
   */
  async suggestions(userId: string) {
    await this.access.loadActor(userId);
    const now = new Date();
    const recent = await this.prisma.communityPost.groupBy({
      by: ['authorId'],
      where: {
        status: 'VISIBLE',
        createdAt: {
          gt: new Date(now.getTime() - SUGGESTION_WINDOW_DAYS * DAY_MS),
        },
        authorId: { not: userId },
        author: {
          AND: [
            this.access.visibleAuthor(userId),
            { communityFollowers: { none: { followerId: userId } } },
            {
              OR: [
                { communitySuspendedUntil: null },
                { communitySuspendedUntil: { lte: now } },
              ],
            },
          ],
        },
      },
      _max: { createdAt: true },
      orderBy: { _max: { createdAt: 'desc' } },
      take: SUGGESTED_MEMBERS_MAX,
    });
    const [members, topics] = await Promise.all([
      this.members(
        userId,
        recent.map((r) => r.authorId),
      ),
      this.topics.suggestions(userId),
    ]);
    return { members, topics };
  }

  /** Cartes des membres, dans l'ordre donné, en deux requêtes. */
  private async members(
    viewerId: string,
    ids: string[],
  ): Promise<MemberView[]> {
    if (ids.length === 0) return [];
    const [profiles, followed] = await Promise.all([
      this.prisma.communityProfile.findMany({
        where: { userId: { in: ids } },
        select: {
          userId: true,
          handle: true,
          bio: true,
          avatar: { select: { key: true } },
        } satisfies Prisma.CommunityProfileSelect,
      }),
      this.prisma.communityFollow.findMany({
        where: { followerId: viewerId, followedId: { in: ids } },
        select: { followedId: true },
      }),
    ]);
    const byId = new Map(profiles.map((p) => [p.userId, p]));
    const mine = new Set(followed.map((f) => f.followedId));
    return ids.flatMap((id) => {
      const p = byId.get(id);
      return p
        ? [
            {
              handle: p.handle,
              avatarUrl: p.avatar ? this.media.url(p.avatar.key) : null,
              bio: p.bio,
              followedByMe: mine.has(id),
            },
          ]
        : [];
    });
  }
}
