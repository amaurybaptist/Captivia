import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { BackgroundTasks } from '../common/background-tasks';
import { verifiedOperators } from '../common/operator-directory';
import { localizedUrl } from '../mail/mail-locale';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { OperatorAlertKind, renderOperatorAlert } from './community-mail';
import { communityEnabled } from './community.config';
import { OPEN_CONTENT_REPORTS } from './community-reports';
import {
  OPERATOR_ALERT_WINDOW_MINUTES,
  OPERATOR_REMINDER_MIN_AGE_HOURS,
} from './community.constants';

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

/** Ce qui attend une décision. */
export interface PendingCounts {
  /** Contenus portant au moins un signalement ouvert. */
  reports: number;
  /** Membres portant au moins un signalement ouvert. */
  members: number;
  /** Messages privés signalés. */
  messages: number;
  appeals: number;
}

/**
 * Prévient les opérateurs par e-mail qu'une décision les attend (DSA art. 16(6) et 20(4) : traiter
 * sans tarder). Trois événements (file vide qui se remplit, masquage automatique, recours) et un
 * rappel quotidien tant qu'il reste un élément ancien ; au plus un message par événement et par
 * demi-heure, pour qu'une vague de signalements ne noie pas la boîte de réception.
 */
@Injectable()
export class CommunityAlertsService implements OnModuleDestroy {
  private readonly logger = new Logger(CommunityAlertsService.name);
  private readonly background = new BackgroundTasks(this.logger);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  onModuleDestroy(): Promise<void> {
    return this.settled();
  }

  /** Fin des envois en cours (arrêt de l'application, tests). */
  settled(): Promise<void> {
    return this.background.settled();
  }

  async pending(): Promise<PendingCounts> {
    const [contents, members, messages, appeals] = await Promise.all([
      this.prisma.communityReport.groupBy({
        by: ['postId', 'commentId'],
        where: OPEN_CONTENT_REPORTS,
      }),
      this.prisma.communityUserReport.groupBy({
        by: ['profileUserId'],
        where: { status: 'OPEN' },
      }),
      this.prisma.communityMessageReport.count({ where: { status: 'OPEN' } }),
      this.prisma.communityModerationAction.count({
        where: { appealStatus: 'PENDING' },
      }),
    ]);
    return {
      reports: contents.length,
      members: members.length,
      messages,
      appeals,
    };
  }

  /** Signalement enregistré, sans masquage : alerte seulement si la file était vide. */
  reported(): void {
    this.background.run('Alerte aux opérateurs (signalement)', async () => {
      const counts = await this.pending();
      if (counts.reports + counts.members + counts.messages !== 1) return;
      const [contents, members] = await Promise.all([
        this.prisma.communityReport.count({ where: OPEN_CONTENT_REPORTS }),
        this.prisma.communityUserReport.count({ where: { status: 'OPEN' } }),
      ]);
      if (contents + members + counts.messages === 1)
        await this.send('report', counts);
    });
  }

  autoHidden(actionId: string): void {
    this.background.run('Alerte aux opérateurs (masquage)', async () => {
      const recent = await this.prisma.communityModerationAction.count({
        where: {
          action: 'AUTO_HIDE',
          id: { not: actionId },
          createdAt: { gte: windowStart() },
        },
      });
      if (recent === 0) await this.send('autoHide', await this.pending());
    });
  }

  appealed(actionId: string): void {
    this.background.run('Alerte aux opérateurs (recours)', async () => {
      const recent = await this.prisma.communityModerationAction.count({
        where: {
          appealStatus: 'PENDING',
          id: { not: actionId },
          appealedAt: { gte: windowStart() },
        },
      });
      if (recent === 0) await this.send('appeal', await this.pending());
    });
  }

  /**
   * Rappel quotidien (job de maintenance), si un élément attend depuis plus de
   * OPERATOR_REMINDER_MIN_AGE_HOURS heures. Renvoie le nombre d'e-mails envoyés.
   */
  async remind(now: Date = new Date()): Promise<number> {
    if (!communityEnabled()) return 0;
    const before = new Date(
      now.getTime() - OPERATOR_REMINDER_MIN_AGE_HOURS * HOUR_MS,
    );
    const old = await Promise.all([
      this.prisma.communityReport.count({
        where: { ...OPEN_CONTENT_REPORTS, createdAt: { lt: before } },
      }),
      this.prisma.communityUserReport.count({
        where: { status: 'OPEN', createdAt: { lt: before } },
      }),
      this.prisma.communityMessageReport.count({
        where: { status: 'OPEN', createdAt: { lt: before } },
      }),
      this.prisma.communityModerationAction.count({
        where: { appealStatus: 'PENDING', appealedAt: { lt: before } },
      }),
    ]);
    if (old.every((n) => n === 0)) return 0;
    return this.send('reminder', await this.pending());
  }

  private async send(
    kind: OperatorAlertKind,
    counts: PendingCounts,
  ): Promise<number> {
    const operators = await verifiedOperators(this.prisma);
    if (operators.length === 0) {
      this.logger.warn(
        'Modération en attente, mais aucun opérateur avec une adresse e-mail vérifiée.',
      );
    }
    let sent = 0;
    for (const operator of operators) {
      const res = await this.mail.send({
        to: operator.email,
        ...renderOperatorAlert(operator.locale, {
          kind,
          counts,
          url: localizedUrl(
            `/communaute/moderation${tabFor(kind, counts)}`,
            operator.locale,
          ),
        }),
      });
      if (res.sent) sent++;
    }
    return sent;
  }
}

/** Onglet annoncé par le message, sinon le premier qui attend : le lien n'ouvre pas une file vide. */
function tabFor(
  kind: OperatorAlertKind,
  { reports, members, messages, appeals }: PendingCounts,
): string {
  if (kind === 'appeal') return '?onglet=recours';
  if (reports > 0) return '';
  if (members > 0) return '?onglet=membres';
  if (messages > 0) return '?onglet=messages';
  return appeals > 0 ? '?onglet=recours' : '';
}

function windowStart(): Date {
  return new Date(Date.now() - OPERATOR_ALERT_WINDOW_MINUTES * MINUTE_MS);
}
