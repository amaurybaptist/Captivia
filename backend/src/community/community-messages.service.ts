import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CommunityAccessService, pairKey } from './community-access.service';
import { CommunityActivityService } from './community-activity.service';
import { messageRequestsPerDay, messagesPerMinute } from './community.config';
import { CommunityErrorCode } from './community.constants';
import { badRequest, conflict, forbidden, notFound } from './community.errors';
import { afterCursor, decodeCursor, encodeCursor, paginate } from './cursor';
import type {
  ConversationsQueryDto,
  SendMessageDto,
} from './dto/community.dto';
import { CommunityMediaService } from './media/community-media.service';
import { messageAccess, type MessageAccess } from './message-access';
import { cleanText, hasVisibleText } from './text-filters';

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

type Tx = Prisma.TransactionClient;

/**
 * Ce que le lecteur voit d'une conversation :
 *  - `none` : aucun échange ; `open` : les deux s'écrivent ;
 *  - `sent` : ma demande attend ; `received` : une demande m'attend.
 */
export type ConversationState = 'none' | 'open' | 'sent' | 'received';

export interface MessageView {
  id: string;
  body: string;
  sentByMe: boolean;
  createdAt: Date;
}

const messageSelect = {
  id: true,
  body: true,
  senderId: true,
  createdAt: true,
} satisfies Prisma.CommunityMessageSelect;

type MessageRow = Prisma.CommunityMessageGetPayload<{
  select: typeof messageSelect;
}>;

interface ConversationRow {
  id: string;
  otherId: string;
  createdAt: Date;
  body: string | null;
  senderId: string | null;
  unread: boolean;
}

/**
 * Messages privés entre deux membres, texte seul. Une conversation s'adresse par le pseudo de
 * l'autre membre : aucun identifiant de conversation ne sort d'ici. Un blocage, dans un sens ou
 * dans l'autre, la rend introuvable (404) pour les deux.
 *
 * Un premier message arrive en demande, sauf si son destinataire suit l'expéditeur. Tant qu'elle
 * n'est pas acceptée, l'expéditeur n'a droit qu'à un message ; il ne sait ni si elle a été lue, ni
 * si elle a été supprimée. Répondre, c'est accepter.
 */
