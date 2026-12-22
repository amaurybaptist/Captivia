import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { guestRetentionDays } from '../auth/auth.constants';
import { PrismaService } from '../prisma/prisma.service';
import { guestExpiryText } from './guest-expiry-labels';
import { PushDispatcher } from './push-dispatcher';

/** Clé du verrou consultatif Postgres (constante propre au job). */
export const GUEST_NOTICE_LOCK_KEY = 4_731_202_613;
/** Jours restants avant l'effacement auxquels l'invité est prévenu. */
export const GUEST_NOTICE_LEAD_DAYS = [14, 2] as const;
/** Borne par exécution (anti-emballement). */
export const GUEST_NOTICE_MAX_PER_RUN = 2000;
/** Rattrapage maximal après un arrêt du planificateur. */
const MAX_CATCH_UP_MS = 24 * 60 * 60 * 1000;
const CONCURRENCY = 10;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Prévient un invité avant la purge de son carnet (GuestPurgeService) : sans e-mail, la
 * notification est le seul moyen de le joindre. Seuls ceux qui les ont acceptées la reçoivent.
 *
 * Chaque invité tombe dans une seule heure par échéance, calculée depuis sa dernière visite : il est
 * prévenu à l'heure où il utilise l'app, et aucun état n'est à enregistrer. Une visite entre-temps
 * change `lastActiveAt` et annule d'elle-même l'alerte suivante.
 */
@Injectable()
export class GuestExpiryNoticeService {
  private readonly logger = new Logger(GuestExpiryNoticeService.name);
  private lastEnd: Date | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushDispatcher,
  ) {}

  /** Sans purge, rien n'est effacé : ne rien annoncer. */
  get enabled(): boolean {
    return (
      process.env.NODE_ENV !== 'test' &&
      process.env.GUEST_PURGE_ENABLED !== 'false'
    );
  }

  @Cron('23 * * * *', { name: 'guest-expiry-notice', timeZone: 'UTC' })
  async handleCron(): Promise<void> {
    if (!this.enabled) return;
    try {
      const sent = await this.runOnce();
      if (sent > 0) this.logger.log(`Invités prévenus : ${sent}.`);
    } catch (error) {
      this.logger.error(
        `Alerte aux invités en échec : ${error instanceof Error ? error.message : 'erreur inconnue'}`,
      );
    }
  }

  /** Dernière heure pleine écoulée, élargie aux heures manquées par ce processus. */
  async runOnce(
    now: Date = new Date(),
    retentionDays: number = guestRetentionDays(),
  ): Promise<number> {
    const end = new Date(Math.floor(now.getTime() / HOUR_MS) * HOUR_MS);
    const start = new Date(
      Math.max(
        this.lastEnd?.getTime() ?? end.getTime() - HOUR_MS,
        end.getTime() - MAX_CATCH_UP_MS,
      ),
    );
    if (start >= end) return 0;

    const sent = await this.prisma.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<{ locked: boolean }[]>(
          Prisma.sql`SELECT pg_try_advisory_xact_lock(${GUEST_NOTICE_LOCK_KEY}::bigint) AS locked`,
        );
        if (!rows[0]?.locked) return 0;

        let reached = 0;
        for (const days of GUEST_NOTICE_LEAD_DAYS) {
          // Rétention réglée très court : l'alerte arriverait presque à la création.
          if (retentionDays < days * 2) continue;
          const shift = (retentionDays - days) * DAY_MS;
          const guests = await tx.user.findMany({
            where: {
              isGuest: true,
              lastActiveAt: {
                gte: new Date(start.getTime() - shift),
                lt: new Date(end.getTime() - shift),
              },
              subscriptions: { none: {} },
              animals: { some: {} },
              OR: [
                { pushSubscriptions: { some: {} } },
                { deviceTokens: { some: {} } },
              ],
            },
            select: {
              id: true,
              locale: true,
              animals: {
                select: { id: true, name: true },
                orderBy: { createdAt: 'asc' },
                take: 1,
              },
            },
            orderBy: { lastActiveAt: 'asc' },
            take: GUEST_NOTICE_MAX_PER_RUN,
          });
          for (let i = 0; i < guests.length; i += CONCURRENCY) {
            const results = await Promise.all(
              guests
                .slice(i, i + CONCURRENCY)
                .map((guest) => this.notify(guest, days)),
            );
            reached += results.filter(Boolean).length;
          }
        }
        return reached;
      },
      { maxWait: 10_000, timeout: 5 * 60 * 1000 },
    );
    this.lastEnd = end;
    return sent;
  }

  private async notify(
    guest: {
      id: string;
      locale: string;
      animals: { id: string; name: string }[];
    },
    days: number,
  ): Promise<boolean> {
    const [animal] = guest.animals;
    if (!animal) return false;
    try {
      const result = await this.push.deliver(guest.id, {
        ...guestExpiryText(guest.locale, animal.name, days),
        data: {
          type: 'guest_expiry',
          animalId: animal.id,
          locale: guest.locale,
        },
        // Un téléphone éteint quelques jours la reçoit encore, jamais après l'effacement.
        ttlSeconds: ((days / 2) * DAY_MS) / 1000,
      });
      return result.sent > 0;
    } catch (error) {
      this.logger.warn(
        `Alerte non envoyée : ${error instanceof Error ? error.message : 'erreur inconnue'}`,
      );
      return false;
    }
  }
}
