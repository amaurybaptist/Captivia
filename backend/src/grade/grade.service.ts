import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { NotificationEvent, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  localDay,
  localDayBounds,
  makeLocalTimeResolver,
  resolveTimeZone,
} from '../common/timezone';
import { routineOccurrencesOn, routinePlan } from '../common/care-occurrences';
import {
  CareReminder,
  CareSources,
  CareType,
  activeAnimalWhere,
  careRemindersOn,
  careSourceKey,
  loadCareSources,
  vaccineDueDay,
  vaccineEventAt,
} from '../common/care-engine';
import { queueAccountWrites } from '../common/helpers/account-queue';
import {
  careReminderLabel,
  medicationLabel,
} from '../notifications/reminder-labels';

/** Seules les routines (rappels liés à une routine) donnent des points. 2 pts par routine effectuée. */
const POINTS_PER_ROUTINE_DONE = 2;

/** Plafond défensif d'événements générés par jour et par utilisateur (anti-DoS, W0-07). */
export const MAX_EVENTS_PER_DAY = 200;

const DAY_MS = 24 * 3_600_000;
/** Pas de points au-delà de 24 h avant ou après l'heure prévue (ni en avance, ni antidaté). */
const POINTS_WINDOW_MS = DAY_MS;
/** Un soin plus ancien n'a plus d'événement (purge à 90 jours) : son statut ne se change plus. */
export const MAX_STATUS_AGE_DAYS = 90;
/** Un soin trop lointain ne se coche pas : aucune écriture sans borne dans l'avenir. */
export const MAX_STATUS_AHEAD_DAYS = 400;
export const MIN_SNOOZE_MINUTES = 5;
export const MAX_SNOOZE_MINUTES = 120;

const GRADE_THRESHOLDS: { grade: string; minPoints: number }[] = [
  { grade: 'bronze', minPoints: 0 },
  { grade: 'silver', minPoints: 500 },
  { grade: 'gold', minPoints: 1500 },
  { grade: 'platinum', minPoints: 3000 },
  { grade: 'diamond', minPoints: 5000 },
];

export function pointsToGrade(points: number): string {
  let current = GRADE_THRESHOLDS[0];
  for (const t of GRADE_THRESHOLDS) {
    if (points >= t.minPoints) current = t;
  }
  return current.grade;
}

function getNextGrade(currentGrade: string): string | null {
  const i = GRADE_THRESHOLDS.findIndex((t) => t.grade === currentGrade);
  if (i < 0 || i >= GRADE_THRESHOLDS.length - 1) return null;
  return GRADE_THRESHOLDS[i + 1].grade;
}

function getProgress(points: number): {
  currentGrade: string;
  nextGrade: string | null;
  pointsInCurrent: number;
  pointsNeededForNext: number;
  progressPercent: number;
} {
  const currentGrade = pointsToGrade(points);
  const currentIndex = GRADE_THRESHOLDS.findIndex(
    (t) => t.grade === currentGrade,
  );
  const currentMin = GRADE_THRESHOLDS[currentIndex].minPoints;
  const nextGrade = getNextGrade(currentGrade);
  const nextMin = nextGrade
    ? GRADE_THRESHOLDS[GRADE_THRESHOLDS.findIndex((t) => t.grade === nextGrade)]
        .minPoints
    : currentMin;
  const pointsInCurrent = points - currentMin;
  const pointsNeededForNext = nextMin - currentMin;
  const progressPercent =
    pointsNeededForNext > 0
      ? Math.min(100, (pointsInCurrent / pointsNeededForNext) * 100)
      : 100;
  return {
    currentGrade,
    nextGrade,
    pointsInCurrent,
    pointsNeededForNext,
    progressPercent,
  };
}

/** Événement à créer (avant insertion groupée). `sourceKey` = clé d'idempotence (unique par user + date). */
type NewEvent = Prisma.NotificationEventCreateManyInput & {
  sourceKey: string;
  scheduledAt: Date;
};

export type CareStatus = 'done' | 'skipped' | 'pending';

/** Geste fait depuis un lien de garde : `record` s'exécute dans la même transaction. */
export interface SitterGesture {
  record(tx: Prisma.TransactionClient): Promise<void>;
}