@Injectable()
export class CommunityMessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CommunityAccessService,
    private readonly activity: CommunityActivityService,
    private readonly media: CommunityMediaService,
  ) {}

  /** Conversations (`inbox`) ou demandes reçues (`requests`), la plus récente d'abord. */
  async list(userId: string, q: ConversationsQueryDto) {
    await this.access.loadActor(userId);
    const cursor = decodeCursor(q.cursor);
    const received = isReceived(userId);
    const rows = await this.prisma.$queryRaw<ConversationRow[]>`
      SELECT c."id", o."userId" AS "otherId", c."lastMessageAt" AS "createdAt",
        last."body", last."senderId", ${hasUnread(userId)} AS "unread"
      ${visibleTo(userId)}
      LEFT JOIN LATERAL (
        SELECT m."body", m."senderId" FROM "CommunityMessage" m
        WHERE m."conversationId" = c."id" AND (me."clearedAt" IS NULL OR m."createdAt" > me."clearedAt")
        ORDER BY m."createdAt" DESC, m."id" DESC LIMIT 1
      ) last ON true
      WHERE ${shown}
        AND ${q.box === 'requests' ? received : Prisma.sql`NOT ${received}`}
        AND ${
          cursor
            ? Prisma.sql`(c."lastMessageAt", c."id") < (${cursor.createdAt}, ${cursor.id})`
            : Prisma.sql`true`
        }
      ORDER BY c."lastMessageAt" DESC, c."id" DESC
      LIMIT ${q.limit + 1}`;
    const page = rows.slice(0, q.limit);
    const last = page[page.length - 1];
    const profiles = await this.prisma.communityProfile.findMany({
      where: { userId: { in: page.map((r) => r.otherId) } },
      select: {
        userId: true,
        handle: true,
        avatar: { select: { key: true } },
      },
    });
    const byId = new Map(profiles.map((p) => [p.userId, p]));
    return {
      items: page.flatMap((r) => {
        const p = byId.get(r.otherId);
        return p
          ? [
              {
                handle: p.handle,
                avatarUrl: p.avatar ? this.media.url(p.avatar.key) : null,
                lastMessageAt: r.createdAt,
                /** null : dernier message supprimé par la modération. */
                lastMessage:
                  r.body === null
                    ? null
                    : { body: r.body, sentByMe: r.senderId === userId },
                unread: r.unread,
              },
            ]
          : [];
      }),
      nextCursor: rows.length > q.limit && last ? encodeCursor(last) : null,
    };
  }

  /** Conversations avec du nouveau, et demandes à examiner. */
  async counts(userId: string): Promise<{ unread: number; requests: number }> {
    await this.access.loadActor(userId);
    const received = isReceived(userId);
    const [row] = await this.prisma.$queryRaw<
      { unread: number; requests: number }[]
    >`
      SELECT
        (count(*) FILTER (WHERE NOT ${received} AND ${hasUnread(userId)}))::int AS "unread",
        (count(*) FILTER (WHERE ${received}))::int AS "requests"
      ${visibleTo(userId)}
      WHERE ${shown}`;
    return row;
  }

  /** La conversation avec un membre, messages du plus récent au plus ancien. */
  async read(
    userId: string,
    handle: string,
    q: { cursor?: string; limit: number },
  ) {
    await this.access.loadActor(userId);
    const other = await this.other(userId, handle);
    const [conversation, access] = await Promise.all([
      this.conversation(userId, other.userId),
      this.accessTo(userId, other.userId),
    ]);
    const clearedAt = conversation?.members[0]?.clearedAt;
    const rows = conversation
      ? await this.prisma.communityMessage.findMany({
          where: {
            AND: [
              { conversationId: conversation.id },
              clearedAt ? { createdAt: { gt: clearedAt } } : {},
              afterCursor(decodeCursor(q.cursor)),
            ],
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: q.limit + 1,
          select: messageSelect,
        })
      : [];
    const page = paginate(rows, q.limit);
    const state = stateOf(conversation, userId, access);
    return {
      member: { handle: other.handle, avatarUrl: other.avatarUrl },
      state,
      canWrite:
        state === 'open' ||
        state === 'received' ||
        (state === 'none' && access !== 'closed'),
      /** Le premier message partirait en demande : l'écran le dit avant l'envoi. */
      asRequest: state === 'none' && access === 'request',
      items: page.items.map((m) => messageView(m, userId)),
      nextCursor: page.nextCursor,
    };
  }

  /** Envoie un message ; crée la conversation, ou accepte la demande à laquelle il répond. */
  async send(
    userId: string,
    handle: string,
    dto: SendMessageDto,
  ): Promise<MessageView> {
    const actor = await this.access.requirePublisher(userId);
    const body = cleanText(dto.body);
    if (!hasVisibleText(body)) {
      throw badRequest('COMMUNITY_BODY_REQUIRED', 'A message needs a text.');
    }
    this.access.assertLinksAllowed(body, actor.createdAt);
    const other = await this.other(userId, handle);
    const sent = await this.prisma.$transaction(
      async (tx) => {
        await this.access.lockVisiblePair(tx, userId, other.userId);
        const key = pairKey(userId, other.userId);
        const again = await tx.communityMessage.findUnique({
          where: {
            senderId_clientKey: { senderId: userId, clientKey: dto.clientKey },
          },
          select: {
            ...messageSelect,
            conversation: { select: { pairKey: true } },
          },
        });
        if (again) {
          if (again.conversation.pairKey !== key) {
            throw badRequest('INVALID_CLIENT_KEY', 'Client key already used.');
          }
          return { message: again, notifies: false };
        }
        await this.access.consumeRate(
          tx,
          userId,
          'messages',
          messagesPerMinute(),
          MINUTE_MS,
        );
        const conversation = await this.openForWriting(
          tx,
          userId,
          other.userId,
        );
        // Sous le verrou de la paire, l'ordre des dates est celui des envois.
        const createdAt = new Date(
          Math.max(Date.now(), conversation.lastMessageAt.getTime() + 1),
        );
        const reader = conversation.members.find(
          (m) => m.userId === other.userId,
        );
        const seen = Math.max(
          reader?.lastReadAt?.getTime() ?? 0,
          reader?.clearedAt?.getTime() ?? 0,
        );
        const waiting = await tx.communityMessage.count({
          where: {
            conversationId: conversation.id,
            senderId: userId,
            createdAt: { gt: new Date(seen) },
          },
        });
        const message = await tx.communityMessage.create({
          data: {
            conversationId: conversation.id,
            senderId: userId,
            clientKey: dto.clientKey,
            body,
            createdAt,
          },
          select: messageSelect,
        });
        await tx.communityConversation.update({
          where: { id: conversation.id },
          data: { lastMessageAt: createdAt },
        });
        return {
          message,
          // Une demande attend dans l'application, sans bruit ; ensuite, une notification par
          // conversation tant que rien n'a été lu.
          notifies: conversation.accepted && waiting === 0,
        };
      },
      { maxWait: 15_000, timeout: 20_000 },
    );
    if (sent.notifies) this.activity.messaged(other.userId, userId);
    return messageView(sent.message, userId);
  }

  async accept(userId: string, handle: string): Promise<{ state: 'open' }> {
    await this.access.requireMember(userId);
    const other = await this.other(userId, handle);
    const conversation = await this.shownConversation(userId, other.userId);
    await this.prisma.communityConversation.updateMany({
      where: {
        id: conversation.id,
        acceptedAt: null,
        requesterId: { not: userId },
      },
      data: { acceptedAt: new Date() },
    });
    return { state: 'open' };
  }

  /** Lue jusqu'au message donné : un message arrivé entre-temps reste non lu. */
  async markRead(
    userId: string,
    handle: string,
    messageId: string,
  ): Promise<void> {
    await this.access.loadActor(userId);
    const other = await this.other(userId, handle);
    const message = await this.prisma.communityMessage.findFirst({
      where: {
        id: messageId,
        conversation: { pairKey: pairKey(userId, other.userId) },
      },
      select: { conversationId: true, createdAt: true },
    });
    if (!message) throw notFound();
    await this.prisma.communityConversationMember.updateMany({
      where: {
        conversationId: message.conversationId,
        userId,
        OR: [{ lastReadAt: null }, { lastReadAt: { lt: message.createdAt } }],
      },
      data: { lastReadAt: message.createdAt },
    });
  }

  /**
   * Suppression de mon côté (c'est aussi ainsi qu'une demande se refuse). L'autre membre garde sa
   * copie et n'en est pas averti. Ce que les deux ont supprimé est effacé de la base.
   */
  async clear(userId: string, handle: string): Promise<void> {
    await this.access.loadActor(userId);
    const other = await this.other(userId, handle);
    await this.prisma.$transaction(async (tx) => {
      await this.access.lockPair(tx, userId, other.userId);
      const conversation = await tx.communityConversation.findUnique({
        where: { pairKey: pairKey(userId, other.userId) },
        select: { id: true, acceptedAt: true, lastMessageAt: true },
      });
      if (!conversation) return;
      await tx.communityConversationMember.updateMany({
        where: { conversationId: conversation.id, userId },
        data: { clearedAt: conversation.lastMessageAt },
      });
      const members = await tx.communityConversationMember.findMany({
        where: { conversationId: conversation.id },
        select: { clearedAt: true },
      });
      if (members.some((m) => !m.clearedAt)) return;
      const both = new Date(
        Math.min(...members.map((m) => m.clearedAt!.getTime())),
      );
      await tx.communityMessage.deleteMany({
        where: { conversationId: conversation.id, createdAt: { lte: both } },
      });
      // Une demande refusée laisse sa trace, sans texte : elle ne peut pas être renvoyée.
      if (conversation.acceptedAt && both >= conversation.lastMessageAt) {
        await tx.communityConversation.delete({
          where: { id: conversation.id },
        });
      }
    });
  }

  // -------------------------------------------------------------------------

  /** Le membre à qui l'on parle ; 404 s'il est inconnu, parti ou bloqué. */
  private async other(userId: string, handle: string) {
    const id = await this.access.resolveVisibleHandle(userId, handle);
    if (id === userId) {
      throw badRequest(
        CommunityErrorCode.CANNOT_MESSAGE_SELF,
        'You cannot write to yourself.',
      );
    }
    const profile = await this.prisma.communityProfile.findUnique({
      where: { userId: id },
      select: { handle: true, avatar: { select: { key: true } } },
    });
    if (!profile) throw notFound();
    return {
      userId: id,
      handle: profile.handle,
      avatarUrl: profile.avatar ? this.media.url(profile.avatar.key) : null,
    };
  }

  private conversation(userId: string, otherId: string) {
    return this.prisma.communityConversation.findUnique({
      where: { pairKey: pairKey(userId, otherId) },
      select: {
        id: true,
        requesterId: true,
        acceptedAt: true,
        lastMessageAt: true,
        members: {
          where: { userId },
          select: { clearedAt: true },
        },
      },
    });
  }

  /** La même, seulement si le lecteur y voit encore quelque chose. */
  private async shownConversation(userId: string, otherId: string) {
    const c = await this.conversation(userId, otherId);
    const clearedAt = c?.members[0]?.clearedAt;
    if (!c || (clearedAt && clearedAt >= c.lastMessageAt)) throw notFound();
    return c;
  }

  private async accessTo(
    senderId: string,
    recipientId: string,
    db: Tx | PrismaService = this.prisma,
  ): Promise<MessageAccess> {
    const [recipient, follows] = await Promise.all([
      db.communityProfile.findUnique({
        where: { userId: recipientId },
        select: { messagePolicy: true },
      }),
      db.communityFollow.count({
        where: { followerId: recipientId, followedId: senderId },
      }),
    ]);
    return messageAccess(recipient?.messagePolicy ?? 'NOBODY', follows > 0);
  }

  /** Conversation où ce message peut partir, créée ou acceptée au passage. */
  private async openForWriting(tx: Tx, userId: string, otherId: string) {
    const select = {
      id: true,
      requesterId: true,
      acceptedAt: true,
      lastMessageAt: true,
      members: { select: { userId: true, lastReadAt: true, clearedAt: true } },
    } satisfies Prisma.CommunityConversationSelect;
    const key = pairKey(userId, otherId);
    const existing = await tx.communityConversation.findUnique({
      where: { pairKey: key },
      select,
    });
    if (existing?.acceptedAt) return { ...existing, accepted: true };
    const access = await this.accessTo(userId, otherId, tx);
    if (existing) {
      // Demande en attente : l'autre l'accepte en répondant ; son auteur attend, sauf si
      // l'autre s'est mis à le suivre.
      if (existing.requesterId === userId && access !== 'open') {
        throw conflict(
          CommunityErrorCode.MESSAGE_REQUEST_PENDING,
          'Your message request has not been accepted yet.',
        );
      }
      await tx.communityConversation.update({
        where: { id: existing.id },
        data: { acceptedAt: new Date() },
      });
      return { ...existing, accepted: true };
    }
    if (access === 'closed') {
      throw forbidden(
        CommunityErrorCode.MESSAGES_CLOSED,
        'This member does not accept new conversations.',
      );
    }
    if (access === 'request') {
      await this.access.consumeRate(
        tx,
        userId,
        'requests',
        messageRequestsPerDay(),
        DAY_MS,
      );
    }
    const created = await tx.communityConversation.create({
      data: {
        pairKey: key,
        requesterId: userId,
        acceptedAt: access === 'open' ? new Date() : null,
        members: { create: [{ userId }, { userId: otherId }] },
      },
      select,
    });
    return { ...created, accepted: access === 'open' };
  }
}

