import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CommunityActivityService } from './community-activity.service';
import { closeOrphanReports } from './community-reports';
import { holdHandle } from './handle-hold';
import { CommunityMediaService } from './media/community-media.service';

/** Un autre membre, dans l'export : son pseudo seulement. */
const handleOf = {
  select: { communityProfile: { select: { handle: true } } },
} satisfies Prisma.UserDefaultArgs;

type Db = Prisma.TransactionClient | PrismaService;

/**
 * Données communautaires d'un compte au regard du RGPD : export (art. 15 et 20) et effacement
 * (art. 17), fichiers des images compris. Utilisé par AccountService (export et suppression du
 * compte) et par la désactivation du profil communautaire.
 *
 * Le journal de modération n'est pas effacé : il est conservé au titre de l'obligation de
 * motivation et de traitement des recours (DSA), sans lien vers le compte supprimé
 * (`subjectId` passe à NULL), puis purgé par le job de maintenance.
 */
@Injectable()
export class CommunityDataService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: CommunityMediaService,
  ) {}

  /** Clés des images du compte (à effacer après la suppression des lignes). */
  async mediaKeysOf(userId: string, db: Db = this.prisma): Promise<string[]> {
    const rows = await db.communityMedia.findMany({
      where: { ownerId: userId },
      select: { key: true },
    });
    return rows.map((r) => r.key);
  }

  /**
   * Supprime les lignes communautaires du compte (dans la transaction fournie). Les lignes
   * `CommunityMedia` restent, détachées, jusqu'à `purgeMedia` (suppression des fichiers).
   * `includeIncomingBlocks` : supprimer aussi les blocages posés par d'autres membres sur ce compte
   * (suppression du compte : oui ; simple départ de la communauté : non, ils appartiennent à leurs
   * auteurs). Même règle pour les signalements reçus : un départ ne fait pas disparaître ce que
   * d'autres ont signalé.
   * Le pseudo est réservé 60 jours (anti-usurpation) : à son titulaire après un départ, à
   * personne après la suppression du compte (`userId` passe à NULL avec le compte).
   */
  async deleteRows(
    db: Db,
    userId: string,
    includeIncomingBlocks: boolean,
  ): Promise<void> {
    await db.communityReaction.deleteMany({ where: { userId } });
    await db.communityReport.deleteMany({ where: { reporterId: userId } });
    await db.communityUserReport.deleteMany({ where: { reporterId: userId } });
    await db.communityMessageReport.deleteMany({
      where: { reporterId: userId },
    });
    await CommunityActivityService.deleteRows(db, userId);
    await db.communityBlock.deleteMany({
      where: includeIncomingBlocks
        ? { OR: [{ blockerId: userId }, { blockedId: userId }] }
        : { blockerId: userId },
    });
    await db.communityComment.deleteMany({ where: { authorId: userId } });
    await db.communityPost.deleteMany({ where: { authorId: userId } });
    await closeOrphanReports(db);
    if (includeIncomingBlocks) {
      // Le journal garde la décision, plus l'ancien pseudo d'un compte supprimé.
      await db.communityModerationAction.updateMany({
        where: {
          subjectId: userId,
          targetType: 'USER',
          action: { in: ['HIDE', 'RESTORE'] },
        },
        data: { targetId: 'deleted' },
      });
      // Copies de ses messages jointes à des signalements : effacées avec le compte.
      await db.communityMessageReport.deleteMany({
        where: { senderId: userId },
      });
    } else {
      await db.communityMessageReport.updateMany({
        where: { senderId: userId, status: 'OPEN' },
        data: { status: 'DISMISSED', resolvedAt: new Date() },
      });
      // Plus de profil à examiner : la file ne garde pas un membre parti.
      await db.communityUserReport.updateMany({
        where: { profileUserId: userId, status: 'OPEN' },
        data: { status: 'DISMISSED', resolvedAt: new Date() },
      });
    }
    const profile = await db.communityProfile.findUnique({
      where: { userId },
      select: { handleKey: true },
    });
    if (profile) await holdHandle(db, profile.handleKey, userId);
    await db.communityProfile.deleteMany({ where: { userId } });
    // Après le profil : un suivi ou un message en cours de création l'a verrouillé, il est donc
    // déjà enregistré quand la suppression passe (`CommunityAccessService.lockVisiblePair`).
    await db.communityFollow.deleteMany({
      where: { OR: [{ followerId: userId }, { followedId: userId }] },
    });
    await db.communityTopicFollow.deleteMany({ where: { userId } });
    await db.communitySavedPost.deleteMany({ where: { userId } });
    await db.communityShownAnimal.deleteMany({ where: { userId } });
    // Une conversation appartient à ses deux membres : sans l'un d'eux, elle est effacée en entier.
    await db.communityConversation.deleteMany({
      where: { members: { some: { userId } } },
    });
    await db.communityMedia.updateMany({
      where: { ownerId: userId },
      data: { postId: null },
    });
  }

  /** Efface les fichiers puis les lignes des images ; les échecs sont repris par la maintenance. */
  purgeMedia(keys: string[]): Promise<number> {
    return this.media.purgeKeys(keys);
  }

  /** Départ de la communauté : profil, contenus, réactions, activité, signalements émis, images. */
  async leaveCommunity(userId: string): Promise<void> {
    const keys = await this.mediaKeysOf(userId);
    await this.prisma.$transaction((tx) => this.deleteRows(tx, userId, false));
    await this.purgeMedia(keys);
  }

  /** Section « community » de l'export RGPD. */
  async exportFor(userId: string) {
    const [
      profile,
      posts,
      comments,
      reactions,
      reports,
      blocks,
      decisions,
      media,
      suspension,
      memberReports,
      activity,
      follows,
      topics,
      saved,
      shownAnimals,
      conversations,
      messageReports,
    ] = await Promise.all([
      this.prisma.communityProfile.findUnique({
        where: { userId },
        select: {
          handle: true,
          rulesVersion: true,
          rulesAcceptedAt: true,
          ageConfirmedAt: true,
          notifyReplies: true,
          notifyReactions: true,
          notifyPush: true,
          notifyFollows: true,
          notifyMentions: true,
          notifyMessages: true,
          messagePolicy: true,
          bio: true,
          createdAt: true,
          updatedAt: true,
          avatar: { select: { key: true } },
        },
      }),
      this.prisma.communityPost.findMany({
        where: { authorId: userId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          type: true,
          body: true,
          speciesCategory: true,
          speciesId: true,
          animalId: true,
          status: true,
          hiddenAt: true,
          helpfulCommentId: true,
          createdAt: true,
          editedAt: true,
          updatedAt: true,
          media: {
            orderBy: { position: 'asc' },
            select: { key: true, width: true, height: true, alt: true },
          },
        },
      }),
      this.prisma.communityComment.findMany({
        where: { authorId: userId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          postId: true,
          parentId: true,
          body: true,
          status: true,
          createdAt: true,
          editedAt: true,
        },
      }),
      this.prisma.communityReaction.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
        select: { postId: true, createdAt: true },
      }),
      this.prisma.communityReport.findMany({
        where: { reporterId: userId },
        orderBy: { createdAt: 'asc' },
        select: {
          targetType: true,
          targetId: true,
          postId: true,
          commentId: true,
          reason: true,
          details: true,
          status: true,
          createdAt: true,
          resolvedAt: true,
        },
      }),
      this.prisma.communityBlock.findMany({
        where: { blockerId: userId },
        orderBy: { createdAt: 'asc' },
        select: {
          createdAt: true,
          blocked: {
            select: { communityProfile: { select: { handle: true } } },
          },
        },
      }),
      this.prisma.communityModerationAction.findMany({
        where: { subjectId: userId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          action: true,
          targetType: true,
          reason: true,
          statement: true,
          automated: true,
          suspendedUntil: true,
          notifiedAt: true,
          appealStatus: true,
          appealText: true,
          appealedAt: true,
          appealResolvedAt: true,
          appealStatement: true,
          createdAt: true,
        },
      }),
      this.prisma.communityMedia.findMany({
        where: { ownerId: userId },
        orderBy: { createdAt: 'asc' },
        select: {
          key: true,
          postId: true,
          alt: true,
          width: true,
          height: true,
          bytes: true,
          createdAt: true,
        },
      }),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { communitySuspendedUntil: true },
      }),
      this.prisma.communityUserReport.findMany({
        where: { reporterId: userId },
        orderBy: { createdAt: 'asc' },
        select: {
          reason: true,
          details: true,
          status: true,
          createdAt: true,
          resolvedAt: true,
          profile: {
            select: { communityProfile: { select: { handle: true } } },
          },
        },
      }),
      this.prisma.communityNotification.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
        select: {
          kind: true,
          count: true,
          postId: true,
          commentId: true,
          readAt: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      this.prisma.communityFollow.findMany({
        where: { OR: [{ followerId: userId }, { followedId: userId }] },
        orderBy: { createdAt: 'asc' },
        select: {
          followerId: true,
          createdAt: true,
          follower: handleOf,
          followed: handleOf,
        },
      }),
      this.prisma.communityTopicFollow.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
        select: { speciesId: true, createdAt: true },
      }),
      this.prisma.communitySavedPost.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
        select: { postId: true, createdAt: true },
      }),
      this.prisma.communityShownAnimal.findMany({
        where: { userId },
        orderBy: { position: 'asc' },
        select: { animalId: true },
      }),
      this.prisma.communityConversationMember.findMany({
        where: { userId },
        orderBy: { conversation: { createdAt: 'asc' } },
        select: {
          clearedAt: true,
          conversation: {
            select: {
              requesterId: true,
              acceptedAt: true,
              createdAt: true,
              members: {
                where: { userId: { not: userId } },
                select: { user: handleOf },
              },
              messages: {
                orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
                select: { senderId: true, body: true, createdAt: true },
              },
            },
          },
        },
      }),
      this.prisma.communityMessageReport.findMany({
        where: { reporterId: userId },
        orderBy: { createdAt: 'asc' },
        select: {
          body: true,
          sentAt: true,
          reason: true,
          details: true,
          status: true,
          createdAt: true,
          resolvedAt: true,
          sender: handleOf,
        },
      }),
    ]);

    const url = (key: string) => this.media.url(key);
    return {
      profile: profile
        ? {
            handle: profile.handle,
            avatarUrl: profile.avatar ? url(profile.avatar.key) : null,
            rulesVersion: profile.rulesVersion,
            rulesAcceptedAt: profile.rulesAcceptedAt,
            ageConfirmedAt: profile.ageConfirmedAt,
            notifyReplies: profile.notifyReplies,
            notifyReactions: profile.notifyReactions,
            notifyPush: profile.notifyPush,
            notifyFollows: profile.notifyFollows,
            notifyMentions: profile.notifyMentions,
            notifyMessages: profile.notifyMessages,
            messagePolicy: profile.messagePolicy,
            bio: profile.bio,
            suspendedUntil: suspension?.communitySuspendedUntil ?? null,
            createdAt: profile.createdAt,
            updatedAt: profile.updatedAt,
          }
        : null,
      posts: posts.map(({ media: m, ...p }) => ({
        ...p,
        media: m.map((x) => ({
          url: url(x.key),
          width: x.width,
          height: x.height,
          alt: x.alt,
        })),
      })),
      comments,
      reactions,
      reportsFiled: reports,
      memberReportsFiled: memberReports.map(({ profile, ...r }) => ({
        ...r,
        handle: profile.communityProfile?.handle ?? null,
      })),
      activity,
      following: follows
        .filter((f) => f.followerId === userId)
        .map((f) => ({
          handle: f.followed.communityProfile?.handle ?? null,
          createdAt: f.createdAt,
        })),
      followers: follows
        .filter((f) => f.followerId !== userId)
        .map((f) => ({
          handle: f.follower.communityProfile?.handle ?? null,
          createdAt: f.createdAt,
        })),
      topicsFollowed: topics,
      savedPosts: saved,
      shownAnimalIds: shownAnimals.map((s) => s.animalId),
      // Mes messages envoyés, tous ; ceux que j'ai reçus, tant que je n'ai pas supprimé la
      // conversation de mon côté.
      conversations: conversations.map(({ clearedAt, conversation: c }) => ({
        with: c.members[0]?.user.communityProfile?.handle ?? null,
        openedByMe: c.requesterId === userId,
        acceptedAt: c.acceptedAt,
        createdAt: c.createdAt,
        messages: c.messages
          .filter(
            (m) =>
              m.senderId === userId || !clearedAt || m.createdAt > clearedAt,
          )
          .map((m) => ({
            sentByMe: m.senderId === userId,
            body: m.body,
            createdAt: m.createdAt,
          })),
      })),
      messageReportsFiled: messageReports.map(({ sender, ...r }) => ({
        ...r,
        handle: sender?.communityProfile?.handle ?? null,
      })),
      suspendedUntil: suspension?.communitySuspendedUntil ?? null,
      blocks: blocks.map((b) => ({
        handle: b.blocked.communityProfile?.handle ?? null,
        createdAt: b.createdAt,
      })),
      moderationDecisions: decisions,
      media: media.map(({ key, ...m }) => ({ url: url(key), ...m })),
    };
  }
}
