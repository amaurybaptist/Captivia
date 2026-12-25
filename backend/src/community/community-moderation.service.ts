import { Injectable, Logger } from '@nestjs/common';
import {
  CommunityContentStatus,
  CommunityModerationAction,
  CommunityModerationActionType,
  CommunityModerationTarget,
  CommunityReason,
  Prisma,
} from '@prisma/client';
import { randomInt } from 'crypto';
import { hasOtherVerifiedOperator } from '../common/operator-directory';
import { PrismaService } from '../prisma/prisma.service';
import { localizedUrl, resolveMailLocale } from '../mail/mail-locale';
import { MailService } from '../mail/mail.service';
import {
  CommunityAccessService,
  isSuspended,
} from './community-access.service';
import { CommunityActivityService } from './community-activity.service';
import { CommunityAlertsService } from './community-alerts.service';
import {
  communityContactEmail,
  hideThreshold,
  reportMinAccountAgeDays,
} from './community.config';
import {
  APPEAL_WINDOW_DAYS,
  CommunityErrorCode,
  FEED_MAX_LIMIT,
  MESSAGE_REPORT_CONTEXT,
  MODERATION_STATEMENT_MIN_LENGTH,
  NOTIFICATION_RETRY_DAYS,
  NOTIFICATION_RETRY_MAX_PER_RUN,
  REPORTS_PER_HOUR,
} from './community.constants';
import { badRequest, conflict, forbidden, notFound } from './community.errors';
import {
  APPEALABLE_ACTIONS,
  ReportedTarget,
  AUTO_HIDE_STATEMENT,
  reasonLabel,
  renderModerationDecision,
  renderReportDecision,
} from './community-mail';
import {
  OPEN_CONTENT_REPORTS,
  REOPENED,
  closeOrphanReports,
} from './community-reports';
import { afterCursor, decodeCursor, paginate } from './cursor';
import { excerpt } from './excerpt';
import { handleKey } from './handle';
import { claimHandle, holdHandle } from './handle-hold';
import { CommunityMediaService } from './media/community-media.service';
import { cleanText, hasVisibleText } from './text-filters';
import {
  AppealDto,
  ModerationDecisionDto,
  ModerationNoteDto,
  ReportDto,
  ResolveAppealDto,
  SuspendDto,
} from './dto/community.dto';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export type ContentType = 'POST' | 'COMMENT';

interface TargetInfo {
  type: ContentType;
  id: string;
  authorId: string;
  status: CommunityContentStatus;
  body: string;
  reviewedAt: Date | null;
  editedAt: Date | null;
  /** Commentaire : publication parente (statut et auteur, pour la visibilité). */
  post?: { id: string; status: CommunityContentStatus; authorId: string };
}

/** Signalements clos par une décision, et table dont ils viennent. */
interface ClosedReports {
  table: 'content' | 'user' | 'message';
  total: number;
  ids: string[];
}

/** Provenance d'un signalement dont l'auteur doit être informé. */
interface ReporterNotice {
  id: string;
  targetType: ReportedTarget;
  reason: CommunityReason;
  createdAt: Date;
  decision: { action: CommunityModerationActionType } | null;
  reporter: { email: string | null; locale: string };
}

/**
 * Lien de la page « décision » (lecture et recours) du frontend : `/communaute/decisions/:id`,
 * précédé du préfixe de locale hors français (`/en/communaute/decisions/:id`, next-intl
 * « as-needed »).
 */
export function decisionUrl(actionId: string, locale?: string | null): string {
  return localizedUrl(`/communaute/decisions/${actionId}`, locale);
}

/**
 * Signalements qui comptent dans le seuil de masquage automatique : émis par un membre (compte non
 * invité, e-mail vérifié, profil communautaire actif) dont le compte a au moins
 * COMMUNITY_REPORT_MIN_ACCOUNT_AGE_DAYS jours. Les autres restent dans la file des opérateurs.
 */
export function qualifyingReporter(
  now: Date = new Date(),
): Prisma.UserWhereInput {
  return {
    isGuest: false,
    emailVerifiedAt: { not: null },
    communityProfile: { isNot: null },
    createdAt: {
      lte: new Date(now.getTime() - reportMinAccountAgeDays() * DAY_MS),
    },
  };
}

/** Résultat d'une relance des notifications (job de maintenance). */
export interface NotificationRetryCounts {
  /** Notifications de décision envoyées aux auteurs de contenus. */
  decisions: number;
  /** Notifications de décision envoyées aux auteurs de signalements. */
  reports: number;
}

export function appealDeadline(createdAt: Date): Date {
  return new Date(createdAt.getTime() + APPEAL_WINDOW_DAYS * DAY_MS);
}

/**
 * Modération (règlement européen sur les services numériques, DSA) :
 * - signalement par tout compte connecté, motif dans une liste fermée (art. 16) ;
 * - masquage automatique au-delà de COMMUNITY_HIDE_THRESHOLD signalements distincts émis par des
 *   membres établis (`qualifyingReporter`) ; les autres signalements vont en file opérateur ;
 * - décisions des opérateurs (masquer, rétablir, supprimer, classer, suspendre), toujours motivées
 *   et notifiées à l'auteur avec les voies de recours (art. 17) ;
 * - auteurs des signalements informés de la décision (art. 16(5)) : e-mail et
 *   `GET /community/me/reports` ;
 * - recours interne gratuit pendant 6 mois, tranché par une personne (art. 20) ;
 * - journal des décisions (`CommunityModerationAction`).
 */
@Injectable()
export class CommunityModerationService {
  private readonly logger = new Logger(CommunityModerationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CommunityAccessService,
    private readonly media: CommunityMediaService,
    private readonly mail: MailService,
    private readonly activity: CommunityActivityService,
    private readonly alerts: CommunityAlertsService,
  ) {}

  // -------------------------------------------------------------------------
  // Signalements
  // -------------------------------------------------------------------------

  async report(
    reporterId: string,
    type: ContentType,
    id: string,
    dto: ReportDto,
  ): Promise<{ reported: true; alreadyReported: boolean }> {
    await this.access.loadActor(reporterId);
    const target = await this.loadTarget(type, id);
    if (!target || !(await this.isVisibleTo(target, reporterId))) {
      throw notFound();
    }
    if (target.authorId === reporterId) {
      throw badRequest(
        CommunityErrorCode.CANNOT_REPORT_OWN,
        'You cannot report your own content.',
      );
    }
    const where = type === 'POST' ? { postId: id } : { commentId: id };
    const existing = await this.prisma.communityReport.findFirst({
      where: { reporterId, ...where },
      select: { id: true, status: true, resolvedAt: true },
    });
    // Un signalement déjà tranché ne se rouvre que si le contenu a changé depuis.
    const changedSince =
      existing?.status !== 'OPEN' &&
      !!existing?.resolvedAt &&
      !!target.editedAt &&
      target.editedAt > existing.resolvedAt;
    if (existing && !changedSince) {
      return { reported: true, alreadyReported: true };
    }
    await this.enforceReportRate(reporterId);
    const data = {
      reason: dto.reason,
      details: cleanText(dto.details) || null,
      targetType: type,
      targetId: id,
    };
    if (existing) {
      await this.prisma.communityReport.update({
        where: { id: existing.id },
        data: { ...data, ...REOPENED, createdAt: new Date() },
      });
    } else if (
      !(await this.createdOnce(() =>
        this.prisma.communityReport.create({
          data: { reporterId, ...where, ...data },
        }),
      ))
    ) {
      return { reported: true, alreadyReported: true };
    }
    // Le masquage automatique envoie sa propre alerte : jamais deux messages pour un signalement.
    if (!(await this.applyThreshold(target))) this.alerts.reported();
    return { reported: true, alreadyReported: false };
  }

  /**
   * Signalement d'un membre (pseudo, avatar, comportement). Jamais de mesure automatique : la file
   * des opérateurs seulement. Un signalement déjà tranché peut être rouvert (le pseudo ou l'avatar
   * a pu changer).
   */
  async reportMember(
    reporterId: string,
    handle: string,
    dto: ReportDto,
  ): Promise<{ reported: true; alreadyReported: boolean }> {
    await this.access.loadActor(reporterId);
    const profile = await this.prisma.communityProfile.findUnique({
      where: { handleKey: handleKey(handle) },
      select: { userId: true },
    });
    // Bloquer un membre n'empêche pas de le signaler ; être bloqué par lui, si (profil invisible).
    const hidden =
      !profile ||
      (await this.prisma.communityBlock.count({
        where: { blockerId: profile.userId, blockedId: reporterId },
      })) > 0;
    if (hidden) throw notFound();
    if (profile.userId === reporterId) {
      throw badRequest(
        CommunityErrorCode.CANNOT_REPORT_OWN,
        'You cannot report yourself.',
      );
    }
    const key = { reporterId, profileUserId: profile.userId };
    const existing = await this.prisma.communityUserReport.findFirst({
      where: key,
      select: { id: true, status: true },
    });
    if (existing?.status === 'OPEN') {
      return { reported: true, alreadyReported: true };
    }
    await this.enforceReportRate(reporterId);
    const data = {
      reason: dto.reason,
      details: cleanText(dto.details) || null,
    };
    if (existing) {
      await this.prisma.communityUserReport.update({
        where: { id: existing.id },
        data: { ...data, ...REOPENED, createdAt: new Date() },
      });
    } else if (
      !(await this.createdOnce(() =>
        this.prisma.communityUserReport.create({ data: { ...key, ...data } }),
      ))
    ) {
      return { reported: true, alreadyReported: true };
    }
    this.alerts.reported();
    return { reported: true, alreadyReported: false };
  }