function messageView(m: MessageRow, userId: string): MessageView {
  return {
    id: m.id,
    body: m.body,
    sentByMe: m.senderId === userId,
    createdAt: m.createdAt,
  };
}

function stateOf(
  c: {
    requesterId: string | null;
    acceptedAt: Date | null;
    lastMessageAt: Date;
    members: { clearedAt: Date | null }[];
  } | null,
  userId: string,
  access: MessageAccess,
): ConversationState {
  if (!c) return 'none';
  if (c.acceptedAt) return 'open';
  if (c.requesterId === userId) return access === 'open' ? 'open' : 'sent';
  // Demande que j'ai supprimée : rien à accepter, mais je peux encore écrire le premier.
  const clearedAt = c.members[0]?.clearedAt;
  return clearedAt && clearedAt >= c.lastMessageAt ? 'open' : 'received';
}

// ---------------------------------------------------------------------------
// Fragments SQL : `c` la conversation, `me` ma ligne, `o` celle de l'autre membre.
// ---------------------------------------------------------------------------

function visibleTo(userId: string): Prisma.Sql {
  return Prisma.sql`
    FROM "CommunityConversationMember" me
    JOIN "CommunityConversation" c ON c."id" = me."conversationId" AND me."userId" = ${userId}
    JOIN "CommunityConversationMember" o ON o."conversationId" = c."id" AND o."userId" <> me."userId"
    JOIN "CommunityProfile" p ON p."userId" = o."userId"
      AND NOT EXISTS (
        SELECT 1 FROM "CommunityBlock" b
        WHERE (b."blockerId" = me."userId" AND b."blockedId" = o."userId")
           OR (b."blockerId" = o."userId" AND b."blockedId" = me."userId")
      )`;
}

/** Il me reste quelque chose à y lire. */
const shown = Prisma.sql`(me."clearedAt" IS NULL OR c."lastMessageAt" > me."clearedAt")`;

function isReceived(userId: string): Prisma.Sql {
  return Prisma.sql`(c."acceptedAt" IS NULL AND c."requesterId" IS DISTINCT FROM ${userId})`;
}

function hasUnread(userId: string): Prisma.Sql {
  return Prisma.sql`EXISTS (
    SELECT 1 FROM "CommunityMessage" n
    WHERE n."conversationId" = c."id" AND n."senderId" <> ${userId}
      AND (me."lastReadAt" IS NULL OR n."createdAt" > me."lastReadAt")
      AND (me."clearedAt" IS NULL OR n."createdAt" > me."clearedAt"))`;
}
