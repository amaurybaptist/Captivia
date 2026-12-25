import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { BackgroundTasks } from '../common/background-tasks';
import {
  IMPOSED_WINDOW,
  deliverableAt,
  deliveryWindowOf,
} from '../common/delivery-window';
import { resolveTimeZone } from '../common/timezone';
import { PushDispatcher } from '../notifications/push-dispatcher';
import { PrismaService } from '../prisma/prisma.service';
import { CommunityAccessService } from './community-access.service';
import {
  PUSHABLE_KINDS,
  PushableKind,
  renderCommunityPush,
  renderMessagePush,
} from './community-push';
import { AuthorView, authorSelect } from './community.presenter';
import { afterCursor, decodeCursor, encodeCursor } from './cursor';
import { excerpt } from './excerpt';
import { CommunityMediaService } from './media/community-media.service';

export type ActivityKind =
  | 'comment'
  | 'reply'
  | 'like'
  | 'helpful'
  | 'moderation'
  | 'follow'
  | 'mention';

type Db = Prisma.TransactionClient | PrismaService;

/** Sans réglage des rappels, une notification communautaire ne part ni la nuit ni tôt le matin. */
const DEFAULT_PUSH_WINDOW = { ...IMPOSED_WINDOW, medicationsAnytime: true };

const MODERATION_PREFIX = 'moderation:';

/** Préférence du profil qui commande chaque sorte d'activité ; une décision arrive toujours. */
const PREFERENCE = {
  comment: 'notifyReplies',
  reply: 'notifyReplies',
  like: 'notifyReactions',
  helpful: 'notifyReactions',
  follow: 'notifyFollows',
  mention: 'notifyMentions',
} as const;

export interface ActivityView {
  id: string;
  kind: ActivityKind;
  /** Actions regroupées depuis la dernière lecture. */
  count: number;
  read: boolean;
  at: Date;
  /** Dernière personne à l'origine de l'activité ; null si elle n'est plus là (ou modération). */
  actor: AuthorView | null;
  post: {
    id: string;
    type: string;
    excerpt: string | null;
    imageUrl: string | null;
  } | null;
  commentId: string | null;
  /** Texte de la réponse concernée. */
  excerpt: string | null;
  decision: {
    id: string;
    action: string;
    targetType: string;
    appealStatus: string;
  } | null;
}

interface Event {
  userId: string;
  kind: ActivityKind;
  groupKey: string;
  actorId: string | null;
  postId?: string;
  commentId?: string;
}

/**
 * Page « Activité » d'un membre : réponses, mentions, « j'aime », réponse utile, nouveaux abonnés,
 * décisions de modération.
 *
 * Une ligne par conversation et par type (`groupKey`) : tant qu'elle n'est pas lue, les actions
 * suivantes s'y ajoutent ; une fois lue, la prochaine la rouvre avec un compteur à 1. Aucune
 * activité entre deux membres bloqués, aucune pour ses propres actions. L'activité est un confort :
 * une erreur d'écriture est journalisée et n'annule jamais la publication ou la réponse.
 */
