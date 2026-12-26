import { Injectable, Logger } from '@nestjs/common';
import { ClinicalVisitNotice } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import {
  effectiveChannel,
  emailFallbackEnabled,
} from './notification-channels';
import {
  MAX_DELIVERY_ATTEMPTS,
  retryDelayMs,
} from './notification-delivery.service';
import { PushDispatcher } from './push-dispatcher';
const LEASE_MS = 15 * 60_000;
const RETENTION_MS = 26 * 3_600_000;
const BODIES: Record<string, string> = {
  fr: 'Une visite a été enregistrée dans votre carnet de santé. Ouvrez Captivia pour la consulter.',
  en: 'A visit was recorded in your health record. Open Captivia to review it.',
  es: 'Se ha registrado una visita en su cartilla de salud. Abra Captivia para consultarla.',
  de: 'Ein Besuch wurde im Gesundheitsheft erfasst. Öffnen Sie Captivia, um ihn anzusehen.',
  it: 'Una visita è stata registrata nel libretto sanitario. Apra Captivia per consultarla.',
  pt: 'Foi registada uma consulta no boletim de saúde. Abra o Captivia para a consultar.',
};
/** Écrite dans la transaction du QR ; reprise après expiration d'une réservation. Chaque appareil
 * et l'e-mail ont leur propre marqueur de succès. Un crash entre acceptation par le fournisseur
 * et écriture du succès peut entraîner un doublon (livraison au moins une fois). */
@Injectable()
export class ClinicalVisitNoticeService {
  private readonly logger = new Logger(ClinicalVisitNoticeService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly push: PushDispatcher,
  ) {}
  async sendPending(id: string, now: Date = new Date()): Promise<void> {
    const notice = await this.prisma.clinicalVisitNotice.findUnique({
      where: { id },
    });
    if (notice) await this.deliver(notice, now);
  }
  async drain(now: Date = new Date()): Promise<Date | null> {
    const free = { OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }] };
    await this.prisma.clinicalVisitNotice.deleteMany({
      where: {
        createdAt: { lt: new Date(now.getTime() - RETENTION_MS) },
        ...free,
      },
    });
    const notices = await this.prisma.clinicalVisitNotice.findMany({
      where: { nextAttemptAt: { lte: now }, ...free },
      orderBy: [{ nextAttemptAt: 'asc' }, { id: 'asc' }],
      take: 30,
    });
    for (let i = 0; i < notices.length; i += 5)
      await Promise.all(
        notices.slice(i, i + 5).map((n) => this.deliver(n, now)),
      );
    const [available, leased] = await Promise.all([
      this.prisma.clinicalVisitNotice.findFirst({
        where: free,
        orderBy: { nextAttemptAt: 'asc' },
        select: { nextAttemptAt: true },
      }),
      this.prisma.clinicalVisitNotice.findFirst({
        where: { leaseUntil: { gt: now } },
        orderBy: { leaseUntil: 'asc' },
        select: { leaseUntil: true },
      }),
    ]);
    const times = [available?.nextAttemptAt, leased?.leaseUntil].flatMap((t) =>
      t ? [t.getTime()] : [],
    );
    return times.length ? new Date(Math.min(...times)) : null;
  }
  private async deliver(notice: ClinicalVisitNotice, now: Date): Promise<void> {
    const lease = new Date(now.getTime() + LEASE_MS);
    const claimed = await this.prisma.clinicalVisitNotice.updateMany({
      where: {
        id: notice.id,
        userId: notice.userId,
        nextAttemptAt: { lte: now },
        OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }],
      },
      data: { leaseUntil: lease },
    });
    if (!claimed.count) return;
    let failed = false;
    try {
      failed = await this.send(notice, lease, now);
    } catch {
      failed = true;
      this.logger.warn('Envoi de la confirmation de visite à reprendre.');
    }
    const where = { id: notice.id, leaseUntil: lease };
    if (!failed || notice.attempts + 1 >= MAX_DELIVERY_ATTEMPTS) {
      if (failed)
        this.logger.warn(
          'Confirmation de visite : nombre maximal de tentatives atteint.',
        );
      await this.prisma.clinicalVisitNotice.deleteMany({ where });
    } else
      await this.prisma.clinicalVisitNotice.updateMany({
        where,
        data: {
          leaseUntil: null,
          attempts: { increment: 1 },
          nextAttemptAt: new Date(
            now.getTime() + retryDelayMs(notice.attempts),
          ),
        },
      });
  }
  private async send(
    notice: ClinicalVisitNotice,
    lease: Date,
    now: Date,
  ): Promise<boolean> {
    const owner = await this.prisma.user.findUnique({
      where: { id: notice.userId },
      select: {
        locale: true,
        email: true,
        emailVerifiedAt: true,
        animals: {
          where: { id: notice.animalId, archivedAt: null },
          select: { id: true },
        },
        notificationPreferences: {
          select: { deliveryChannel: true, schedule: true },
          take: 1,
        },
      },
    });
    const prefs = owner?.notificationPreferences[0];
    if (!owner || !owner.animals.length || !prefs) return false;
    const channel = effectiveChannel(
      prefs.deliveryChannel,
      owner.email,
      owner.emailVerifiedAt,
    );
    const body = BODIES[owner.locale] ?? BODIES.fr;
    const sendChannel = (key: string, work: () => Promise<void>) =>
      this.sendChannel(notice.id, lease, key, work, now);
    let reached = false,
      pushFailed = false;
    if (channel !== 'email') {
      try {
        const outcome = await this.push.deliver(notice.userId, {
          title: 'Captivia',
          body,
          data: {
            clinicalAnimalId: notice.animalId,
            locale: owner.locale,
            visitNoticeId: notice.id,
          },
          sendChannel,
        });
        reached = outcome.sent > 0;
        pushFailed = outcome.failed > 0;
      } catch {
        pushFailed = true;
      }
    }
    let emailFailed = false;
    const fallback =
      !reached &&
      emailFallbackEnabled(prefs.schedule) &&
      (!pushFailed || notice.attempts + 1 >= MAX_DELIVERY_ATTEMPTS);
    const to = owner.email;
    if (to && owner.emailVerifiedAt && (channel !== 'push' || fallback)) {
      try {
        emailFailed = !(await sendChannel('email', async () => {
          if (this.mail.simulated)
            throw new Error('Canal e-mail non configuré');
          const result = await this.mail.send({
            to,
            subject: 'Captivia',
            text: body,
            html: '<p>' + body + '</p>',
          });
          if (!result.sent || result.simulated)
            throw new Error('Confirmation non acceptée');
        }));
      } catch {
        emailFailed = true;
      }
    }
    return pushFailed || emailFailed;
  }
  private async sendChannel(
    noticeId: string,
    lease: Date,
    channel: string,
    work: () => Promise<void>,
    now: Date,
  ): Promise<boolean> {
    const where = { noticeId_channel: { noticeId, channel } };
    const row = await this.prisma.clinicalVisitDelivery.upsert({
      where,
      create: { noticeId, channel },
      update: {},
    });
    if (row.sentAt) return true;
    const active = await this.prisma.clinicalVisitNotice.count({
      where: { id: noticeId, leaseUntil: lease },
    });
    if (!active) return false;
    await work();
    await this.prisma.clinicalVisitDelivery.updateMany({
      where: { id: row.id, sentAt: null, notice: { leaseUntil: lease } },
      data: { sentAt: now },
    });
    return true;
  }
}