export interface OccurrenceStatusChange {
  type: CareType;
  sourceId: string;
  /** Instant du soin (`date` de l'élément d'agenda). */
  scheduledAt: string;
  status: CareStatus;
  /** Avec `pending` : reporte le rappel de N minutes ; `null` annule un report. */
  snoozeMinutes?: number | null;
}

export interface OccurrenceState {
  id: string;
  type: CareType;
  sourceId: string;
  scheduledAt: string;
  status: CareStatus | 'cancelled';
  eventId: string | null;
  snoozedUntil: string | null;
  pointsAwarded: number;
}

/** Délai d'un envoi groupé de 100 soins sur une base lente. */
const BATCH_TIMEOUT_MS = 30_000;

/**
 * Verrou du compte, pris AVANT tout événement : les gestes d'un compte (statuts, points, changement
 * de fuseau) passent l'un après l'autre. La file du compte vient en premier, comme dans la
 * suppression du compte, qui efface les événements avant de retenir la ligne `User`.
 */
export async function lockAccount(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<void> {
  await queueAccountWrites(tx, userId);
  await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
}

const eventKey = (sourceKey: string | null, at: Date): string =>
  `${sourceKey}|${at.getTime()}`;

/** Ligne `NotificationEvent` d'un rappel. */
function eventOf(
  userId: string,
  r: CareReminder,
  ctx: { locale: string; timeZone: string },
): NewEvent {
  return {
    userId,
    type:
      r.type === 'routine'
        ? r.source.type
        : r.type === 'reminder'
          ? r.source.id
          : r.type,
    label: careReminderLabel(r, ctx),
    scheduledAt: r.at,
    status: 'pending',
    pointsAwarded: 0,
    sourceKey: r.sourceKey,
    ...(r.type === 'reminder' ? {} : { animalId: r.source.animal.id }),
    ...(r.type === 'routine' ? { routineId: r.source.id } : {}),
    ...(r.type === 'medication' ? { medicationId: r.source.id } : {}),
    ...(r.type === 'vet_appointment' ? { appointmentId: r.source.id } : {}),
    ...(r.type === 'vaccination' ? { vaccinationId: r.source.id } : {}),
  };
}

/**
 * Événements de soins (`NotificationEvent`) : génération du jour, statut (« fait », « ignoré »,
 * retour à « à faire »), points et historique. Les instants viennent tous de `common/care-engine`.
 *
 * L'événement est la SEULE source du statut d'un soin ; il est unique par compte, source et
 * instant, donc créé au plus une fois, que le soin soit coché avant ou après sa génération.
 */
@Injectable()
export class GradeService {
  constructor(private readonly prisma: PrismaService) {}

  async getGrade(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { points: true, grade: true },
    });
    if (!user) return null;
    const progress = getProgress(user.points);
    // Mettre à jour le grade stocké si besoin
    if (user.grade !== progress.currentGrade) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { grade: progress.currentGrade },
      });
    }
    return {
      points: user.points,
      grade: progress.currentGrade,
      nextGrade: progress.nextGrade,
      pointsInCurrent: progress.pointsInCurrent,
      pointsNeededForNext: progress.pointsNeededForNext,
      progressPercent: Math.round(progress.progressPercent * 10) / 10,
    };
  }

  /** Fuseau IANA (repli Europe/Paris) et langue de l'utilisateur (libellés des rappels). */
  private async userSettings(
    userId: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<{ timeZone: string; locale: string }> {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { timezone: true, locale: true },
    });
    return {
      timeZone: resolveTimeZone(user?.timezone),
      locale: user?.locale ?? 'fr',
    };
  }

  /**
   * Rappels du jour LOCAL `dateStr` (défaut : aujourd'hui dans le fuseau du compte), générés s'ils
   * n'existent pas encore. La génération est idempotente et ne supprime rien : identifiants,
   * reports, envois déjà faits et points survivent à un nouvel appel. Un événement dont la source a
   * changé depuis reste en base (réactiver une routine ne doit pas donner ses points deux fois)
   * mais n'est plus rendu.
   *
   * `create: false` : lecture seule (jour passé, où rien n'est plus à rappeler).
   */
  async getOrCreateTodayEvents(
    userId: string,
    dateStr?: string,
    { create = true }: { create?: boolean } = {},
  ) {
    const { timeZone, locale } = await this.userSettings(userId);
    const day = dateStr ?? localDay(new Date(), timeZone);
    const { start, end } = localDayBounds(day, timeZone);
    const readEvents = () =>
      this.prisma.notificationEvent.findMany({
        where: { userId, scheduledAt: { gte: start, lte: end } },
        orderBy: { scheduledAt: 'asc' },
        take: MAX_EVENTS_PER_DAY * 2,
      });

    const [reminders, existing] = await Promise.all([
      this.remindersOf(userId, day, timeZone),
      readEvents(),
    ]);
    let events = existing;
    const present = new Set(
      events.map((e) => eventKey(e.sourceKey, e.scheduledAt)),
    );
    const missing = reminders.filter(
      (r) => !present.has(eventKey(r.sourceKey, r.at)),
    );
    const budget = Math.max(0, MAX_EVENTS_PER_DAY - events.length);
    if (create && missing.length > 0 && budget > 0) {
      await this.prisma.notificationEvent.createMany({
        data: missing
          .slice(0, budget)
          .map((r) => eventOf(userId, r, { locale, timeZone })),
        skipDuplicates: true,
      });
      events = await readEvents();
    }

    const current = new Map(
      reminders.map((r) => [eventKey(r.sourceKey, r.at), r]),
    );
    return events
      .filter((e) => e.status !== 'dismissed' && e.status !== 'obsolete')
      .flatMap((e) => {
        const reminder = current.get(eventKey(e.sourceKey, e.scheduledAt));
        if (e.sourceKey && !reminder) return [];
        return [
          {
            ...this.eventView(e),
            // Intitulé actuel : un soin renommé depuis la génération, une langue changée.
            label: reminder
              ? careReminderLabel(reminder, { locale, timeZone })
              : e.label,
            animalId: e.animalId ?? null,
            animalName:
              reminder && reminder.type !== 'reminder'
                ? reminder.source.animal.name
                : null,
          },
        ];
      });
  }

  /** Rappels du jour pour l'écran : rien n'est créé pour un jour déjà passé. */
  async listEvents(userId: string, date?: string) {
    const { timeZone } = await this.userSettings(userId);
    const today = localDay(new Date(), timeZone);
    return this.getOrCreateTodayEvents(userId, date ?? today, {
      create: !date || date >= today,
    });
  }

  /** Rappels du jour, sans doublon, plafonnés par ordre de priorité. */
  private async remindersOf(
    userId: string,
    day: string,
    timeZone: string,
  ): Promise<CareReminder[]> {
    const sources = await loadCareSources(this.prisma, {
      userId,
      fromDay: day,
      toDay: day,
      timeZone,
      withFutureAppointments: true,
    });
    const seen = new Set<string>();
    const reminders = careRemindersOn(
      sources,
      day,
      timeZone,
      makeLocalTimeResolver(timeZone),
    ).filter((r) => {
      const key = eventKey(r.sourceKey, r.at);
      return seen.has(key) ? false : seen.add(key);
    });
    return (await this.withoutSettledVaccines(userId, reminders)).slice(
      0,
      MAX_EVENTS_PER_DAY,
    );
  }

  /** Un vaccin déjà coché n'est plus annoncé à J-30 ni à J-7. */
  private async withoutSettledVaccines(
    userId: string,
    reminders: CareReminder[],
  ): Promise<CareReminder[]> {
    const early = reminders.filter(
      (r) =>
        r.type === 'vaccination' && r.at.getTime() < r.occurrenceAt.getTime(),
    );
    if (early.length === 0) return reminders;
    const settled = await this.prisma.notificationEvent.findMany({
      where: {
        userId,
        status: { in: ['done', 'skipped'] },
        OR: early.map((r) => ({
          sourceKey: r.sourceKey,
          scheduledAt: r.occurrenceAt,
        })),
      },
      select: { sourceKey: true },
    });
    const keys = new Set(settled.map((e) => e.sourceKey));
    return reminders.filter(
      (r) => !early.includes(r) || !keys.has(r.sourceKey),
    );
  }

  private eventView(e: NotificationEvent) {
    return {
      id: e.id,
      type: e.type,
      label: e.label,
      scheduledAt: e.scheduledAt.toISOString(),
      status: e.status,
      pointsAwarded: e.pointsAwarded,
      snoozedUntil: e.snoozedUntil?.toISOString() ?? null,
      routineId: e.routineId ?? undefined,
      medicationId: e.medicationId ?? undefined,
      appointmentId: e.appointmentId ?? undefined,
      vaccinationId: e.vaccinationId ?? undefined,
    };
  }

  // ---------------------------------------------------------------------------
  // Statut d'un soin
  // ---------------------------------------------------------------------------

  /**
   * Statut d'un rappel par son identifiant (`null` : inconnu, supprimé, ou animal archivé). Une
   * répétition identique ne change rien et réussit ; « pending » annule un geste.
   */
  async setEventStatus(userId: string, eventId: string, status: CareStatus) {
    const { timeZone } = await this.userSettings(userId);
    const event = await this.prisma.$transaction(async (tx) => {
      await lockAccount(tx, userId);
      const locked = await this.lockEvent(tx, userId, { id: eventId });
      if (
        !locked ||
        locked.status === 'dismissed' ||
        locked.status === 'obsolete'
      ) {
        return null;
      }
      return this.applyStatus(tx, locked, status, timeZone);
    });
    if (!event) return null;
    return { event: this.eventView(event), grade: await this.getGrade(userId) };
  }

  /**
   * Statut de soins de l'agenda, désignés par leur source et leur instant. L'événement est créé au
   * besoin : un soin se coche même si aucun rappel n'a encore été généré. Chaque soin doit exister
   * (même calcul que l'agenda) et appartenir au compte, sinon 404 ; tout ou rien.
   *
   * `sitter` : geste de la personne qui garde l'animal. Il ne donne pas de points au propriétaire.
   */
  async setOccurrenceStatuses(
    userId: string,
    changes: OccurrenceStatusChange[],
    now: Date = new Date(),
    sitter?: SitterGesture,
  ): Promise<OccurrenceState[]> {
    const instants = changes.map((change) => {
      const at = new Date(change.scheduledAt);
      const age = now.getTime() - at.getTime();
      if (
        Number.isNaN(at.getTime()) ||
        age > MAX_STATUS_AGE_DAYS * DAY_MS ||
        age < -MAX_STATUS_AHEAD_DAYS * DAY_MS
      ) {
        throw new BadRequestException(
          `scheduledAt must be between ${MAX_STATUS_AGE_DAYS} days ago and ${MAX_STATUS_AHEAD_DAYS} days ahead`,
        );
      }
      return at;
    });

    return this.prisma.$transaction(
      async (tx) => {
        await lockAccount(tx, userId);
        const { timeZone, locale } = await this.userSettings(userId, tx);
        const resolve = makeLocalTimeResolver(timeZone);
        const sourcesByDay = new Map<string, CareSources>();
        const out: OccurrenceState[] = [];
        for (const [i, change] of changes.entries()) {
          const at = instants[i];
          if (change.type === 'vet_appointment') {
            out.push(await this.setAppointmentStatus(tx, userId, change, at));
            continue;
          }

          // Un vaccin est dû un jour, sans heure : son événement est posé à 08:00 heure locale.
          const day =
            change.type === 'vaccination' && at.getTime() % DAY_MS === 0
              ? at.toISOString().slice(0, 10)
              : localDay(at, timeZone);
          let sources = sourcesByDay.get(day);
          if (!sources) {
            sources = await loadCareSources(tx, {
              userId,
              fromDay: day,
              toDay: day,
              timeZone,
            });
            sourcesByDay.set(day, sources);
          }
          const reminder = this.occurrenceReminder(
            sources,
            change,
            day,
            at,
            timeZone,
            resolve,
          );
          out.push(
            await this.setEventStatusOf(
              tx,
              userId,
              change,
              at,
              change.type === 'vaccination' ? vaccineEventAt(day, resolve) : at,
              reminder && eventOf(userId, reminder, { locale, timeZone }),
              timeZone,
              now,
              sitter,
            ),
          );
        }
        await sitter?.record(tx);
        return out;
      },
      { timeout: BATCH_TIMEOUT_MS },
    );
  }

  /** Le soin désigné existe-t-il à cet instant ? Son rappel, sinon `null`. */
  private occurrenceReminder(
    sources: CareSources,
    change: OccurrenceStatusChange,
    day: string,
    at: Date,
    timeZone: string,
    resolve: ReturnType<typeof makeLocalTimeResolver>,
  ): CareReminder | null {
    const sourceKey = careSourceKey(change.type, change.sourceId);
    if (change.type === 'vaccination') {
      const source = sources.vaccinations.find((v) => v.id === change.sourceId);
      if (!source || vaccineDueDay(source) !== day) return null;
      const eventAt = vaccineEventAt(day, resolve);
      return {
        type: 'vaccination',
        source,
        sourceKey,
        at: eventAt,
        occurrenceAt: eventAt,
      };
    }
    return (
      careRemindersOn(sources, day, timeZone, resolve).find(
        (r) => r.sourceKey === sourceKey && r.at.getTime() === at.getTime(),
      ) ?? null
    );
  }

  private async setEventStatusOf(
    tx: Prisma.TransactionClient,
    userId: string,
    change: OccurrenceStatusChange,
    at: Date,
    eventAt: Date,
    data: NewEvent | null,
    timeZone: string,
    now: Date,
    sitter?: SitterGesture,
  ): Promise<OccurrenceState> {
    const event = await this.changedEvent(
      tx,
      userId,
      change,
      eventAt,
      data,
      timeZone,
      now,
      sitter,
    );
    return {
      id: `${change.type}:${change.sourceId}:${at.toISOString()}`,
      type: change.type,
      sourceId: change.sourceId,
      scheduledAt: at.toISOString(),
      status: event ? (event.status as CareStatus) : 'pending',
      eventId: event?.id ?? null,
      snoozedUntil: event?.snoozedUntil?.toISOString() ?? null,
      pointsAwarded: event?.pointsAwarded ?? 0,
    };
  }

  /** L'événement du soin, une fois le geste appliqué ; `null` : rien à changer, rien en base. */
  private async changedEvent(
    tx: Prisma.TransactionClient,
    userId: string,
    change: OccurrenceStatusChange,
    scheduledAt: Date,
    data: NewEvent | null,
    timeZone: string,
    now: Date,
    sitter?: SitterGesture,
  ): Promise<NotificationEvent | null> {
    const { status, snoozeMinutes } = change;
    const where = {
      sourceKey: careSourceKey(change.type, change.sourceId),
      scheduledAt,
    };
    let locked = await this.lockEvent(tx, userId, where);
    // Un soin qui n'existe plus (horaire modifié) ne peut qu'être décoché.
    if (!data && (!locked || locked.status === 'pending')) {
      throw new NotFoundException('Care occurrence not found');
    }
    if (!locked) {
      if (status === 'pending' && typeof snoozeMinutes !== 'number') {
        return null;
      }
      await tx.notificationEvent.createMany({
        data: [data as NewEvent],
        skipDuplicates: true,
      });
      locked = await this.lockEvent(tx, userId, where);
      if (!locked) throw new NotFoundException('Care occurrence not found');
    }
    const updated = await this.applyStatus(
      tx,
      locked,
      status,
      timeZone,
      now,
      sitter !== undefined,
    );
    if (snoozeMinutes === null) return this.clearSnooze(tx, updated, now);
    return snoozeMinutes === undefined
      ? updated
      : this.applySnooze(tx, updated, snoozeMinutes, now);
  }

  /** Un rendez-vous porte lui-même son statut : fait, annulé ou prévu. */
  private async setAppointmentStatus(
    tx: Prisma.TransactionClient,
    userId: string,
    change: OccurrenceStatusChange,
    at: Date,
  ): Promise<OccurrenceState> {
    if (typeof change.snoozeMinutes === 'number') {
      throw new BadRequestException('A vet appointment cannot be snoozed');
    }
    const stored = {
      done: 'done',
      skipped: 'cancelled',
      pending: 'scheduled',
    }[change.status];
    const { count } = await tx.vetAppointment.updateMany({
      where: {
        id: change.sourceId,
        date: at,
        animal: activeAnimalWhere(userId),
      },
      data: { status: stored },
    });
    if (count === 0) throw new NotFoundException('Care occurrence not found');
    return {
      id: `vet_appointment:${change.sourceId}:${at.toISOString()}`,
      type: 'vet_appointment',
      sourceId: change.sourceId,
      scheduledAt: at.toISOString(),
      status: change.status === 'skipped' ? 'cancelled' : change.status,
      eventId: null,
      snoozedUntil: null,
      pointsAwarded: 0,
    };
  }

  /**
   * Lit et VERROUILLE un événement du compte : deux gestes simultanés sur le même soin passent
   * l'un après l'autre, jamais deux fois les points.
   */
  private async lockEvent(
    tx: Prisma.TransactionClient,
    userId: string,
    key: { id: string } | { sourceKey: string; scheduledAt: Date },
  ): Promise<NotificationEvent | null> {
    const event = await tx.notificationEvent.findFirst({
      where: {
        ...key,
        userId,
        OR: [{ animalId: null }, { animal: { archivedAt: null } }],
      },
      select: { id: true },
    });
    if (!event) return null;
    await tx.$queryRaw`SELECT 1 FROM "NotificationEvent" WHERE "id" = ${event.id} FOR UPDATE`;
    return tx.notificationEvent.findUnique({ where: { id: event.id } });
  }

  /** Change le statut d'un événement verrouillé, avec ses points et sa ligne d'historique. */
  private async applyStatus(
    tx: Prisma.TransactionClient,
    ev: NotificationEvent,
    status: CareStatus,
    timeZone: string,
    now: Date = new Date(),
    bySitter = false,
  ): Promise<NotificationEvent> {
    if (ev.status === status) return ev;

    // Le propriétaire reprend la main : le soin n'est plus « fait par la personne qui garde ».
    if (!bySitter && ev.sourceKey) {
      await tx.careShareEntry.deleteMany({
        where: {
          kind: 'check',
          sourceKey: ev.sourceKey,
          scheduledAt: ev.scheduledAt,
          share: { userId: ev.userId },
        },
      });
    }
    const points =
      status === 'done' && !bySitter
        ? await this.pointsFor(tx, ev, timeZone, now)
        : 0;
    const updated = await tx.notificationEvent.update({
      where: { id: ev.id },
      data: {
        status,
        dispatchLeaseUntil: null,
        pointsAwarded: points,
        // Un geste annulé après l'heure ne fait pas resonner un rappel déjà passé.
        ...(status === 'pending' &&
        !ev.notifiedAt &&
        (ev.snoozedUntil ?? ev.scheduledAt).getTime() <= now.getTime()
          ? { notifiedAt: now }
          : {}),
      },
    });

    if (points !== ev.pointsAwarded) {
      await tx.$executeRaw`UPDATE "User" SET "points" = GREATEST("points" + ${points - ev.pointsAwarded}, 0) WHERE "id" = ${ev.userId}`;
      const user = await tx.user.findUniqueOrThrow({
        where: { id: ev.userId },
        select: { points: true },
      });
      await tx.user.update({
        where: { id: ev.userId },
        data: { grade: pointsToGrade(user.points) },
      });
    }

    if (status === 'done') await this.logCare(tx, ev, timeZone, now);
    else if (ev.status === 'done') {
      await tx.actionLog.deleteMany({ where: { id: ev.id } });
    }
    return updated;
  }

  /**
   * Points d'un soin fait : seules les routines en donnent, dans les 24 h autour de l'heure prévue,
   * et pas plus de fois par jour qu'il n'y a d'occurrences (déplacer l'heure d'une routine entre
   * deux gestes ne crée pas de points).
   */
  private async pointsFor(
    tx: Prisma.TransactionClient,
    ev: NotificationEvent,
    timeZone: string,
    now: Date,
  ): Promise<number> {
    if (
      !ev.routineId ||
      Math.abs(ev.scheduledAt.getTime() - now.getTime()) > POINTS_WINDOW_MS
    ) {
      return 0;
    }
    const routine = await tx.routine.findUnique({
      where: { id: ev.routineId },
      select: {
        schedule: true,
        frequency: true,
        createdAt: true,
        active: true,
      },
    });
    const plan = routine && routinePlan(routine, timeZone);
    if (!plan) return 0;
    const day = localDay(ev.scheduledAt, timeZone);
    const { start, end } = localDayBounds(day, timeZone);
    const rewarded = await tx.notificationEvent.count({
      where: {
        userId: ev.userId,
        routineId: ev.routineId,
        scheduledAt: { gte: start, lte: end },
        pointsAwarded: { gt: 0 },
        id: { not: ev.id },
      },
    });
    const planned = routineOccurrencesOn(
      plan,
      day,
      makeLocalTimeResolver(timeZone),
    ).length;
    return rewarded < planned ? POINTS_PER_ROUTINE_DONE : 0;
  }

  /**
   * Trace d'un soin fait dans l'historique de l'animal, conservée au-delà des événements (purgés à
   * 90 jours). Même identifiant que l'événement : une annulation la retrouve sans lien en base.
   * Rendez-vous et vaccins ont déjà leur propre ligne dans le carnet.
   */
  private async logCare(
    tx: Prisma.TransactionClient,
    ev: NotificationEvent,
    timeZone: string,
    now: Date,
  ): Promise<void> {
    if (!ev.animalId || (!ev.routineId && !ev.medicationId)) return;
    const [routine, medication] = await Promise.all([
      ev.routineId
        ? tx.routine.findUnique({ where: { id: ev.routineId } })
        : null,
      ev.medicationId
        ? tx.medication.findUnique({ where: { id: ev.medicationId } })
        : null,
    ]);
    const earlierDay =
      localDay(ev.scheduledAt, timeZone) < localDay(now, timeZone);
    await tx.actionLog.createMany({
      data: [
        {
          id: ev.id,
          animalId: ev.animalId,
          type: ev.medicationId ? 'medication' : (routine?.type ?? ev.type),
          note: medication
            ? medicationLabel(medication)
            : (routine?.name ?? null),
          // Soin d'hier coché ce matin : il a eu lieu hier.
          doneAt: earlierDay ? ev.scheduledAt : now,
        },
      ],
      skipDuplicates: true,
    });
  }

  // ---------------------------------------------------------------------------
  // Report et suppression
  // ---------------------------------------------------------------------------

  /** Reporte le rappel d'un soin à faire, jamais avant son heure ni avant un report précédent. */
  async snoozeEvent(userId: string, eventId: string, minutes?: number) {
    const prefs = await this.prisma.notificationPreference.findUnique({
      where: { userId },
      select: { snooze: true },
    });
    const event = await this.prisma.$transaction(async (tx) => {
      const locked = await this.lockEvent(tx, userId, { id: eventId });
      if (!locked || locked.status !== 'pending') return null;
      return this.applySnooze(tx, locked, minutes ?? prefs?.snooze ?? 15);
    });
    if (!event) return null;
    return {
      ...event,
      scheduledAt: event.scheduledAt.toISOString(),
      snoozedUntil: event.snoozedUntil?.toISOString() ?? null,
    };
  }

  private applySnooze(
    tx: Prisma.TransactionClient,
    ev: NotificationEvent,
    minutes: number,
    now: Date = new Date(Date.now()),
  ): Promise<NotificationEvent> {
    const delay = Math.min(
      MAX_SNOOZE_MINUTES,
      Math.max(MIN_SNOOZE_MINUTES, minutes),
    );
    const base = Math.max(
      now.getTime(),
      ev.scheduledAt.getTime(),
      ev.snoozedUntil?.getTime() ?? 0,
    );
    return tx.notificationEvent.update({
      where: { id: ev.id },
      data: {
        snoozedUntil: new Date(base + delay * 60_000),
        deliveryVersion: { increment: 1 },
        dispatchLeaseUntil: null,
        notifiedAt: null,
      },
    });
  }

  /**
   * Annule un report : le rappel revient à son heure. Déjà passée, elle ne sonne pas une seconde
   * fois.
   */
  private async clearSnooze(
    tx: Prisma.TransactionClient,
    ev: NotificationEvent,
    now: Date,
  ): Promise<NotificationEvent> {
    if (!ev.snoozedUntil || ev.status !== 'pending') return ev;
    return tx.notificationEvent.update({
      where: { id: ev.id },
      data: {
        snoozedUntil: null,
        deliveryVersion: { increment: 1 },
        dispatchLeaseUntil: null,
        notifiedAt: ev.scheduledAt.getTime() <= now.getTime() ? now : null,
      },
    });
  }

  /**
   * Supprime le rappel du jour (l'événement affiché), pas la routine. Un soin « fait » n'est pas
   * supprimable : le regénérer permettrait de recréditer ses points.
   */
  async deleteEvent(userId: string, eventId: string): Promise<boolean> {
    const deleted = await this.prisma.notificationEvent.updateMany({
      where: {
        id: eventId,
        userId,
        status: { notIn: ['done', 'dismissed', 'obsolete'] },
      },
      data: { status: 'dismissed' },
    });
    return deleted.count > 0;
  }
}
