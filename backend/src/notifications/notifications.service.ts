import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { NotificationPreference, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import {
  deliveryWindowOf,
  quietHoursOf,
  windowFromQuietHours,
} from '../common/delivery-window';
import { isTimeZone, localDay, resolveTimeZone } from '../common/timezone';
import { moveCareEvents } from '../grade/care-time-zone';
import {
  MAX_SNOOZE_MINUTES,
  MIN_SNOOZE_MINUTES,
  lockAccount,
} from '../grade/grade.service';
import { UpdateNotificationPreferencesDto } from './dto/notification-preferences.dto';
import {
  DeliveryChannel,
  effectiveChannel,
  emailFallbackEnabled,
  normalizeChannel,
} from './notification-channels';
import { PushDispatcher } from './push-dispatcher';
import { isAllowedPushEndpoint } from './push-endpoint';
import { testReminderText } from './reminder-labels';

/** Nombre maximal d'abonnements push par compte : au-delà, le plus ancien est remplacé. */
export const MAX_PUSH_SUBSCRIPTIONS_PER_USER = 10;

/** Où un rappel peut arriver aujourd'hui. */
export interface ReminderReachability {
  /** Au moins un canal peut porter un rappel : sinon, l'agenda est le seul endroit où le voir. */
  reachable: boolean;
  /** Canal choisi, et canal réellement utilisé (« push » tant que l'adresse n'est pas vérifiée). */
  channel: DeliveryChannel;
  effectiveChannel: DeliveryChannel;
  /** Navigateurs abonnés et téléphones enregistrés. */
  browsers: number;
  phones: number;
  /** `none` : compte sans adresse (invité). */
  email: 'none' | 'unverified' | 'verified';
  emailFallback: boolean;
}

const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};

/** Dates posées par le serveur sur chaque sujet ; jamais acceptées ni renvoyées. */
const SERVER_STAMPS = ['since', 'changedAt'];

const withoutStamps = (schedule: unknown): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(record(schedule)).filter(
      ([key]) => !SERVER_STAMPS.includes(key),
    ),
  );

/** Même réglage, quel que soit l'ordre des champs. */
const fingerprint = (schedule: Record<string, unknown>): string =>
  JSON.stringify(
    Object.entries(schedule)
      .filter(([key]) => key !== 'startDate')
      .sort(([a], [b]) => a.localeCompare(b)),
  );

/**
 * Sujets et horaires à enregistrer. Chaque sujet garde sa date d'activation (`since` : aucun rappel
 * antérieur), celle de son dernier changement (`changedAt`) et son point de départ (`startDate`,
 * d'où comptent « tous les 2 jours », « chaque semaine »…).
 */