  /**
   * Signalement d'un message privé par son destinataire, même après un blocage. Le signalement
   * emporte une copie du message et des quelques messages qui le précèdent : c'est tout ce que
   * l'opérateur lira, il n'a aucun accès à la conversation.
   */
  async reportMessage(
    reporterId: string,
    id: string,
    dto: ReportDto,
  ): Promise<{ reported: true; alreadyReported: boolean }> {
    await this.access.loadActor(reporterId);
    const message = await this.prisma.communityMessage.findFirst({
      where: {
        id,
        conversation: { members: { some: { userId: reporterId } } },
      },
      select: {
        body: true,
        senderId: true,
        createdAt: true,
        conversationId: true,
        conversation: {
          select: {
            members: {
              where: { userId: reporterId },
              select: { clearedAt: true },
            },
          },
        },
      },
    });
    const clearedAt = message?.conversation.members[0]?.clearedAt;
    if (!message || (clearedAt && message.createdAt <= clearedAt)) {
      throw notFound();
    }
    if (message.senderId === reporterId) {
      throw badRequest(
        CommunityErrorCode.CANNOT_REPORT_OWN,
        'You cannot report your own message.',
      );
    }
    const existing = await this.prisma.communityMessageReport.count({
      where: { reporterId, messageId: id },
    });
    if (existing > 0) return { reported: true, alreadyReported: true };
    await this.enforceReportRate(reporterId);
    const before = await this.prisma.communityMessage.findMany({
      where: {
        conversationId: message.conversationId,
        createdAt: {
          lt: message.createdAt,
          ...(clearedAt ? { gt: clearedAt } : {}),
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: MESSAGE_REPORT_CONTEXT,
      select: { body: true, senderId: true, createdAt: true },
    });
    const created = await this.createdOnce(() =>
      this.prisma.communityMessageReport.create({
        data: {
          reporterId,
          senderId: message.senderId,
          messageId: id,
          body: message.body,
          sentAt: message.createdAt,
          context: before.reverse().map((m) => ({
            fromReporter: m.senderId === reporterId,
            body: m.body,
            at: m.createdAt.toISOString(),
          })),
          reason: dto.reason,
          details: cleanText(dto.details) || null,
        },
      }),
    );
    if (!created) return { reported: true, alreadyReported: true };
    this.alerts.reported();
    return { reported: true, alreadyReported: false };
  }

  /** Limite commune à tous les signalements. */
  private enforceReportRate(reporterId: string): Promise<void> {
    return this.access.enforceRate(
      async (since) => {
        const where = { reporterId, createdAt: { gt: since } };
        const counts = await Promise.all([
          this.prisma.communityReport.count({ where }),
          this.prisma.communityUserReport.count({ where }),
          this.prisma.communityMessageReport.count({ where }),
        ]);
        return counts.reduce((sum, n) => sum + n, 0);
      },
      REPORTS_PER_HOUR,
      HOUR_MS,
      'reports',
    );
  }

  /** Faux si la ligne existait déjà (deux envois simultanés du même formulaire). */
  private async createdOnce(create: () => Promise<unknown>): Promise<boolean> {
    try {
      await create();
      return true;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return false;
      }
      throw error;
    }
  }

  /**
   * Masquage automatique quand le seuil de signalements distincts ouverts est atteint. Seuls
   * comptent les signalements de membres établis (`qualifyingReporter`) : quelques comptes
   * invités ou tout juste créés ne peuvent pas masquer un contenu ; leurs signalements restent
   * dans la file des opérateurs. Vrai si le contenu vient d'être masqué.
   */
  private async applyThreshold(target: TargetInfo): Promise<boolean> {
    // Déjà examiné par un opérateur : décision humaine seulement.
    if (target.reviewedAt) return false;
    const where = {
      ...(target.type === 'POST'
        ? { postId: target.id }
        : { commentId: target.id }),
      status: 'OPEN' as const,
      reporter: qualifyingReporter(),
    };
    const open = await this.prisma.communityReport.count({ where });
    if (open < hideThreshold()) return false;
    const updated = await this.updateTarget(
      target.type,
      target.id,
      { status: 'HIDDEN_AUTO', hiddenAt: new Date() },
      { status: 'VISIBLE', reviewedAt: null },
    );
    if (updated === 0) return false; // déjà masqué (course entre deux signalements)
    await this.withdrawn(target);
    const { reporter: _qualifying, ...allOpen } = where;
    const total = await this.prisma.communityReport.count({ where: allOpen });
    const top = await this.prisma.communityReport.groupBy({
      by: ['reason'],
      where,
      _count: { _all: true },
      orderBy: { _count: { reason: 'desc' } },
      take: 1,
    });
    const action = await this.record(
      {
        action: 'AUTO_HIDE',
        targetType: target.type,
        targetId: target.id,
        subjectId: target.authorId,
        operatorId: null,
        automated: true,
        reason: top[0]?.reason ?? null,
        statement: AUTO_HIDE_STATEMENT,
        reportCount: total,
      },
      excerpt(target.body),
    );
    this.alerts.autoHidden(action.id);
    return true;
  }

  /** Contenu masqué : images retirées du stockage public, activité regroupée sans lui. */
  private async withdrawn(target: TargetInfo): Promise<void> {
    if (target.type === 'POST') await this.media.withdraw(target.id);
    else await this.activity.detachComments([target.id]);
  }

  /** Contenu de nouveau visible : images remises dans le stockage public. */
  private async republished(type: ContentType, id: string): Promise<void> {
    if (type === 'POST') await this.media.republish(id);
  }

  // -------------------------------------------------------------------------
  // Décisions des opérateurs
  // -------------------------------------------------------------------------

  /** Personne ne tranche sur son propre contenu ou son propre compte. */
  private assertNotOwnCase(operatorId: string, subjectId: string | null): void {
    if (subjectId === operatorId) {
      throw forbidden(
        CommunityErrorCode.OWN_CASE,
        'You cannot take a decision about your own content or account.',
      );
    }
  }

  /** Exposé des motifs nettoyé ; refusé s'il n'affiche pas assez de texte (espaces, invisibles). */
  private statement(raw: string): string {
    const text = cleanText(raw);
    if (
      text.length < MODERATION_STATEMENT_MIN_LENGTH ||
      !hasVisibleText(text)
    ) {
      throw badRequest(
        CommunityErrorCode.STATEMENT_REQUIRED,
        'Explain the decision in a few words.',
      );
    }
    return text;
  }

  private async targetToDecide(
    operatorId: string,
    type: ContentType,
    id: string,
  ): Promise<TargetInfo> {
    const target = await this.loadTarget(type, id);
    if (!target) throw notFound();
    this.assertNotOwnCase(operatorId, target.authorId);
    return target;
  }

  private async memberToDecide(operatorId: string, handle: string) {
    const profile = await this.prisma.communityProfile.findUnique({
      where: { handleKey: handleKey(handle) },
      select: {
        userId: true,
        handle: true,
        handleKey: true,
        bio: true,
        avatar: { select: { key: true } },
        user: { select: { locale: true } },
      },
    });
    if (!profile) throw notFound();
    this.assertNotOwnCase(operatorId, profile.userId);
    return profile;
  }

  async hide(
    operatorId: string,
    type: ContentType,
    id: string,
    dto: ModerationDecisionDto,
  ) {
    const statement = this.statement(dto.statement);
    const target = await this.targetToDecide(operatorId, type, id);
    await this.updateTarget(type, id, {
      status: 'HIDDEN_MODERATOR',
      hiddenAt: new Date(),
      reviewedAt: new Date(),
    });
    await this.withdrawn(target);
    const closed = await this.closeReports(type, id, 'ACTIONED');
    const action = await this.record(
      {
        action: 'HIDE',
        targetType: type,
        targetId: id,
        subjectId: target.authorId,
        operatorId,
        reason: dto.reason,
        statement,
        reportCount: closed.total,
      },
      excerpt(target.body),
    );
    await this.decideReports(closed, action);
    return this.present(action);
  }

  async restore(
    operatorId: string,
    type: ContentType,
    id: string,
    dto: ModerationNoteDto,
  ) {
    const statement = this.statement(dto.statement);
    const target = await this.targetToDecide(operatorId, type, id);
    await this.updateTarget(type, id, {
      status: 'VISIBLE',
      hiddenAt: null,
      reviewedAt: new Date(),
    });
    await this.republished(type, id);
    const closed = await this.closeReports(type, id, 'DISMISSED');
    const action = await this.record(
      {
        action: 'RESTORE',
        targetType: type,
        targetId: id,
        subjectId: target.authorId,
        operatorId,
        statement,
        reportCount: closed.total,
      },
      // Un contenu jamais masqué n'a rien à « rétablir » : pas de notification inutile.
      target.status === 'VISIBLE' ? false : excerpt(target.body),
    );
    await this.decideReports(closed, action);
    return this.present(action);
  }

  /**
   * Classement sans suite des signalements ouverts ; le contenu ne sera plus masqué automatiquement.
   * Refusé sur un contenu masqué : les signalants liraient « contenu conservé » alors qu'il ne
   * s'affiche plus. Il se rétablit, ou reste masqué par une décision motivée.
   */
  async dismiss(
    operatorId: string,
    type: ContentType,
    id: string,
    dto: ModerationNoteDto,
  ) {
    const statement = this.statement(dto.statement);
    const target = await this.targetToDecide(operatorId, type, id);
    const reviewed = await this.updateTarget(
      type,
      id,
      { reviewedAt: new Date() },
      { status: 'VISIBLE' },
    );
    if (reviewed === 0) {
      throw conflict(
        CommunityErrorCode.CONTENT_HIDDEN,
        'This content is hidden: restore it, or keep it hidden with a reason.',
      );
    }
    const closed = await this.closeReports(type, id, 'DISMISSED');
    const action = await this.record(
      {
        action: 'DISMISS',
        targetType: type,
        targetId: id,
        subjectId: target.authorId,
        operatorId,
        statement,
        reportCount: closed.total,
      },
      false,
    );
    await this.decideReports(closed, action);
    return this.present(action);
  }

  async remove(
    operatorId: string,
    type: ContentType,
    id: string,
    dto: ModerationDecisionDto,
  ) {
    const statement = this.statement(dto.statement);
    const target = await this.targetToDecide(operatorId, type, id);
    // Décision consignée et notifiée AVANT la suppression : les signalements perdent ensuite leur
    // lien vers le contenu (mais gardent `targetType` et `targetId`).
    const closed = await this.closeReports(type, id, 'ACTIONED');
    const action = await this.record(
      {
        action: 'DELETE',
        targetType: type,
        targetId: id,
        subjectId: target.authorId,
        operatorId,
        reason: dto.reason,
        statement,
        reportCount: closed.total,
      },
      excerpt(target.body),
    );
    await this.decideReports(closed, action);
    if (type === 'POST') {
      const media = await this.prisma.communityMedia.findMany({
        where: { postId: id },
        select: { key: true },
      });
      await this.prisma.communityPost.deleteMany({ where: { id } });
      // Fichiers supprimés du stockage : l'URL publique cesse de fonctionner.
      await this.media.purgeKeys(media.map((m) => m.key));
    } else {
      await this.activity.detachComments([id]);
      await this.prisma.communityComment.deleteMany({ where: { id } });
    }
    await closeOrphanReports(this.prisma);
    return this.present(action);
  }

  async suspend(operatorId: string, handle: string, dto: SuspendDto) {
    const statement = this.statement(dto.statement);
    const profile = await this.memberToDecide(operatorId, handle);
    return this.suspendAccount(operatorId, profile.userId, dto, statement);
  }

  /**
   * Suspension de l'auteur d'un message signalé, tranché ou non : reste possible après son départ,
   * quand son pseudo ne mène plus nulle part. Le signalement garde son état.
   */
  async suspendMessageSender(
    operatorId: string,
    reportId: string,
    dto: SuspendDto,
  ) {
    const statement = this.statement(dto.statement);
    const report = await this.prisma.communityMessageReport.findUnique({
      where: { id: reportId },
      select: { senderId: true },
    });
    if (!report?.senderId) throw notFound();
    this.assertNotOwnCase(operatorId, report.senderId);
    return this.suspendAccount(operatorId, report.senderId, dto, statement);
  }

  private async suspendAccount(
    operatorId: string,
    userId: string,
    dto: SuspendDto,
    statement: string,
  ) {
    const until = new Date(Date.now() + dto.days * DAY_MS);
    await this.setSuspension(userId, until);
    return this.decideMember(userId, 'ACTIONED', {
      action: 'SUSPEND',
      targetId: userId,
      operatorId,
      reason: dto.reason,
      statement,
      suspendedUntil: until,
    });
  }

  async unsuspend(operatorId: string, handle: string, dto: ModerationNoteDto) {
    const statement = this.statement(dto.statement);
    const profile = await this.memberToDecide(operatorId, handle);
    return this.lift(operatorId, profile.userId, statement);
  }

  /**
   * Levée de la suspension prononcée par une décision du journal : reste possible après le départ
   * du membre, dont le pseudo ne mène plus nulle part mais dont le compte reste suspendu.
   */
  async unsuspendByDecision(
    operatorId: string,
    actionId: string,
    dto: ModerationNoteDto,
  ) {
    const statement = this.statement(dto.statement);
    const action = await this.prisma.communityModerationAction.findUnique({
      where: { id: actionId },
      select: {
        action: true,
        subjectId: true,
        subject: { select: { communitySuspendedUntil: true } },
      },
    });
    if (
      action?.action !== 'SUSPEND' ||
      !action.subjectId ||
      !isSuspended(action.subject?.communitySuspendedUntil)
    ) {
      throw notFound();
    }
    this.assertNotOwnCase(operatorId, action.subjectId);
    return this.lift(operatorId, action.subjectId, statement);
  }

  private async lift(operatorId: string, userId: string, statement: string) {
    await this.setSuspension(userId, null);
    return this.present(
      await this.record(
        {
          action: 'UNSUSPEND',
          targetType: 'USER',
          targetId: userId,
          subjectId: userId,
          operatorId,
          statement,
        },
        null,
      ),
    );
  }

  /** Avatar retiré : l'image est effacée, le membre peut en choisir une autre. */
  async removeAvatar(
    operatorId: string,
    handle: string,
    dto: ModerationDecisionDto,
  ) {
    const statement = this.statement(dto.statement);
    const profile = await this.memberToDecide(operatorId, handle);
    if (!profile.avatar) throw notFound('This member has no avatar');
    await this.prisma.communityProfile.update({
      where: { userId: profile.userId },
      data: { avatarMediaId: null },
    });
    await this.media.purgeKeys([profile.avatar.key]);
    return this.decideMember(profile.userId, 'ACTIONED', {
      action: 'DELETE',
      targetId: profile.userId,
      operatorId,
      reason: dto.reason,
      statement,
    });
  }

  /** Présentation retirée : le membre peut en écrire une autre. */
  async removeBio(
    operatorId: string,
    handle: string,
    dto: ModerationDecisionDto,
  ) {
    const statement = this.statement(dto.statement);
    const profile = await this.memberToDecide(operatorId, handle);
    if (!profile.bio) throw notFound('This member has no bio');
    await this.prisma.communityProfile.update({
      where: { userId: profile.userId },
      data: { bio: null },
    });
    return this.decideMember(
      profile.userId,
      'ACTIONED',
      {
        action: 'DELETE',
        targetType: 'BIO',
        targetId: profile.userId,
        operatorId,
        reason: dto.reason,
        statement,
      },
      excerpt(profile.bio),
    );
  }

  /** Message signalé supprimé pour ses deux lecteurs ; son auteur est prévenu et peut contester. */
  async removeMessage(
    operatorId: string,
    reportId: string,
    dto: ModerationDecisionDto,
  ) {
    const statement = this.statement(dto.statement);
    const report = await this.claimMessageReport(
      operatorId,
      reportId,
      'ACTIONED',
    );
    const action = await this.record(
      {
        action: 'DELETE',
        targetType: 'MESSAGE',
        targetId: reportId,
        subjectId: report.senderId,
        operatorId,
        reason: dto.reason,
        statement,
        reportCount: 1,
      },
      excerpt(report.body),
    );
    if (report.messageId) {
      await this.prisma.communityMessage.deleteMany({
        where: { id: report.messageId },
      });
    }
    await this.decideReports(
      { table: 'message', total: 1, ids: [reportId] },
      action,
    );
    return this.present(action);
  }

  /** Signalement d'un message classé sans suite ; son auteur n'en est pas informé. */
  async dismissMessage(
    operatorId: string,
    reportId: string,
    dto: ModerationNoteDto,
  ) {
    const statement = this.statement(dto.statement);
    const report = await this.claimMessageReport(
      operatorId,
      reportId,
      'DISMISSED',
    );
    const action = await this.record(
      {
        action: 'DISMISS',
        targetType: 'MESSAGE',
        targetId: reportId,
        subjectId: report.senderId,
        operatorId,
        statement,
        reportCount: 1,
      },
      false,
    );
    await this.decideReports(
      { table: 'message', total: 1, ids: [reportId] },
      action,
    );
    return this.present(action);
  }

  /** Clôt le signalement ; 404 s'il est déjà tranché (deux opérateurs en même temps). */
  private async claimMessageReport(
    operatorId: string,
    id: string,
    status: 'ACTIONED' | 'DISMISSED',
  ) {
    const report = await this.prisma.communityMessageReport.findFirst({
      where: { id, status: 'OPEN' },
      select: { senderId: true, messageId: true, body: true },
    });
    if (!report) throw notFound();
    this.assertNotOwnCase(operatorId, report.senderId);
    const claimed = await this.prisma.communityMessageReport.updateMany({
      where: { id, status: 'OPEN' },
      data: { status, resolvedAt: new Date() },
    });
    if (claimed.count !== 1) throw notFound();
    return report;
  }

  /**
   * Pseudo remplacé par un pseudo provisoire. L'ancien est retenu pendant la durée du recours, sans
   * titulaire : ni le membre ni personne d'autre ne peut le reprendre, sauf recours accueilli.
   */
  async resetHandle(
    operatorId: string,
    handle: string,
    dto: ModerationDecisionDto,
  ) {
    const statement = this.statement(dto.statement);
    const profile = await this.memberToDecide(operatorId, handle);
    const now = new Date();
    const next = await this.temporaryHandle(profile.user.locale);
    await this.prisma.$transaction(async (tx) => {
      await tx.communityProfile.update({
        where: { userId: profile.userId },
        data: { handle: next, handleKey: handleKey(next) },
      });
      await holdHandle(tx, profile.handleKey, null, now, APPEAL_WINDOW_DAYS);
    });
    return {
      ...(await this.decideMember(profile.userId, 'ACTIONED', {
        action: 'HIDE',
        targetId: profile.handle,
        operatorId,
        reason: dto.reason,
        statement,
      })),
      handle: next,
    };
  }

  /** Signalements d'un membre classés sans suite ; le membre n'en est pas informé. */
  async dismissMember(
    operatorId: string,
    handle: string,
    dto: ModerationNoteDto,
  ) {
    const statement = this.statement(dto.statement);
    const profile = await this.memberToDecide(operatorId, handle);
    return this.decideMember(
      profile.userId,
      'DISMISSED',
      {
        action: 'DISMISS',
        targetId: profile.userId,
        operatorId,
        statement,
      },
      false,
    );
  }

  /** Clôt les signalements du membre, consigne la décision, prévient les intéressés. */
  private async decideMember(
    userId: string,
    outcome: 'ACTIONED' | 'DISMISSED',
    data: Omit<
      Prisma.CommunityModerationActionUncheckedCreateInput,
      'targetType' | 'subjectId' | 'reportCount'
    > & { targetType?: 'USER' | 'BIO' },
    excerptOrSkip: string | null | false = null,
  ) {
    const closed = await this.closeMemberReports(userId, outcome);
    const action = await this.record(
      {
        targetType: 'USER',
        ...data,
        subjectId: userId,
        reportCount: closed.total,
      },
      excerptOrSkip,
    );
    await this.decideReports(closed, action);
    return this.present(action);
  }

  private async temporaryHandle(locale: string): Promise<string> {
    const prefix = TEMPORARY_HANDLE_PREFIX[resolveMailLocale(locale)];
    for (;;) {
      const suffix = Array.from(
        { length: 6 },
        () => HANDLE_ALPHABET[randomInt(HANDLE_ALPHABET.length)],
      ).join('');
      const handle = `${prefix}_${suffix}`;
      const taken = await this.prisma.communityProfile.count({
        where: { handleKey: handle },
      });
      if (taken === 0) return handle;
    }
  }

  // -------------------------------------------------------------------------
  // Files de travail des opérateurs
  // -------------------------------------------------------------------------

  /** Nombre d'éléments par file (compteurs des onglets et de la navigation). */
  async counts() {
    const hidden = { status: { not: 'VISIBLE' as const } };
    const [pending, posts, comments] = await Promise.all([
      this.alerts.pending(),
      this.prisma.communityPost.count({ where: hidden }),
      this.prisma.communityComment.count({ where: hidden }),
    ]);
    return { ...pending, hidden: posts + comments };
  }

  /** Contenus visés par des signalements ouverts, du plus ancien signalement au plus récent. */
  async queue(operatorId: string, limit = FEED_MAX_LIMIT, offset = 0) {
    const groups = await this.prisma.communityReport.groupBy({
      by: ['postId', 'commentId'],
      where: OPEN_CONTENT_REPORTS,
      _count: { _all: true },
      _min: { createdAt: true },
      orderBy: { _min: { createdAt: 'asc' } },
      take: limit + 1,
      skip: offset,
    });
    const items = await Promise.all(
      groups.slice(0, limit).map(async (g) => {
        const type: ContentType = g.postId ? 'POST' : 'COMMENT';
        const id = (g.postId ?? g.commentId)!;
        const where = {
          ...(g.postId ? { postId: id } : { commentId: id }),
          status: 'OPEN' as const,
        };
        const [content, reasons, details] = await Promise.all([
          this.operatorContent(operatorId, type, id),
          this.prisma.communityReport.groupBy({
            by: ['reason'],
            where,
            _count: { _all: true },
          }),
          this.prisma.communityReport.findMany({
            where: { ...where, details: { not: null } },
            ...REPORT_DETAILS,
          }),
        ]);
        return (
          content && {
            ...content,
            openReports: g._count._all,
            firstReportedAt: g._min.createdAt,
            reasons: countByReason(reasons),
            details,
          }
        );
      }),
    );
    return {
      items: items.filter((x) => x !== null),
      ...offsetPage(groups.length, limit, offset),
    };
  }

  /** Membres visés par des signalements ouverts, du plus ancien signalement au plus récent. */
  async members(operatorId: string, limit = FEED_MAX_LIMIT, offset = 0) {
    const groups = await this.prisma.communityUserReport.groupBy({
      by: ['profileUserId'],
      where: { status: 'OPEN' },
      _count: { _all: true },
      _min: { createdAt: true },
      orderBy: { _min: { createdAt: 'asc' } },
      take: limit + 1,
      skip: offset,
    });
    const items = await Promise.all(
      groups.slice(0, limit).map(async (g) => {
        const where = {
          profileUserId: g.profileUserId,
          status: 'OPEN' as const,
        };
        const [profile, reasons, details, decisions, suspension] =
          await Promise.all([
            this.prisma.communityProfile.findUnique({
              where: { userId: g.profileUserId },
              select: {
                handle: true,
                createdAt: true,
                bio: true,
                avatar: { select: { key: true } },
              },
            }),
            this.prisma.communityUserReport.groupBy({
              by: ['reason'],
              where,
              _count: { _all: true },
            }),
            this.prisma.communityUserReport.findMany({
              where: { ...where, details: { not: null } },
              ...REPORT_DETAILS,
            }),
            this.pastDecisions(g.profileUserId),
            this.prisma.user.findUnique({
              where: { id: g.profileUserId },
              select: { communitySuspendedUntil: true },
            }),
          ]);
        const until = suspension?.communitySuspendedUntil;
        return (
          profile && {
            handle: profile.handle,
            avatarUrl: profile.avatar
              ? this.media.url(profile.avatar.key)
              : null,
            bio: profile.bio,
            memberSince: profile.createdAt,
            suspendedUntil: isSuspended(until) ? until : null,
            isMe: g.profileUserId === operatorId,
            openReports: g._count._all,
            firstReportedAt: g._min.createdAt,
            reasons: countByReason(reasons),
            details,
            decisions,
          }
        );
      }),
    );
    return {
      items: items.filter((x) => x !== null),
      ...offsetPage(groups.length, limit, offset),
    };
  }

  /** Mesures déjà prises envers un membre, les cinq dernières. */
  private pastDecisions(subjectId: string) {
    return this.prisma.communityModerationAction.findMany({
      where: {
        subjectId,
        action: { notIn: ['DISMISS', 'RESTORE', 'UNSUSPEND'] },
      },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: {
        id: true,
        action: true,
        targetType: true,
        reason: true,
        createdAt: true,
      },
    });
  }

  /**
   * Messages privés signalés, du plus ancien signalement au plus récent. `id` est celui du
   * signalement : rien ici ne mène à la conversation.
   */
  async messages(operatorId: string, limit = FEED_MAX_LIMIT, offset = 0) {
    const rows = await this.prisma.communityMessageReport.findMany({
      where: { status: 'OPEN' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      skip: offset,
      select: {
        ...REPORTED_MESSAGE,
        id: true,
        senderId: true,
        reason: true,
        details: true,
        createdAt: true,
        sender: {
          select: {
            communitySuspendedUntil: true,
            communityProfile: { select: { handle: true } },
          },
        },
      },
    });
    return {
      items: await Promise.all(
        rows.slice(0, limit).map(async (r) => {
          const until = r.sender?.communitySuspendedUntil;
          return {
            id: r.id,
            body: r.body,
            sentAt: r.sentAt,
            context: r.context,
            reason: r.reason,
            details: r.details,
            reportedAt: r.createdAt,
            senderHandle: r.sender?.communityProfile?.handle ?? null,
            suspendedUntil: isSuspended(until) ? until : null,
            isMe: r.senderId === operatorId,
            decisions: r.senderId ? await this.pastDecisions(r.senderId) : [],
          };
        }),
      ),
      ...offsetPage(rows.length, limit, offset),
    };
  }

  /** Contenus masqués (automatiquement ou par un opérateur), les plus récents d'abord. */
  async hidden(operatorId: string, limit = FEED_MAX_LIMIT, offset = 0) {
    const query = {
      where: { status: { not: 'VISIBLE' as const } },
      orderBy: [{ hiddenAt: 'desc' as const }, { id: 'desc' as const }],
      take: offset + limit + 1,
      select: { id: true, hiddenAt: true },
    };
    const [posts, comments] = await Promise.all([
      this.prisma.communityPost.findMany(query),
      this.prisma.communityComment.findMany(query),
    ]);
    const rows = [
      ...posts.map((r) => ({ ...r, type: 'POST' as const })),
      ...comments.map((r) => ({ ...r, type: 'COMMENT' as const })),
    ]
      .sort(
        (a, b) =>
          (b.hiddenAt?.getTime() ?? 0) - (a.hiddenAt?.getTime() ?? 0) ||
          b.id.localeCompare(a.id),
      )
      .slice(offset, offset + limit + 1);
    const items = await Promise.all(
      rows
        .slice(0, limit)
        .map((r) => this.operatorContent(operatorId, r.type, r.id)),
    );
    return {
      items: items.filter((x) => x !== null),
      ...offsetPage(rows.length, limit, offset),
    };
  }

  /** Journal des décisions (curseur, plus récentes d'abord). */
  async log(operatorId: string, cursorRaw: string | undefined, limit: number) {
    const cursor = decodeCursor(cursorRaw);
    const rows = await this.prisma.communityModerationAction.findMany({
      where: afterCursor(cursor),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      include: {
        subject: {
          select: {
            communitySuspendedUntil: true,
            communityProfile: { select: { handle: true } },
          },
        },
        operator: {
          select: { communityProfile: { select: { handle: true } } },
        },
      },
    });
    const page = paginate(rows, limit);
    return {
      items: page.items.map((a) => ({
        ...this.present(a),
        targetId: a.targetId,
        subjectHandle: a.subject?.communityProfile?.handle ?? null,
        operatorHandle: a.operator?.communityProfile?.handle ?? null,
        operatorId: a.operatorId,
        reportCount: a.reportCount,
        notifiedAt: a.notifiedAt,
        appealText: a.appealText,
        /** Suspension encore en cours, prononcée par cette décision : l'opérateur peut la lever. */
        canLift:
          a.action === 'SUSPEND' &&
          a.subjectId !== operatorId &&
          isSuspended(a.subject?.communitySuspendedUntil) &&
          a.subject?.communitySuspendedUntil?.getTime() ===
            a.suspendedUntil?.getTime(),
      })),
      nextCursor: page.nextCursor,
    };
  }

  /** Recours en attente (les plus anciens d'abord). */
  async pendingAppeals(operatorId: string, limit = FEED_MAX_LIMIT, offset = 0) {
    const [rows, others] = await Promise.all([
      this.prisma.communityModerationAction.findMany({
        where: { appealStatus: 'PENDING' },
        orderBy: [{ appealedAt: 'asc' }, { id: 'asc' }],
        take: limit + 1,
        skip: offset,
        include: {
          subject: {
            select: { communityProfile: { select: { handle: true } } },
          },
          messageReports: { take: 1, select: REPORTED_MESSAGE },
        },
      }),
      hasOtherVerifiedOperator(this.prisma, operatorId),
    ]);
    return {
      items: await Promise.all(
        rows.slice(0, limit).map(async (a) => ({
          ...this.present(a),
          targetId: a.targetId,
          subjectHandle: a.subject?.communityProfile?.handle ?? null,
          appealText: a.appealText,
          appealedAt: a.appealedAt,
          content: isContent(a.targetType)
            ? await this.operatorContent(operatorId, a.targetType, a.targetId)
            : null,
          /** Copie jointe au signalement, seul texte d'un message privé lisible ici. */
          message: a.messageReports[0] ?? null,
          /** Ce qui empêche cet opérateur de trancher, ou null. */
          blockedBy:
            a.subjectId === operatorId
              ? ('OWN_CASE' as const)
              : a.operatorId === operatorId && others
                ? ('SAME_OPERATOR' as const)
                : null,
        })),
      ),
      ...offsetPage(rows.length, limit, offset),
    };
  }

  /**
   * Réponse à un recours. Un autre opérateur que l'auteur de la décision la donne dès qu'il en
   * existe un ; seul, un opérateur réexamine sa propre décision, et l'application ne promet au
   * membre qu'un examen par une personne.
   */
  async resolveAppeal(
    operatorId: string,
    actionId: string,
    dto: ResolveAppealDto,
  ) {
    const statement = this.statement(dto.statement);
    const pending = await this.prisma.communityModerationAction.findFirst({
      where: { id: actionId, appealStatus: 'PENDING' },
      select: { operatorId: true, subjectId: true },
    });
    if (!pending) throw notFound();
    this.assertNotOwnCase(operatorId, pending.subjectId);
    if (pending.operatorId === operatorId) {
      if (await hasOtherVerifiedOperator(this.prisma, operatorId)) {
        throw forbidden(
          CommunityErrorCode.APPEAL_SAME_OPERATOR,
          'Another operator must review this appeal.',
        );
      }
      this.logger.warn(
        `Recours ${actionId} tranché par l'opérateur qui avait pris la décision : aucun autre opérateur vérifié.`,
      );
    }
    // Transition atomique PENDING → issue : une seule requête concurrente l'emporte ; elle seule
    // annule la décision et notifie l'auteur (ni double rétablissement ni double e-mail).
    const res = await this.prisma.communityModerationAction.updateMany({
      where: { id: actionId, appealStatus: 'PENDING' },
      data: {
        appealStatus: dto.outcome,
        appealResolvedAt: new Date(),
        appealStatement: statement,
      },
    });
    if (res.count !== 1) throw notFound();
    const updated =
      await this.prisma.communityModerationAction.findUniqueOrThrow({
        where: { id: actionId },
      });
    if (dto.outcome === 'REVERSED') {
      await this.revert(updated, operatorId, statement);
    }
    await this.notify(updated, null, dto.outcome);
    return this.present(updated);
  }

  /** Annule l'effet d'une décision contestée avec succès (si le contenu existe encore). */
  private async revert(
    action: CommunityModerationAction,
    operatorId: string,
    statement: string,
  ): Promise<void> {
    if (
      (action.action === 'HIDE' || action.action === 'AUTO_HIDE') &&
      isContent(action.targetType)
    ) {
      const type = action.targetType;
      const n = await this.updateTarget(
        type,
        action.targetId,
        { status: 'VISIBLE', hiddenAt: null, reviewedAt: new Date() },
        { status: { not: 'VISIBLE' } },
      );
      if (n > 0) {
        await this.republished(type, action.targetId);
        const closed = await this.closeReports(
          type,
          action.targetId,
          'DISMISSED',
        );
        const restore = await this.prisma.communityModerationAction.create({
          data: {
            action: 'RESTORE',
            targetType: type,
            targetId: action.targetId,
            subjectId: action.subjectId,
            operatorId,
            statement,
            reportCount: closed.total,
            // La réponse au recours tient lieu de notification.
            notifiedAt: new Date(),
          },
        });
        await this.decideReports(closed, restore);
      }
    } else if (action.action === 'HIDE' && action.subjectId) {
      await this.giveHandleBack(action, operatorId, statement);
    } else if (action.action === 'SUSPEND' && action.subjectId) {
      // Seulement la suspension contestée : une autre, prononcée depuis, reste en vigueur.
      const n = await this.prisma.user.updateMany({
        where: {
          id: action.subjectId,
          communitySuspendedUntil: action.suspendedUntil ?? { not: null },
        },
        data: { communitySuspendedUntil: null },
      });
      if (n.count > 0) {
        await this.prisma.communityProfile.updateMany({
          where: { userId: action.subjectId },
          data: { suspendedUntil: null },
        });
        await this.prisma.communityModerationAction.create({
          data: {
            action: 'UNSUSPEND',
            targetType: 'USER',
            targetId: action.targetId,
            subjectId: action.subjectId,
            operatorId,
            statement,
            notifiedAt: new Date(),
          },
        });
      }
    }
    // DELETE : contenu ou avatar effacé ; l'annulation est consignée et notifiée à son auteur, qui
    // peut le publier de nouveau.
  }

  /** Recours accueilli contre un remplacement de pseudo : l'ancien pseudo revient à son titulaire. */
  private async giveHandleBack(
    action: CommunityModerationAction,
    operatorId: string,
    statement: string,
  ): Promise<void> {
    const userId = action.subjectId!;
    const handle = action.targetId;
    const key = handleKey(handle);
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const profile = await tx.communityProfile.findUnique({
        where: { userId },
        select: { handleKey: true },
      });
      await tx.communityHandleHold.deleteMany({
        where: { handleKey: key, userId: null },
      });
      if (profile) {
        await claimHandle(tx, key, userId, now);
        await tx.communityProfile.update({
          where: { userId },
          data: { handle, handleKey: key },
        });
      } else {
        // Parti entre-temps : le pseudo l'attend, comme après tout départ.
        await holdHandle(tx, key, userId, now);
      }
      await tx.communityModerationAction.create({
        data: {
          action: 'RESTORE',
          targetType: 'USER',
          targetId: handle,
          subjectId: userId,
          operatorId,
          statement,
          notifiedAt: now,
        },
      });
    });
  }