@Injectable()
export class CommunityActivityService implements OnModuleDestroy {
  private readonly logger = new Logger(CommunityActivityService.name);
  private readonly background = new BackgroundTasks(this.logger);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CommunityAccessService,
    private readonly media: CommunityMediaService,
    private readonly push: PushDispatcher,
  ) {}

  onModuleDestroy(): Promise<void> {
    return this.settled();
  }

  /** Fin des envois push en cours (arrêt de l'application, tests). */
  settled(): Promise<void> {
    return this.background.settled();
  }

  // -------------------------------------------------------------------------
  // Événements
  // -------------------------------------------------------------------------

  /** Nouvelle réponse : prévient l'auteur de la publication et celui de la réponse parente. */
  async commented(c: {
    id: string;
    authorId: string;
    postId: string;
    postAuthorId: string;
    parent: { id: string; authorId: string } | null;
  }): Promise<void> {
    const common = { actorId: c.authorId, postId: c.postId, commentId: c.id };
    if (c.parent) {
      await this.notify({
        ...common,
        userId: c.parent.authorId,
        kind: 'reply',
        groupKey: `reply:${c.parent.id}`,
      });
    }
    // Une seule ligne quand la même personne a écrit la publication et la réponse parente.
    if (c.postAuthorId !== c.parent?.authorId) {
      await this.notify({
        ...common,
        userId: c.postAuthorId,
        kind: 'comment',
        groupKey: `comment:${c.postId}`,
      });
    }
  }

  async liked(
    postId: string,
    postAuthorId: string,
    actorId: string,
  ): Promise<void> {
    await this.notify({
      userId: postAuthorId,
      kind: 'like',
      groupKey: `like:${postId}`,
      actorId,
      postId,
    });
  }

  /** « J'aime » retiré : la ligne ne compte jamais plus de personnes qu'il n'en reste. */
  async unliked(postId: string, actorId: string): Promise<void> {
    await this.quietly('« j’aime » retiré', async () => {
      const row = await this.prisma.communityNotification.findFirst({
        where: { kind: 'like', postId },
        select: { id: true, userId: true, count: true, actorId: true },
      });
      if (!row) return;
      const others = { postId, userId: { not: row.userId } };
      const [left, last] = await Promise.all([
        this.prisma.communityReaction.count({ where: others }),
        this.prisma.communityReaction.findFirst({
          where: others,
          orderBy: { createdAt: 'desc' },
          select: { userId: true },
        }),
      ]);
      if (!last) {
        await this.prisma.communityNotification.deleteMany({
          where: { id: row.id },
        });
        return;
      }
      const count = Math.min(row.count, left);
      const actor = row.actorId === actorId ? last.userId : row.actorId;
      // SQL direct : `updatedAt` (date affichée) ne change pas pour un retrait.
      await this.prisma.$executeRaw`
        UPDATE "CommunityNotification"
        SET "count" = ${count}, "actorId" = ${actor}
        WHERE "id" = ${row.id}`;
    });
  }

  async markedHelpful(c: {
    commentId: string;
    commentAuthorId: string;
    postId: string;
    actorId: string;
  }): Promise<void> {
    await this.notify({
      userId: c.commentAuthorId,
      kind: 'helpful',
      groupKey: `helpful:${c.commentId}`,
      actorId: c.actorId,
      postId: c.postId,
      commentId: c.commentId,
    });
  }

  /** Nouvel abonné : une seule ligne tant qu'elle n'est pas lue. */
  async followed(userId: string, actorId: string): Promise<void> {
    await this.notify({ userId, kind: 'follow', groupKey: 'follow', actorId });
  }

  /** Abonnement retiré : la ligne ne compte jamais plus d'abonnés qu'il n'en reste. */
  async unfollowed(userId: string, actorId: string): Promise<void> {
    await this.quietly('abonnement retiré', async () => {
      const row = await this.prisma.communityNotification.findFirst({
        where: { userId, kind: 'follow' },
        select: { id: true, count: true, actorId: true },
      });
      if (!row) return;
      const [left, last] = await Promise.all([
        this.prisma.communityFollow.count({ where: { followedId: userId } }),
        this.prisma.communityFollow.findFirst({
          where: { followedId: userId },
          orderBy: { createdAt: 'desc' },
          select: { followerId: true },
        }),
      ]);
      if (!last) {
        await this.prisma.communityNotification.deleteMany({
          where: { id: row.id },
        });
        return;
      }
      await this.prisma.$executeRaw`
        UPDATE "CommunityNotification"
        SET "count" = ${Math.min(row.count, left)},
            "actorId" = ${row.actorId === actorId ? last.followerId : row.actorId}
        WHERE "id" = ${row.id}`;
    });
  }

  /**
   * Membres mentionnés dans un texte. Seuls ceux qui peuvent le lire sont prévenus : ni bloqués par
   * l'auteur du texte ou de la publication, ni l'inverse. `except` : déjà prévenus de cette réponse.
   */
  async mentioned(m: {
    keys: string[];
    actorId: string;
    postId: string;
    commentId?: string;
    except?: string[];
  }): Promise<void> {
    if (m.keys.length === 0) return;
    await this.quietly('mention', async () => {
      const [members, post] = await Promise.all([
        this.prisma.communityProfile.findMany({
          where: {
            handleKey: { in: m.keys },
            userId: { notIn: [m.actorId, ...(m.except ?? [])] },
            user: this.access.visibleAuthor(m.actorId),
          },
          select: { userId: true },
        }),
        this.prisma.communityPost.findUnique({
          where: { id: m.postId },
          select: { authorId: true },
        }),
      ]);
      for (const { userId } of members) {
        if (
          !post ||
          (await this.access.isBlockedEitherWay(userId, post.authorId))
        ) {
          continue;
        }
        await this.notify({
          userId,
          kind: 'mention',
          groupKey: `mention:${m.commentId ?? m.postId}`,
          actorId: m.actorId,
          postId: m.postId,
          commentId: m.commentId,
        });
      }
    });
  }

  /**
   * Message privé reçu, le premier depuis la dernière lecture : push facultatif, sans le contenu.
   * La page Messages porte son propre compteur ; rien n'entre dans l'activité.
   */
  messaged(userId: string, actorId: string): void {
    this.background.run('Notification push de message', async () => {
      const [recipient, actor] = await Promise.all([
        this.prisma.communityProfile.findUnique({
          where: { userId },
          select: { notifyMessages: true, notifyPush: true },
        }),
        this.prisma.communityProfile.findUnique({
          where: { userId: actorId },
          select: { handle: true },
        }),
      ]);
      if (!actor || !recipient?.notifyMessages || !recipient.notifyPush) return;
      const locale = await this.reachableLocale(userId);
      if (locale === undefined) return;
      await this.push.deliver(
        userId,
        renderMessagePush({ handle: actor.handle, locale }),
      );
    });
  }

  /** Décision de modération, ou réponse à un recours sur cette décision. */
  async moderated(userId: string, actionId: string): Promise<void> {
    await this.notify({
      userId,
      kind: 'moderation',
      groupKey: `${MODERATION_PREFIX}${actionId}`,
      actorId: null,
    });
  }

  /**
   * Réponses sur le point de disparaître (suppression, masquage) : une ligne qui en regroupe
   * d'autres pointe désormais vers la plus récente des restantes, au lieu de disparaître avec elle.
   */
  async detachComments(commentIds: string[]): Promise<void> {
    if (commentIds.length === 0) return;
    await this.quietly('regroupement des réponses', async () => {
      const rows = await this.prisma.communityNotification.findMany({
        where: {
          commentId: { in: commentIds },
          kind: { in: ['comment', 'reply'] },
          count: { gt: 1 },
        },
        select: {
          id: true,
          userId: true,
          kind: true,
          count: true,
          postId: true,
          groupKey: true,
        },
      });
      for (const row of rows) {
        const next = await this.prisma.communityComment.findFirst({
          where: {
            id: { notIn: commentIds },
            status: 'VISIBLE',
            authorId: { not: row.userId },
            ...(row.kind === 'reply'
              ? { parentId: row.groupKey.slice('reply:'.length) }
              : { postId: row.postId ?? undefined }),
          },
          orderBy: { createdAt: 'desc' },
          select: { id: true, authorId: true },
        });
        if (!next) continue;
        await this.prisma.$executeRaw`
          UPDATE "CommunityNotification"
          SET "count" = ${Math.max(1, row.count - commentIds.length)},
              "commentId" = ${next.id}, "actorId" = ${next.authorId}
          WHERE "id" = ${row.id}`;
      }
    });
  }

  /** Blocage : l'activité déjà reçue de l'autre disparaît, dans les deux sens. */
  async forgetBetween(a: string, b: string): Promise<void> {
    await this.prisma.communityNotification.deleteMany({
      where: {
        OR: [
          { userId: a, actorId: b },
          { userId: b, actorId: a },
        ],
      },
    });
  }

  private async quietly(
    what: string,
    work: () => Promise<void>,
  ): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.logger.warn(
        `Activité (${what}) en échec : ${error instanceof Error ? error.message : 'erreur inconnue'}`,
      );
    }
  }

  private async notify(e: Event): Promise<void> {
    if (e.actorId === e.userId) return;
    await this.quietly(e.kind, async () => {
      const recipient = await this.prisma.communityProfile.findUnique({
        where: { userId: e.userId },
        select: {
          notifyReplies: true,
          notifyReactions: true,
          notifyFollows: true,
          notifyMentions: true,
          notifyPush: true,
        },
      });
      if (e.kind !== 'moderation') {
        if (!recipient?.[PREFERENCE[e.kind]]) return;
        // Publication et réponse parente peuvent avoir des auteurs qui se sont bloqués.
        if (
          e.actorId &&
          (await this.access.isBlockedEitherWay(e.actorId, e.userId))
        ) {
          return;
        }
      }
      const opened = await this.upsert(e);
      if (opened && recipient?.notifyPush && PUSHABLE_KINDS.includes(e.kind)) {
        this.background.run('Notification push communautaire', () =>
          this.sendPush(e),
        );
      }
    });
  }

  /**
   * Ajoute l'événement à sa ligne, en une requête (deux réponses simultanées comptent pour deux).
   * Vrai si la ligne vient de s'ouvrir : première activité, ou première depuis la lecture. Aimer,
   * retirer puis aimer de nouveau ne la rouvre pas : même personne, même ligne, rien ne change.
   * Pareil pour un abonnement, ou une mention remise dans un texte corrigé.
   */
  private async upsert(e: Event): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<{ count: number }[]>`
      INSERT INTO "CommunityNotification"
        ("id", "userId", "kind", "actorId", "postId", "commentId", "groupKey", "updatedAt")
      VALUES
        (${randomUUID()}, ${e.userId}, ${e.kind}, ${e.actorId}, ${e.postId ?? null},
         ${e.commentId ?? null}, ${e.groupKey}, CURRENT_TIMESTAMP)
      ON CONFLICT ("userId", "groupKey") DO UPDATE SET
        "count" = CASE WHEN "CommunityNotification"."readAt" IS NULL
          THEN "CommunityNotification"."count" + 1 ELSE 1 END,
        "actorId" = EXCLUDED."actorId",
        "commentId" = EXCLUDED."commentId",
        "readAt" = NULL,
        "updatedAt" = CURRENT_TIMESTAMP
      WHERE EXCLUDED."kind" NOT IN ('like', 'helpful', 'follow', 'mention')
        OR "CommunityNotification"."actorId" IS DISTINCT FROM EXCLUDED."actorId"
      RETURNING "count"`;
    return rows[0]?.count === 1;
  }

  private async sendPush(e: Event): Promise<void> {
    if (!e.actorId || !e.postId) return;
    const [locale, actor, comment] = await Promise.all([
      this.reachableLocale(e.userId),
      this.prisma.communityProfile.findUnique({
        where: { userId: e.actorId },
        select: { handle: true },
      }),
      e.commentId
        ? this.prisma.communityComment.findUnique({
            where: { id: e.commentId },
            select: { body: true },
          })
        : null,
    ]);
    if (locale === undefined || !actor) return;
    await this.push.deliver(
      e.userId,
      renderCommunityPush({
        kind: e.kind as PushableKind,
        groupKey: e.groupKey,
        handle: actor.handle,
        postId: e.postId,
        excerpt: comment ? excerpt(comment.body) : null,
        locale,
      }),
    );
  }

  /**
   * Langue de la notification ; `undefined` pendant les heures calmes choisies pour les rappels : la
   * nouveauté attend dans l'application, sans bruit.
   */
  private async reachableLocale(userId: string): Promise<string | undefined> {
    const [user, schedule] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { locale: true },
      }),
      this.prisma.notificationPreference.findUnique({
        where: { userId },
        select: { schedule: true, timeZone: true },
      }),
    ]);
    const now = new Date();
    const window = deliveryWindowOf(schedule?.schedule) ?? DEFAULT_PUSH_WINDOW;
    const at = deliverableAt(now, window, resolveTimeZone(schedule?.timeZone));
    return at.getTime() === now.getTime() ? user?.locale : undefined;
  }

  // -------------------------------------------------------------------------
  // Lecture
  // -------------------------------------------------------------------------

  /** Lignes encore utiles : contenu visible (ou à soi), auteur ni bloqué ni parti. */
  private readable(userId: string): Prisma.CommunityNotificationWhereInput {
    return {
      userId,
      AND: [
        { OR: [{ commentId: null }, { comment: { status: 'VISIBLE' } }] },
        {
          OR: [
            { postId: null },
            { post: { authorId: userId } },
            {
              post: {
                status: 'VISIBLE',
                author: this.access.visibleAuthor(userId),
              },
            },
          ],
        },
      ],
    };
  }

  async list(
    userId: string,
    cursorRaw: string | undefined,
    limit: number,
  ): Promise<{ items: ActivityView[]; nextCursor: string | null }> {
    await this.access.loadActor(userId);
    const after = afterCursor(decodeCursor(cursorRaw), 'desc', 'updatedAt');
    const rows = await this.prisma.communityNotification.findMany({
      where: { AND: [this.readable(userId), after] },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: {
        id: true,
        kind: true,
        count: true,
        readAt: true,
        updatedAt: true,
        groupKey: true,
        commentId: true,
        actor: { select: authorSelect },
        comment: { select: { body: true } },
        post: {
          select: {
            id: true,
            type: true,
            body: true,
            status: true,
            media: {
              orderBy: { position: 'asc' },
              take: 1,
              select: { key: true },
            },
          },
        },
      },
    });
    const page = rows.slice(0, limit);
    const decisions = await this.decisions(userId, page);
    const last = page[page.length - 1];
    return {
      items: page.map((r) => ({
        id: r.id,
        kind: r.kind as ActivityKind,
        count: r.count,
        read: r.readAt !== null,
        at: r.updatedAt,
        actor: r.actor?.communityProfile ? this.author(r.actor) : null,
        post: r.post
          ? {
              id: r.post.id,
              type: r.post.type,
              excerpt: excerpt(r.post.body),
              // L'image d'une publication masquée n'est plus servie publiquement.
              imageUrl:
                r.post.status === 'VISIBLE' && r.post.media[0]
                  ? this.media.url(r.post.media[0].key)
                  : null,
            }
          : null,
        commentId: r.commentId,
        excerpt: r.comment ? excerpt(r.comment.body) : null,
        decision: decisions.get(r.groupKey) ?? null,
      })),
      nextCursor:
        rows.length > limit && last
          ? encodeCursor({ createdAt: last.updatedAt, id: last.id })
          : null,
    };
  }

  private author(user: {
    communityProfile: { handle: string; avatar: { key: string } | null } | null;
  }): AuthorView {
    const p = user.communityProfile;
    return {
      handle: p?.handle ?? null,
      avatarUrl: p?.avatar ? this.media.url(p.avatar.key) : null,
    };
  }

  private async decisions(
    userId: string,
    rows: { kind: string; groupKey: string }[],
  ): Promise<Map<string, ActivityView['decision']>> {
    const ids = rows
      .filter((r) => r.kind === 'moderation')
      .map((r) => r.groupKey.slice(MODERATION_PREFIX.length));
    if (ids.length === 0) return new Map();
    const actions = await this.prisma.communityModerationAction.findMany({
      where: { id: { in: ids }, subjectId: userId },
      select: { id: true, action: true, targetType: true, appealStatus: true },
    });
    return new Map(actions.map((a) => [`${MODERATION_PREFIX}${a.id}`, a]));
  }

  async unread(userId: string): Promise<{ count: number }> {
    return {
      count: await this.prisma.communityNotification.count({
        where: { AND: [this.readable(userId), { readAt: null }] },
      }),
    };
  }

  /**
   * Marque comme lues les lignes données, celles d'une publication ouverte (hors décisions, lues sur
   * leur propre page), ou toutes. `updatedAt` (ordre de la page) est conservé.
   *
   * Ouvrir la publication compte comme une lecture : sinon une conversation suivie depuis les
   * notifications push resterait « non lue » et n'en enverrait plus.
   */
  async markRead(
    userId: string,
    only: { ids?: string[]; postId?: string } = {},
  ): Promise<{ count: number }> {
    const { ids, postId } = only;
    await this.prisma.$executeRaw`
      UPDATE "CommunityNotification" SET "readAt" = CURRENT_TIMESTAMP
      WHERE "userId" = ${userId} AND "readAt" IS NULL
      ${ids ? Prisma.sql`AND "id" = ANY(${ids}::text[])` : Prisma.empty}
      ${postId ? Prisma.sql`AND "postId" = ${postId} AND "kind" <> 'moderation'` : Prisma.empty}`;
    return this.unread(userId);
  }

  /** Départ de la communauté : ce que le compte a reçu, et ce qu'il a provoqué chez les autres. */
  static async deleteRows(db: Db, userId: string): Promise<void> {
    await db.communityNotification.deleteMany({
      where: { OR: [{ userId }, { actorId: userId }] },
    });
  }
}