export function stampTypeSchedules(
  previous: { types: unknown; typeSchedules: unknown },
  next: { types: Record<string, unknown>; typeSchedules: unknown },
  now: Date,
  timeZone: string,
): Record<string, Record<string, unknown>> {
  const at = now.toISOString();
  const oldTypes = record(previous.types);
  const oldSchedules = record(previous.typeSchedules);
  const schedules = record(next.typeSchedules);
  const out: Record<string, Record<string, unknown>> = {};
  const topics = new Set([
    ...Object.keys(schedules),
    ...Object.keys(next.types),
  ]);
  for (const type of topics) {
    const enabled = next.types[type] === true;
    const wasEnabled = oldTypes[type] === true;
    const old = record(oldSchedules[type]);
    const schedule = withoutStamps(schedules[type]);
    const changed =
      fingerprint(schedule) !== fingerprint(withoutStamps(old)) ||
      enabled !== wasEnabled;
    out[type] = {
      ...schedule,
      startDate: schedule.startDate ?? old.startDate ?? localDay(now, timeZone),
      ...(enabled && !wasEnabled
        ? { since: at }
        : old.since
          ? { since: old.since }
          : {}),
      ...(changed
        ? { changedAt: at }
        : old.changedAt
          ? { changedAt: old.changedAt }
          : {}),
    };
  }
  return out;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    /** Web Push + push natif (W6-07). */
    private readonly pushSender: PushDispatcher,
    private readonly mailService: MailService,
  ) {}

  /** Canaux configurés sur ce serveur, et ceux qui atteignent ce compte. */
  async getCapabilities(userId: string) {
    const publicKey = this.pushSender.webPublicKey;
    return {
      push: publicKey !== null,
      nativePush: this.pushSender.nativeEnabled,
      email: !this.mailService.simulated,
      publicKey,
      reachability: await this.getReachability(userId),
    };
  }

  async getReachability(
    userId: string,
    now: Date = new Date(),
  ): Promise<ReminderReachability> {
    const [user, browsers, devices] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: {
          email: true,
          emailVerifiedAt: true,
          notificationPreferences: {
            select: { deliveryChannel: true, schedule: true },
            take: 1,
          },
        },
      }),
      this.prisma.pushSubscription.count({ where: { userId } }),
      this.prisma.deviceToken.findMany({
        where: { userId },
        select: { localRemindersUntil: true },
      }),
    ]);
    const prefs = user.notificationPreferences[0];
    const channel = normalizeChannel(prefs?.deliveryChannel);
    const effective = effectiveChannel(
      channel,
      user.email,
      user.emailVerifiedAt,
    );
    const emailFallback = emailFallbackEnabled(prefs?.schedule);
    const pushReady =
      (this.pushSender.webPublicKey !== null && browsers > 0) ||
      devices.some(
        (d) =>
          this.pushSender.nativeEnabled ||
          (d.localRemindersUntil && d.localRemindersUntil > now),
      );
    const emailReady =
      !this.mailService.simulated && !!user.email && !!user.emailVerifiedAt;
    return {
      reachable:
        (effective !== 'email' && pushReady) ||
        ((effective !== 'push' || emailFallback) && emailReady),
      channel,
      effectiveChannel: effective,
      browsers,
      phones: devices.length,
      email: !user.email
        ? 'none'
        : user.emailVerifiedAt
          ? 'verified'
          : 'unverified',
      emailFallback,
    };
  }

  /**
   * Rappel d'essai, sur les canaux réellement utilisés. Ne renvoie que des booléens : le détail
   * (échecs, purges) servait d'oracle pour sonder des adresses (revue de sécurité, constat 2).
   */
  async sendTestNotification(
    userId: string,
  ): Promise<{ sent: boolean; push: boolean; email: boolean }> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        email: true,
        emailVerifiedAt: true,
        locale: true,
        timezone: true,
        notificationPreferences: {
          select: { deliveryChannel: true, schedule: true },
          take: 1,
        },
      },
    });
    const prefs = user.notificationPreferences[0];
    const channel = effectiveChannel(
      prefs?.deliveryChannel,
      user.email,
      user.emailVerifiedAt,
    );
    let push = false;
    if (channel !== 'email') {
      const { sent } = await this.pushSender.deliver(userId, {
        ...testReminderText(user.locale),
        data: { type: 'test', locale: user.locale },
      });
      push = sent > 0;
    }
    let email = false;
    const fallback = !push && emailFallbackEnabled(prefs?.schedule);
    if (
      user.email &&
      user.emailVerifiedAt &&
      (channel !== 'push' || fallback)
    ) {
      const res = await this.mailService.sendCareReminder(
        user.email,
        user.locale,
        {
          label: testReminderText(user.locale).title,
          scheduledAt: new Date(),
          timezone: resolveTimeZone(user.timezone),
          appUrl: (process.env.FRONTEND_URL || '').replace(/\/+$/, '') || null,
        },
      );
      email = res.sent && !res.simulated;
      if (!email) this.logger.warn("L'e-mail d'essai n'a pas été accepté.");
    }
    return { sent: push || email, push, email };
  }

  async subscribeToPush(
    userId: string,
    subscription: {
      endpoint: string;
      keys: { p256dh: string; auth: string };
    },
  ) {
    const { endpoint, keys } = subscription;
    const forbidden = () =>
      new ForbiddenException(
        'This push endpoint is registered to another account',
      );
    // Défense en profondeur : le DTO l'a déjà vérifié (liste blanche des services push).
    if (!isAllowedPushEndpoint(endpoint)) {
      throw new BadRequestException(
        'endpoint must be an https URL of a supported Web Push service',
      );
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        // Verrou User : le plafond d'abonnements tient même sous inscriptions concurrentes.
        await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
        // L'endpoint est unique globalement : un abonnement appartenant à un autre compte
        // ne doit jamais être écrasé ni « volé » (403).
        const existing = await tx.pushSubscription.findUnique({
          where: { endpoint },
        });
        if (existing) {
          if (existing.userId !== userId) throw forbidden();
          return tx.pushSubscription.update({
            where: { id: existing.id },
            data: { keys },
          });
        }
        // Plafond par compte : les abonnements les plus anciens sont remplacés.
        const current = await tx.pushSubscription.findMany({
          where: { userId },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { id: true },
        });
        const excess = current.length - (MAX_PUSH_SUBSCRIPTIONS_PER_USER - 1);
        if (excess > 0) {
          await tx.pushSubscription.deleteMany({
            where: { id: { in: current.slice(0, excess).map((c) => c.id) } },
          });
        }
        return tx.pushSubscription.create({
          data: { userId, endpoint, keys },
        });
      });
    } catch (e) {
      // Création concurrente du même endpoint par un autre compte (P2002) : on relit pour décider.
      if ((e as { code?: string })?.code !== 'P2002') throw e;
      const again = await this.prisma.pushSubscription.findUnique({
        where: { endpoint },
      });
      if (!again || again.userId !== userId) throw forbidden();
      return this.prisma.pushSubscription.update({
        where: { id: again.id },
        data: { keys },
      });
    }
  }

  async unsubscribeFromPush(userId: string, endpoint: string) {
    const subscription = await this.prisma.pushSubscription.findFirst({
      where: {
        userId,
        endpoint,
      },
    });

    if (subscription) {
      await this.prisma.pushSubscription.delete({
        where: { id: subscription.id },
      });
    }

    return { success: true };
  }

  async getUserSubscriptions(userId: string) {
    return this.prisma.pushSubscription.findMany({
      where: { userId },
    });
  }

  /** Réglages de rappel d'un compte, créés à la première lecture. */
  async getNotificationPreferences(userId: string) {
    const [prefs, user] = await Promise.all([
      this.storedPreferences(userId),
      this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { timezone: true },
      }),
    ]);
    return this.preferencesView(prefs, resolveTimeZone(user.timezone));
  }

  /**
   * AUCUN rappel générique imposé (un « UVB » quotidien n'a pas de sens pour un chat) et aucune
   * heure calme supposée : l'utilisateur choisit les siens.
   */
  private storedPreferences(userId: string): Promise<NotificationPreference> {
    return this.prisma.notificationPreference.upsert({
      where: { userId },
      update: {},
      create: {
        userId,
        types: {},
        schedule: {},
        snooze: 15,
        deliveryChannel: 'push',
      },
    });
  }

  private preferencesView(prefs: NotificationPreference, timeZone: string) {
    const window = deliveryWindowOf(prefs.schedule);
    return {
      ...prefs,
      typeSchedules: Object.fromEntries(
        Object.entries(record(prefs.typeSchedules)).flatMap(
          ([type, schedule]) =>
            typeof record(schedule).time === 'string'
              ? [[type, withoutStamps(schedule)]]
              : [],
        ),
      ),
      // Ancien format, encore lu par la version précédente du site.
      schedule: window ? { start: window.start, end: window.end } : {},
      quietHours: quietHoursOf(window),
      medicationsAnytime: record(prefs.schedule).medicationsAnytime !== false,
      emailFallback: emailFallbackEnabled(prefs.schedule),
      deliveryChannel: normalizeChannel(prefs.deliveryChannel),
      snooze: Math.min(
        MAX_SNOOZE_MINUTES,
        Math.max(MIN_SNOOZE_MINUTES, prefs.snooze),
      ),
      timeZone,
    };
  }

  async updateNotificationPreferences(
    userId: string,
    data: UpdateNotificationPreferencesDto,
  ) {
    if (data.timeZone !== undefined) {
      if (!isTimeZone(data.timeZone)) {
        throw new BadRequestException('Unknown time zone');
      }
      await this.changeTimeZone(userId, data.timeZone);
    }
    const existing = await this.storedPreferences(userId);
    const { timezone } = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { timezone: true },
    });
    const timeZone = resolveTimeZone(timezone);

    const update: Prisma.NotificationPreferenceUpdateInput = {};
    if (data.types !== undefined || data.typeSchedules !== undefined) {
      const types = data.types ?? record(existing.types);
      // Un sujet supprimé emporte son horaire.
      const kept = Object.fromEntries(
        Object.entries(record(existing.typeSchedules)).filter(
          ([type]) => type in types,
        ),
      );
      update.types = types as Prisma.InputJsonObject;
      update.typeSchedules = stampTypeSchedules(
        existing,
        { types, typeSchedules: data.typeSchedules ?? kept },
        new Date(),
        timeZone,
      ) as Prisma.InputJsonObject;
    }
    const reception = this.receptionSettings(record(existing.schedule), data);
    if (reception) update.schedule = reception as Prisma.InputJsonObject;
    // Le DTO refuse null / NaN ; garde défensive : jamais d'entier invalide en base (500).
    if (Number.isInteger(data.snooze) && data.snooze !== undefined) {
      update.snooze = Math.min(
        MAX_SNOOZE_MINUTES,
        Math.max(MIN_SNOOZE_MINUTES, data.snooze),
      );
    }
    if (data.deliveryChannel !== undefined) {
      update.deliveryChannel = data.deliveryChannel;
    }

    const saved = await this.prisma.notificationPreference.update({
      where: { id: existing.id },
      data: update,
    });
    return this.preferencesView(saved, timeZone);
  }

  /**
   * Une seule source : le fuseau du compte (agenda, rappels, flux iCalendar). Ce qui est déjà fait
   * le reste : les événements suivent, dans la même transaction.
   */
  private async changeTimeZone(userId: string, timeZone: string) {
    await this.prisma.$transaction(
      async (tx) => {
        await lockAccount(tx, userId);
        const { timezone } = await tx.user.findUniqueOrThrow({
          where: { id: userId },
          select: { timezone: true },
        });
        if (timezone === timeZone) return;
        await tx.user.update({
          where: { id: userId },
          data: { timezone: timeZone },
        });
        const now = new Date();
        await moveCareEvents(
          tx,
          userId,
          resolveTimeZone(timezone),
          timeZone,
          now,
        );
        // Les rappels programmés sur un téléphone datent de l'ancien fuseau : tant qu'il ne les a
        // pas relus, le serveur n'y compte plus (`localReminderFor`).
        await tx.notificationPreference.updateMany({
          where: { userId },
          data: { updatedAt: now },
        });
      },
      { timeout: 30_000 },
    );
  }

  /** Heures calmes et options de réception, rangées dans la colonne `schedule` ; `null` : inchangé. */
  private receptionSettings(
    stored: Record<string, unknown>,
    data: UpdateNotificationPreferencesDto,
  ): Record<string, unknown> | null {
    const { quietHours, schedule, medicationsAnytime, emailFallback } = data;
    if (
      quietHours === undefined &&
      schedule === undefined &&
      medicationsAnytime === undefined &&
      emailFallback === undefined
    ) {
      return null;
    }
    const next = { ...stored };
    if (quietHours !== undefined || schedule !== undefined) {
      delete next.start;
      delete next.end;
      delete next.chosen;
      if (quietHours) Object.assign(next, windowFromQuietHours(quietHours));
      else if (quietHours === undefined && schedule) {
        if (schedule.start) next.start = schedule.start;
        if (schedule.end) next.end = schedule.end;
      }
    }
    if (medicationsAnytime !== undefined) {
      next.medicationsAnytime = medicationsAnytime;
    }
    if (emailFallback !== undefined) next.emailFallback = emailFallback;
    return next;
  }
}