  // -------------------------------------------------------------------------
  // Côté auteur : décisions reçues et recours
  // -------------------------------------------------------------------------

  async myDecisions(
    userId: string,
    cursorRaw: string | undefined,
    limit: number,
  ) {
    const cursor = decodeCursor(cursorRaw);
    const rows = await this.prisma.communityModerationAction.findMany({
      where: {
        subjectId: userId,
        action: { not: 'DISMISS' },
        ...afterCursor(cursor),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const page = paginate(rows, limit);
    const existing = await this.existingTargets(page.items);
    return {
      items: page.items.map((a) => this.presentToSubject(a, existing)),
      nextCursor: page.nextCursor,
      contactEmail: communityContactEmail(),
    };
  }

  async myDecision(userId: string, actionId: string) {
    const action = await this.prisma.communityModerationAction.findFirst({
      where: { id: actionId, subjectId: userId, action: { not: 'DISMISS' } },
    });
    if (!action) throw notFound();
    const existing = await this.existingTargets([action]);
    return {
      ...this.presentToSubject(action, existing),
      contactEmail: communityContactEmail(),
    };
  }

  /**
   * Identifiants (publications, commentaires) des contenus visés qui existent encore. Une seule
   * requête par type pour toute la page.
   */
  private async existingTargets(
    actions: CommunityModerationAction[],
  ): Promise<Set<string>> {
    const ids = (type: 'POST' | 'COMMENT') =>
      actions.filter((a) => a.targetType === type).map((a) => a.targetId);
    const [posts, comments] = await Promise.all([
      this.prisma.communityPost.findMany({
        where: { id: { in: ids('POST') } },
        select: { id: true },
      }),
      this.prisma.communityComment.findMany({
        where: { id: { in: ids('COMMENT') } },
        select: { id: true },
      }),
    ]);
    return new Set([...posts, ...comments].map((r) => r.id));
  }

  /**
   * Décision vue par son destinataire. `target` dit toujours de quoi il s'agit (publication,
   * commentaire, profil) et si le contenu existe encore ; une fois supprimé, `targetId` passe à
   * null. Le contenu lui-même n'est jamais renvoyé (la décision ne conserve pas d'extrait) : le
   * motif de la décision et l'exposé des motifs en tiennent lieu.
   */
  private presentToSubject(
    a: CommunityModerationAction,
    existing: ReadonlySet<string>,
  ) {
    const exists =
      a.targetType === 'USER' ||
      a.targetType === 'BIO' ||
      existing.has(a.targetId);
    const view = this.present(a);
    return {
      ...view,
      targetId: exists ? view.targetId : null,
      target: { type: a.targetType, exists },
    };
  }

  async appeal(userId: string, actionId: string, dto: AppealDto) {
    const action = await this.prisma.communityModerationAction.findFirst({
      where: { id: actionId, subjectId: userId },
    });
    if (!action) throw notFound();
    if (!this.canAppeal(action)) {
      throw badRequest(
        CommunityErrorCode.APPEAL_NOT_ALLOWED,
        'This decision cannot be appealed (already appealed, not appealable, or deadline passed).',
      );
    }
    const text = cleanText(dto.text);
    if (!hasVisibleText(text)) {
      throw badRequest(
        CommunityErrorCode.STATEMENT_REQUIRED,
        'Explain why you contest this decision.',
      );
    }
    const res = await this.prisma.communityModerationAction.updateMany({
      where: { id: actionId, appealStatus: 'NONE' },
      data: {
        appealStatus: 'PENDING',
        appealText: text,
        appealedAt: new Date(),
      },
    });
    if (res.count === 0) {
      throw badRequest(
        CommunityErrorCode.APPEAL_NOT_ALLOWED,
        'This decision has already been appealed.',
      );
    }
    if (action.targetType === 'USER' && action.action === 'HIDE') {
      // Pseudo contesté : retenu le temps de l'examen, même si le recours arrive le dernier jour.
      await this.prisma.communityHandleHold.updateMany({
        where: { handleKey: handleKey(action.targetId), userId: null },
        data: {
          expiresAt: new Date(Date.now() + APPEAL_WINDOW_DAYS * DAY_MS),
        },
      });
    }
    this.alerts.appealed(actionId);
    return this.myDecision(userId, actionId);
  }

  /**
   * Mes signalements (DSA art. 16(5)), contenus, membres et messages confondus : statut (OPEN, ACTIONED,
   * DISMISSED) et décision prise, sans exposé des motifs ni identité de l'auteur du contenu. Un
   * contenu supprimé depuis reste dans l'historique (`targetId` null).
   */
  async myReports(
    userId: string,
    cursorRaw: string | undefined,
    limit: number,
  ) {
    await this.access.loadActor(userId);
    const query = {
      where: { reporterId: userId, ...afterCursor(decodeCursor(cursorRaw)) },
      orderBy: [{ createdAt: 'desc' as const }, { id: 'desc' as const }],
      take: limit + 1,
    };
    const select = {
      id: true,
      reason: true,
      status: true,
      createdAt: true,
      resolvedAt: true,
      decision: { select: { action: true, reason: true, createdAt: true } },
    };
    const [contents, members, messages] = await Promise.all([
      this.prisma.communityReport.findMany({
        ...query,
        select: { ...select, postId: true, commentId: true, targetType: true },
      }),
      this.prisma.communityUserReport.findMany({
        ...query,
        select: {
          ...select,
          profile: {
            select: { communityProfile: { select: { handle: true } } },
          },
        },
      }),
      this.prisma.communityMessageReport.findMany({
        ...query,
        select: {
          ...select,
          messageId: true,
          sender: {
            select: { communityProfile: { select: { handle: true } } },
          },
        },
      }),
    ]);
    const rows = [
      ...contents.map(({ postId, commentId, targetType, ...r }) => ({
        ...r,
        targetType: targetType ?? (postId ? 'POST' : 'COMMENT'),
        targetId: postId ?? commentId,
        targetHandle: null as string | null,
        exists: (postId ?? commentId) !== null,
      })),
      ...members.map(({ profile, ...r }) => ({
        ...r,
        targetType: 'USER' as const,
        targetId: null as string | null,
        targetHandle: profile.communityProfile?.handle ?? null,
        exists: profile.communityProfile !== null,
      })),
      ...messages.map(({ sender, messageId, ...r }) => ({
        ...r,
        targetType: 'MESSAGE' as const,
        targetId: null as string | null,
        targetHandle: sender?.communityProfile?.handle ?? null,
        exists: messageId !== null,
      })),
    ].sort(
      (a, b) =>
        b.createdAt.getTime() - a.createdAt.getTime() || (b.id > a.id ? 1 : -1),
    );
    const page = paginate(rows, limit);
    return {
      items: page.items.map((r) => ({
        id: r.id,
        targetType: r.targetType,
        targetId: r.targetId,
        targetHandle: r.targetHandle,
        /** Faux : contenu supprimé, membre parti. */
        targetExists: r.exists,
        reason: r.reason,
        reasonLabel: reasonLabel(r.reason, 'en'),
        status: r.status,
        createdAt: r.createdAt,
        resolvedAt: r.resolvedAt,
        decision: r.decision
          ? {
              action: r.decision.action,
              contentRemoved: REMOVING_ACTIONS.includes(r.decision.action),
              reason: r.decision.reason,
              reasonLabel: reasonLabel(r.decision.reason, 'en'),
              decidedAt: r.decision.createdAt,
            }
          : null,
      })),
      nextCursor: page.nextCursor,
      contactEmail: communityContactEmail(),
    };
  }

  // -------------------------------------------------------------------------
  // Relance des notifications (job de maintenance)
  // -------------------------------------------------------------------------

  /**
   * Relance les notifications en échec de moins de NOTIFICATION_RETRY_DAYS jours (au plus
   * NOTIFICATION_RETRY_MAX_PER_RUN par catégorie) : décisions dont l'auteur n'a pas été notifié
   * (`notificationPending`), décisions non notifiées aux auteurs des signalements (`notifiedAt`
   * NULL). Un masquage devenu sans objet (contenu rétabli ou supprimé entre-temps) n'est plus
   * envoyé.
   */
  async retryNotifications(
    now: Date = new Date(),
  ): Promise<NotificationRetryCounts> {
    const since = new Date(now.getTime() - NOTIFICATION_RETRY_DAYS * DAY_MS);
    let decisions = 0;
    const pending = await this.prisma.communityModerationAction.findMany({
      where: { notificationPending: true, createdAt: { gte: since } },
      orderBy: { createdAt: 'asc' },
      take: NOTIFICATION_RETRY_MAX_PER_RUN,
    });
    for (const action of pending) {
      let body: string | null = null;
      if (action.targetType === 'MESSAGE') {
        const report = await this.prisma.communityMessageReport.findFirst({
          where: { decisionId: action.id },
          select: { body: true },
        });
        body = report ? excerpt(report.body) : null;
      } else if (isContent(action.targetType)) {
        const target = await this.loadTarget(
          action.targetType,
          action.targetId,
        );
        if (
          (action.action === 'AUTO_HIDE' || action.action === 'HIDE') &&
          (!target || target.status === 'VISIBLE')
        ) {
          await this.prisma.communityModerationAction.update({
            where: { id: action.id },
            data: { notificationPending: false },
          });
          continue;
        }
        body = target ? excerpt(target.body) : null;
      }
      const res = await this.notify(action, body, undefined, true);
      if (res.notifiedAt) decisions++;
    }
    const closed = {
      status: { not: 'OPEN' as const },
      resolvedAt: { gte: since },
    };
    let reports = 0;
    for (const table of ['content', 'user', 'message'] as const) {
      reports += await this.notifyReporters(
        table,
        closed,
        NOTIFICATION_RETRY_MAX_PER_RUN,
      );
    }
    return { decisions, reports };
  }

  // -------------------------------------------------------------------------
  // Outils internes
  // -------------------------------------------------------------------------

  /** Suspension portée par le compte (source de vérité), copiée sur le profil (affichage). */
  private async setSuspension(userId: string, until: Date | null) {
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { communitySuspendedUntil: until },
      }),
      this.prisma.communityProfile.updateMany({
        where: { userId },
        data: { suspendedUntil: until },
      }),
    ]);
  }

  /** Rattache les signalements clos à la décision et en informe leurs auteurs. */
  private async decideReports(
    { table, ids }: ClosedReports,
    action: CommunityModerationAction,
  ): Promise<void> {
    if (ids.length === 0) return;
    const where = { id: { in: ids } };
    const data = { decisionId: action.id };
    if (table === 'content') {
      await this.prisma.communityReport.updateMany({ where, data });
    } else if (table === 'user') {
      await this.prisma.communityUserReport.updateMany({ where, data });
    } else {
      await this.prisma.communityMessageReport.updateMany({ where, data });
    }
    await this.notifyReporters(table, where, ids.length);
  }

  /**
   * E-mail aux auteurs de signalements clos (DSA art. 16(5)), comptes avec adresse e-mail
   * seulement (un invité suit ses signalements dans l'application). `notifiedAt` n'est posé
   * qu'après un envoi réussi : les échecs sont relancés par la maintenance.
   */
  private async notifyReporters(
    table: ClosedReports['table'],
    filter: Prisma.CommunityReportWhereInput &
      Prisma.CommunityUserReportWhereInput &
      Prisma.CommunityMessageReportWhereInput,
    take: number,
  ): Promise<number> {
    const where = {
      ...filter,
      notifiedAt: null,
      decisionId: { not: null },
      reporter: { email: { not: null } },
    };
    const orderBy = { createdAt: 'asc' as const };
    const select = {
      id: true,
      reason: true,
      createdAt: true,
      decision: { select: { action: true } },
      reporter: { select: { email: true, locale: true } },
    };
    const rows: ReporterNotice[] =
      table === 'content'
        ? (
            await this.prisma.communityReport.findMany({
              where,
              orderBy,
              take,
              select: { ...select, postId: true, targetType: true },
            })
          ).map(({ postId, targetType, ...r }) => ({
            ...r,
            targetType:
              targetType === 'POST' || targetType === 'COMMENT'
                ? targetType
                : postId
                  ? 'POST'
                  : 'COMMENT',
          }))
        : table === 'user'
          ? (
              await this.prisma.communityUserReport.findMany({
                where,
                orderBy,
                take,
                select,
              })
            ).map((r) => ({ ...r, targetType: 'USER' }))
          : (
              await this.prisma.communityMessageReport.findMany({
                where,
                orderBy,
                take,
                select,
              })
            ).map((r) => ({ ...r, targetType: 'MESSAGE' }));
    let sent = 0;
    for (const r of rows) {
      if (!r.decision || !r.reporter.email) continue;
      const rendered = renderReportDecision(r.reporter.locale, {
        targetType: r.targetType,
        reportReason: r.reason,
        reportedAt: r.createdAt,
        action: r.decision.action,
        contactEmail: communityContactEmail(),
      });
      const result = await this.mail.send({
        to: r.reporter.email,
        ...rendered,
      });
      if (!result.sent) {
        this.logger.warn(
          `Notification de décision au signalant non envoyée (signalement ${r.id}) : relance par la maintenance.`,
        );
        continue;
      }
      const done = {
        where: { id: r.id },
        data: { notifiedAt: new Date() },
      };
      if (table === 'content') await this.prisma.communityReport.update(done);
      else if (table === 'user') {
        await this.prisma.communityUserReport.update(done);
      } else await this.prisma.communityMessageReport.update(done);
      sent++;
    }
    return sent;
  }

  private canAppeal(a: CommunityModerationAction, now = new Date()): boolean {
    return (
      APPEALABLE_ACTIONS.includes(a.action) &&
      a.appealStatus === 'NONE' &&
      appealDeadline(a.createdAt).getTime() > now.getTime()
    );
  }

  /** Vue d'une décision (auteur et opérateurs) ; jamais d'identifiant d'opérateur côté auteur. */
  present(a: CommunityModerationAction) {
    return {
      id: a.id,
      action: a.action,
      targetType: a.targetType,
      targetId: isContent(a.targetType) ? a.targetId : null,
      reason: a.reason,
      reasonLabel: reasonLabel(a.reason, 'en'),
      // Les anciens masquages automatiques citent le seuil : jamais renvoyé.
      statement: a.action === 'AUTO_HIDE' ? AUTO_HIDE_STATEMENT : a.statement,
      automated: a.automated,
      suspendedUntil: a.suspendedUntil,
      createdAt: a.createdAt,
      appealStatus: a.appealStatus,
      appealDeadline: APPEALABLE_ACTIONS.includes(a.action)
        ? appealDeadline(a.createdAt)
        : null,
      canAppeal: this.canAppeal(a),
      appealStatement: a.appealStatement,
      appealResolvedAt: a.appealResolvedAt,
    };
  }

  /**
   * Consigne une décision et la notifie à l'auteur. `excerptOrSkip` : extrait du contenu visé,
   * null (pas d'extrait) ou false (pas de notification : classement, rétablissement sans effet).
   */
  private async record(
    data: Prisma.CommunityModerationActionUncheckedCreateInput,
    excerptOrSkip: string | null | false,
  ): Promise<CommunityModerationAction> {
    const notifies = excerptOrSkip !== false;
    const action = await this.prisma.communityModerationAction.create({
      data: { ...data, notificationPending: notifies && !!data.subjectId },
    });
    if (notifies) return this.notify(action, excerptOrSkip);
    return action;
  }

  /**
   * E-mail à l'auteur (s'il en a un) ; la décision reste consultable dans l'application. Un
   * envoi en échec laisse `notificationPending` à vrai : la maintenance relance.
   */
  private async notify(
    action: CommunityModerationAction,
    contentExcerpt: string | null,
    appealOutcome?: 'UPHELD' | 'REVERSED',
    retry = false,
  ): Promise<CommunityModerationAction> {
    // Une relance de la maintenance ne rouvre pas la ligne d'activité.
    if (action.subjectId && !retry) {
      await this.activity.moderated(action.subjectId, action.id);
    }
    const user = action.subjectId
      ? await this.prisma.user.findUnique({
          where: { id: action.subjectId },
          select: { email: true, locale: true },
        })
      : null;
    if (!user?.email) {
      // Personne à joindre par e-mail (compte supprimé) : rien à relancer.
      if (!appealOutcome && action.notificationPending) {
        return this.prisma.communityModerationAction.update({
          where: { id: action.id },
          data: { notificationPending: false },
        });
      }
      return action;
    }
    const rendered = renderModerationDecision(user.locale, {
      action: action.action,
      targetType: action.targetType,
      reason: action.reason,
      statement: appealOutcome
        ? (action.appealStatement ?? action.statement)
        : action.statement,
      automated: action.automated && !appealOutcome,
      excerpt: contentExcerpt,
      suspendedUntil: action.suspendedUntil,
      decisionUrl: decisionUrl(action.id, user.locale),
      appealDeadline: appealDeadline(action.createdAt),
      contactEmail: communityContactEmail(),
      appealOutcome,
    });
    const result = await this.mail.send({ to: user.email, ...rendered });
    if (!result.sent) {
      this.logger.warn(
        `Notification de modération non envoyée (action ${action.id}) : consultable dans l'application.`,
      );
      return action;
    }
    if (appealOutcome) return action;
    return this.prisma.communityModerationAction.update({
      where: { id: action.id },
      data: { notifiedAt: new Date(), notificationPending: false },
    });
  }

  /**
   * Clôt les signalements ouverts du contenu ; renvoie le nombre total de signalements (journal)
   * et les identifiants des signalements clos par cette décision.
   */
  private async closeReports(
    type: ContentType,
    id: string,
    status: 'ACTIONED' | 'DISMISSED',
  ): Promise<ClosedReports> {
    const where = type === 'POST' ? { postId: id } : { commentId: id };
    const total = await this.prisma.communityReport.count({ where });
    const open = await this.prisma.communityReport.findMany({
      where: { ...where, status: 'OPEN' },
      select: { id: true },
    });
    const ids = open.map((r) => r.id);
    if (ids.length > 0) {
      await this.prisma.communityReport.updateMany({
        where: { id: { in: ids }, status: 'OPEN' },
        data: { status, resolvedAt: new Date() },
      });
    }
    return { table: 'content', total, ids };
  }

  private async closeMemberReports(
    profileUserId: string,
    status: 'ACTIONED' | 'DISMISSED',
  ): Promise<ClosedReports> {
    const where = { profileUserId };
    const total = await this.prisma.communityUserReport.count({ where });
    const open = await this.prisma.communityUserReport.findMany({
      where: { ...where, status: 'OPEN' },
      select: { id: true },
    });
    const ids = open.map((r) => r.id);
    if (ids.length > 0) {
      await this.prisma.communityUserReport.updateMany({
        where: { id: { in: ids }, status: 'OPEN' },
        data: { status, resolvedAt: new Date() },
      });
    }
    return { table: 'user', total, ids };
  }

  private async loadTarget(
    type: ContentType,
    id: string,
  ): Promise<TargetInfo | null> {
    if (type === 'POST') {
      const p = await this.prisma.communityPost.findUnique({
        where: { id },
        select: {
          id: true,
          authorId: true,
          status: true,
          body: true,
          reviewedAt: true,
          editedAt: true,
        },
      });
      return p ? { type, ...p } : null;
    }
    const c = await this.prisma.communityComment.findUnique({
      where: { id },
      select: {
        id: true,
        authorId: true,
        status: true,
        body: true,
        reviewedAt: true,
        editedAt: true,
        post: { select: { id: true, status: true, authorId: true } },
      },
    });
    return c ? { type, ...c } : null;
  }

  /** Visible par `viewerId` : publié (et publication parente publiée), aucun blocage. */
  private async isVisibleTo(t: TargetInfo, viewerId: string): Promise<boolean> {
    if (t.authorId === viewerId) return true;
    if (t.status !== 'VISIBLE') return false;
    if (t.post && t.post.status !== 'VISIBLE' && t.post.authorId !== viewerId)
      return false;
    if (await this.access.isBlockedEitherWay(viewerId, t.authorId))
      return false;
    if (
      t.post &&
      (await this.access.isBlockedEitherWay(viewerId, t.post.authorId))
    )
      return false;
    return true;
  }

  private async updateTarget(
    type: ContentType,
    id: string,
    data: Prisma.CommunityPostUpdateManyMutationInput &
      Prisma.CommunityCommentUpdateManyMutationInput,
    extraWhere: {
      status?: CommunityContentStatus | { not: CommunityContentStatus };
      reviewedAt?: null;
    } = {},
  ): Promise<number> {
    const res =
      type === 'POST'
        ? await this.prisma.communityPost.updateMany({
            where: { id, ...extraWhere },
            data,
          })
        : await this.prisma.communityComment.updateMany({
            where: { id, ...extraWhere },
            data,
          });
    return res.count;
  }

  /** Contenu tel que le voit un opérateur (pseudo de l'auteur, jamais son e-mail). */
  private async operatorContent(
    operatorId: string,
    type: ContentType,
    id: string,
  ) {
    if (type === 'POST') {
      const p = await this.prisma.communityPost.findUnique({
        where: { id },
        select: {
          id: true,
          type: true,
          body: true,
          status: true,
          hiddenAt: true,
          reviewedAt: true,
          createdAt: true,
          editedAt: true,
          authorId: true,
          media: {
            orderBy: { position: 'asc' },
            select: {
              id: true,
              key: true,
              width: true,
              height: true,
              alt: true,
            },
          },
          author: {
            select: { communityProfile: { select: { handle: true } } },
          },
        },
      });
      if (!p) return null;
      return {
        targetType: 'POST' as const,
        targetId: p.id,
        postId: p.id,
        postType: p.type,
        body: p.body,
        status: p.status,
        hiddenAt: p.hiddenAt,
        reviewedAt: p.reviewedAt,
        createdAt: p.createdAt,
        editedAt: p.editedAt,
        isMine: p.authorId === operatorId,
        media: p.media.map((m) => this.media.view(m)),
        authorHandle: p.author.communityProfile?.handle ?? null,
      };
    }
    const c = await this.prisma.communityComment.findUnique({
      where: { id },
      select: {
        id: true,
        postId: true,
        body: true,
        status: true,
        hiddenAt: true,
        reviewedAt: true,
        createdAt: true,
        editedAt: true,
        authorId: true,
        author: { select: { communityProfile: { select: { handle: true } } } },
      },
    });
    if (!c) return null;
    return {
      targetType: 'COMMENT' as const,
      targetId: c.id,
      postId: c.postId,
      postType: null,
      body: c.body,
      status: c.status,
      hiddenAt: c.hiddenAt,
      reviewedAt: c.reviewedAt,
      createdAt: c.createdAt,
      editedAt: c.editedAt,
      isMine: c.authorId === operatorId,
      media: [],
      authorHandle: c.author.communityProfile?.handle ?? null,
    };
  }
}

