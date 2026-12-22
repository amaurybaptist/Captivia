import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** Essais par appareil (ou adresse) et par rappel ; au-delà, on n'insiste plus. */
export const MAX_DELIVERY_ATTEMPTS = 5;
/** Un envoi interrompu (instance arrêtée) peut être repris après ce délai. */
const LEASE_MS = 300_000;
/** Ligne qui compte les échecs du rappel lui-même, tous canaux confondus. */
export const REMINDER_ATTEMPTS_CHANNEL = 'reminder';

/** Rappels portés par un même message : un seul, ou plusieurs s'il les regroupe. */
export interface DeliveredEvent {
  eventId: string;
  version: number;
}

/** 1, 2, 4, 8 puis 15 minutes. */
export function retryDelayMs(previousAttempts: number): number {
  return Math.min(15, 2 ** previousAttempts) * 60_000;
}

/**
 * Suivi des envois, par rappel, version et canal (appareil Web Push, appareil natif, e-mail) : un
 * nouvel essai ne renvoie jamais là où le rappel est déjà arrivé.
 */
@Injectable()
export class NotificationDeliveryService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Exécute `work` si au moins un des rappels n'est pas encore passé par ce canal. Vrai : arrivé
   * (maintenant ou avant) ; faux : à retenter plus tard ; lève si `work` lève.
   */
  async send(
    events: DeliveredEvent[],
    channel: string,
    work: () => Promise<void>,
    now = new Date(),
  ): Promise<boolean> {
    const mine = {
      channel,
      OR: events.map(({ eventId, version }) => ({ eventId, version })),
    };
    await this.prisma.notificationDelivery.createMany({
      data: events.map(({ eventId, version }) => ({
        eventId,
        channel,
        version,
        nextAttemptAt: now,
      })),
      skipDuplicates: true,
    });
    const rows = await this.prisma.notificationDelivery.findMany({
      where: { ...mine, sentAt: null },
      select: { id: true, attempts: true },
    });
    if (rows.length === 0) return true;
    const ids = rows.map((r) => r.id);
    const claimed = await this.prisma.notificationDelivery.updateMany({
      where: {
        id: { in: ids },
        sentAt: null,
        attempts: { lt: MAX_DELIVERY_ATTEMPTS },
        nextAttemptAt: { lte: now },
        OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }],
      },
      data: {
        leaseUntil: new Date(now.getTime() + LEASE_MS),
        attempts: { increment: 1 },
      },
    });
    if (!claimed.count) return false;
    const pending = await this.prisma.notificationEvent.count({
      where: {
        status: 'pending',
        OR: events.map(({ eventId, version }) => ({
          id: eventId,
          deliveryVersion: version,
        })),
      },
    });
    const release = { where: { id: { in: ids }, sentAt: null } };
    if (!pending) {
      await this.prisma.notificationDelivery.updateMany({
        ...release,
        data: { leaseUntil: null },
      });
      return false;
    }
    try {
      await work();
    } catch (error) {
      const attempts = Math.max(...rows.map((r) => r.attempts));
      await this.prisma.notificationDelivery.updateMany({
        ...release,
        data: {
          leaseUntil: null,
          nextAttemptAt: new Date(now.getTime() + retryDelayMs(attempts)),
        },
      });
      throw error;
    }
    await this.prisma.notificationDelivery.updateMany({
      ...release,
      data: { sentAt: now, leaseUntil: null },
    });
    return true;
  }

  /** Note l'échec d'un rappel ; rend l'instant du prochain essai. */
  async recordFailure(
    { eventId, version }: DeliveredEvent,
    previousAttempts: number,
    now: Date,
  ): Promise<Date> {
    const nextAttemptAt = new Date(
      now.getTime() + retryDelayMs(previousAttempts),
    );
    const channel = REMINDER_ATTEMPTS_CHANNEL;
    await this.prisma.notificationDelivery.upsert({
      where: { eventId_channel_version: { eventId, channel, version } },
      create: { eventId, channel, version, attempts: 1, nextAttemptAt },
      update: { attempts: { increment: 1 }, nextAttemptAt },
    });
    return nextAttemptAt;
  }

  /** E-mails de rappel partis vers un compte depuis `since` (un e-mail peut en regrouper plusieurs). */
  async emailsSince(userId: string, since: Date): Promise<number> {
    const sent = await this.prisma.notificationDelivery.findMany({
      where: { channel: 'email', sentAt: { gte: since }, event: { userId } },
      select: { sentAt: true },
      distinct: ['sentAt'],
    });
    return sent.length;
  }
}
