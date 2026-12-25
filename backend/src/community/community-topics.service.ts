import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SpeciesProfileService } from '../species/species-profile.service';
import { CommunityAccessService } from './community-access.service';
import {
  CommunityErrorCode,
  SUGGESTED_TOPICS_MAX,
  SUGGESTION_WINDOW_DAYS,
  TOPIC_FOLLOWS_MAX,
} from './community.constants';
import { conflict, notFound } from './community.errors';
import { topicSelect, topicView, type TopicView } from './community.presenter';

const DAY_MS = 24 * 60 * 60 * 1000;
const SEARCH_LIMIT = 10;

export interface TopicItem extends TopicView {
  followedByMe: boolean;
}

/** Thèmes : une espèce du catalogue, son fil et ses abonnés. */
@Injectable()
export class CommunityTopicsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CommunityAccessService,
    private readonly species: SpeciesProfileService,
  ) {}

  /** Page d'un thème. Les publications masquées ou bloquées n'entrent pas dans le compte. */
  async get(userId: string, speciesId: number) {
    await this.access.loadActor(userId);
    const species = await this.prisma.speciesProfile.findUnique({
      where: { speciesId },
      select: topicSelect,
    });
    if (!species) throw notFound();
    const [postCount, followerCount, mine] = await Promise.all([
      this.prisma.communityPost.count({
        where: { speciesId, ...this.visible(userId) },
      }),
      this.prisma.communityTopicFollow.count({ where: { speciesId } }),
      this.prisma.communityTopicFollow.count({ where: { speciesId, userId } }),
    ]);
    return {
      ...topicView(species),
      category: species.category,
      postCount,
      followerCount,
      followedByMe: mine > 0,
    };
  }

  /** Thèmes suivis, le plus récent d'abord. */
  async mine(userId: string): Promise<{ items: TopicItem[] }> {
    await this.access.loadActor(userId);
    const rows = await this.prisma.communityTopicFollow.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: { species: { select: topicSelect } },
    });
    return {
      items: rows.map((r) => ({ ...topicView(r.species), followedByMe: true })),
    };
  }

  /** Recherche du catalogue : pluriel, accents, autres langues et noms courants compris. */
  async search(userId: string, q: string): Promise<{ items: TopicItem[] }> {
    await this.access.loadActor(userId);
    const found = await this.species.searchFromProfile(q, SEARCH_LIMIT, 0);
    return {
      items: await this.items(
        userId,
        found.results.map((r) => r.key),
      ),
    };
  }

  /** Espèces des animaux du membre, puis thèmes des publications récentes ; jamais un thème suivi. */
  async suggestions(userId: string): Promise<TopicItem[]> {
    const [animals, recent] = await Promise.all([
      this.prisma.animal.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
        distinct: ['speciesId'],
        select: { speciesId: true },
      }),
      this.prisma.communityPost.groupBy({
        by: ['speciesId'],
        where: {
          speciesId: { not: null },
          createdAt: {
            gt: new Date(Date.now() - SUGGESTION_WINDOW_DAYS * DAY_MS),
          },
          ...this.visible(userId),
        },
        _max: { createdAt: true },
        orderBy: { _max: { createdAt: 'desc' } },
        take: SUGGESTED_TOPICS_MAX * 2,
      }),
    ]);
    const ids = [
      ...new Set([
        ...animals.map((a) => a.speciesId),
        ...recent.flatMap((r) => r.speciesId ?? []),
      ]),
    ];
    const items = await this.items(userId, ids);
    return items.filter((t) => !t.followedByMe).slice(0, SUGGESTED_TOPICS_MAX);
  }

  async follow(
    userId: string,
    speciesId: number,
  ): Promise<{ following: true }> {
    await this.access.requireMember(userId);
    const known = await this.prisma.speciesProfile.count({
      where: { speciesId },
    });
    if (!known) throw notFound();
    const others = await this.prisma.communityTopicFollow.count({
      where: { userId, speciesId: { not: speciesId } },
    });
    if (others >= TOPIC_FOLLOWS_MAX) {
      throw conflict(
        CommunityErrorCode.TOO_MANY_TOPICS,
        `You can follow up to ${TOPIC_FOLLOWS_MAX} topics.`,
      );
    }
    await this.prisma.communityTopicFollow.createMany({
      data: [{ userId, speciesId }],
      skipDuplicates: true,
    });
    return { following: true };
  }

  async unfollow(
    userId: string,
    speciesId: number,
  ): Promise<{ following: false }> {
    await this.access.loadActor(userId);
    await this.prisma.communityTopicFollow.deleteMany({
      where: { userId, speciesId },
    });
    return { following: false };
  }

  private visible(userId: string): Prisma.CommunityPostWhereInput {
    return { status: 'VISIBLE', author: this.access.visibleAuthor(userId) };
  }

  /** Thèmes dans l'ordre donné, en deux requêtes. */
  private async items(userId: string, ids: number[]): Promise<TopicItem[]> {
    if (ids.length === 0) return [];
    const [species, followed] = await Promise.all([
      this.prisma.speciesProfile.findMany({
        where: { speciesId: { in: ids } },
        select: topicSelect,
      }),
      this.prisma.communityTopicFollow.findMany({
        where: { userId, speciesId: { in: ids } },
        select: { speciesId: true },
      }),
    ]);
    const byId = new Map(species.map((s) => [s.speciesId, s]));
    const mine = new Set(followed.map((f) => f.speciesId));
    return ids.flatMap((id) => {
      const s = byId.get(id);
      return s ? [{ ...topicView(s), followedByMe: mine.has(id) }] : [];
    });
  }
}