/** Publication ou commentaire : seuls contenus que l'on peut masquer et relire. */
function isContent(type: CommunityModerationTarget): type is ContentType {
  return type === 'POST' || type === 'COMMENT';
}

/** Ce qu'un opérateur lit d'un message signalé : la copie jointe au signalement. */
const REPORTED_MESSAGE = {
  body: true,
  sentAt: true,
  context: true,
} satisfies Prisma.CommunityMessageReportSelect;

/** Décisions qui retirent le contenu signalé (vue « Mes signalements »). */
const REMOVING_ACTIONS: readonly CommunityModerationActionType[] = [
  'AUTO_HIDE',
  'HIDE',
  'DELETE',
];

/** Précisions laissées par les auteurs des signalements. */
const REPORT_DETAILS = {
  select: { details: true, reason: true, createdAt: true },
  orderBy: { createdAt: 'desc' as const },
  take: 10,
};

const TEMPORARY_HANDLE_PREFIX = {
  fr: 'membre',
  en: 'member',
  de: 'mitglied',
  es: 'miembro',
  it: 'membro',
  pt: 'membro',
};
/** Sans voyelle ni caractère ambigu : un pseudo provisoire ne forme aucun mot. */
const HANDLE_ALPHABET = 'bcdfghjkmnpqrstvwxz2456789';

function countByReason(
  groups: { reason: CommunityReason; _count: { _all: number } }[],
): Record<string, number> {
  return Object.fromEntries(groups.map((g) => [g.reason, g._count._all]));
}

/** Suite d'une file paginée par décalage, lue avec `take: limit + 1`. */
function offsetPage(read: number, limit: number, offset: number) {
  return {
    offset,
    limit,
    nextOffset: read > limit ? offset + limit : null,
  };
}
