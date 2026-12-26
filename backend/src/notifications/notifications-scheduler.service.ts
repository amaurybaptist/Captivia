import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { GradeService } from '../grade/grade.service';
import { MailService } from '../mail/mail.service';
import { CareReminder, latestVaccinations } from '../common/care-engine';
import { LocalTimeResolver } from '../common/care-occurrences';
import { DeliveryWindow, deliveryWindowOf } from '../common/delivery-window';
import {
  addDays,
  localDay,
  localDayBounds,
  makeLocalTimeResolver,
  resolveTimeZone,
} from '../common/timezone';
import { CareChanges } from './care-changes';
import { ClinicalVisitNoticeService } from './clinical-visit-notice.service';
import {
  MAX_DELIVERY_ATTEMPTS,
  NotificationDeliveryService,
} from './notification-delivery.service';
import {
  effectiveChannel,
  emailFallbackEnabled,
} from './notification-channels';
import { NATIVE_PUSH_RUN_BUDGET_MS } from './native-push-sender';
import { PUSH_SENDER, PushReminderPayload, PushSender } from './push-sender';
import {
  MAX_LATE_MS,
  REMINDER_EVENT_SELECT,
  ReminderEvent,
  attemptsOf,
  currentReminder,
  localReminderFor,
  planReminder,
} from './reminder-plan';
import {
  careReminderLabel,
  groupedRemindersList,
  groupedRemindersTitle,
  reminderTypeLabel,
  scheduledForLabel,
  withoutLinks,
} from './reminder-labels';

/** Clé du verrou consultatif Postgres du job de rappels (constante arbitraire, propre au job). */
export const REMINDERS_LOCK_KEY = 4_731_202_610;
/** Bornes par exécution (anti-emballement) ; ce qui dépasse part à la minute suivante. */
export const MAX_DISPATCH_PER_RUN = 1000;
export const MAX_GENERATIONS_PER_RUN = 300;
/**
 * Messages envoyés en parallèle (par lot) : un message = les push d'un utilisateur (≤ 10 appareils,
 * 5 s max chacun) ou un e-mail. Borne la charge réseau et la durée d'un lot.
 */
export const DISPATCH_CONCURRENCY = 10;
/**
 * Passage complet, même sans rien de dû : filet pour un changement que cette instance n'a pas vu
 * (deux instances pendant un déploiement). Entre deux, la base n'est interrogée que s'il y a un
 * rappel à donner ou un changement signalé : elle peut se mettre en veille.
 */
export const FULL_PASS_EVERY_MS = 30 * 60_000;
export const REMINDER_LEASE_MS = 15 * 60_000;
/** Jours locaux recouvrant les 26h rattrapables, changement d'heure compris. */
export function catchUpDays(
  now: Date,
  timeZone: string,
  checkpoint: Date | null,
): string[] {
  const today = localDay(now, timeZone);
  if (!checkpoint || checkpoint >= now) return [today];
  const checkpointDay = localDay(checkpoint, timeZone);
  if (checkpointDay >= today) return [today];
  const cutoff = localDay(new Date(now.getTime() - MAX_LATE_MS), timeZone);
  const first = checkpointDay > cutoff ? checkpointDay : cutoff;
  const days: string[] = [];
  for (let day = first; day <= today; day = addDays(day, 1)) days.push(day);
  return days;
}
/**
 * E-mails de routines par compte et par 24 h : au-delà, les routines n'en envoient plus. Les
 * traitements, vaccins et rendez-vous partent toujours.
 */
export const MAX_ROUTINE_EMAILS_PER_DAY = 30;
const USER_PAGE_SIZE = 500;
const EVENT_PAGE_SIZE = 1000;
/** Marge entre l'horloge de cette instance et celle de la base. */
const CLOCK_SKEW_MS = 60_000;

export interface ReminderRunResult {
  locked: boolean;
  generated: number;
  due: number;
  emailed: number;
  pushed: number;
  failed: number;
}

/** Un rappel réservé, prêt à partir. */
interface ReadyReminder {
  event: ReminderEvent;
  reminder: CareReminder | null;
  label: string;
  late: boolean;
  timeZone: string;
  window: DeliveryWindow | null;
}

interface UserMessage {
  userId: string;
  reminders: ReadyReminder[];
}

/** `partial` : au moins un appareil atteint, un autre à retenter. */
type PushOutcome = 'reached' | 'partial' | 'unreachable' | 'failed';

const errorText = (error: unknown): string =>
  error instanceof Error ? error.message : 'erreur inconnue';

/**
 * Planificateur unique des rappels : routines, traitements, vaccins, rendez-vous, rappels
 * personnels.
 *
 * Chaque minute, `tick` ne fait rien (aucune requête) tant qu'aucun rappel n'est dû, qu'aucun
 * compte n'a changé et que le passage complet n'est pas à l'heure. Sinon, un passage :
 *  1. verrou consultatif Postgres (une seule instance travaille) ;
 *  2. génère les NotificationEvent du jour (fuseau `User.timezone`) des comptes nouveaux ou
 *     modifiés, via `GradeService.getOrCreateTodayEvents` (idempotent) ;
 *  3. réserve ceux qui partent avec `notifiedAt` et une réservation expirante, récupérable après un arrêt ;
 *  4. APRÈS la transaction (verrou et connexion libérés), envoie par lots : un service push ou SMTP
 *     lent ne bloque ni le verrou ni la transaction. Un envoi en échec est libéré et retenté après
 *     un délai croissant.
 *
 * Rattrapage borné : pendant les heures calmes il attend leur fin ; après un arrêt du
 * serveur, le premier passage rattrape les 26 dernières heures, en un seul message par personne,
 * avec la dernière occurrence de chaque soin. Un compte qu'aucun canal n'atteint voit ses soins à
 * faire dans l'agenda.
 */
@Injectable()
export class NotificationsSchedulerService {
  private readonly logger = new Logger(NotificationsSchedulerService.name);
  /** userId → jour local déjà généré par cette instance. */
  private readonly generatedDay = new Map<string, string>();
  /** Exécution en cours dans CETTE instance (les envois d'un passage peuvent durer). */
  private running = false;
  /** Prochain rappel connu, et prochain passage complet (0 : dès que possible). */
  private wakeAt = 0;
  private fullPassAt = 0;
  private nextMidnight = 0;
  /** Heure de la dernière lecture complète des sources. */
  private scannedAt: Date | null = null;
  private lastPassAt: Date | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly gradeService: GradeService,
    private readonly mailService: MailService,
    @Inject(PUSH_SENDER) private readonly pushSender: PushSender,
    private readonly deliveries: NotificationDeliveryService,
    private readonly changes: CareChanges,
    @Optional() private readonly visitNotices?: ClinicalVisitNoticeService,
  ) {}
  get nextWakeAt(): Date | null {
    if (this.changes.pending) return new Date();
    const at = Math.min(this.wakeAt, this.nextMidnight);
    return Number.isFinite(at) ? new Date(at) : null;
  }
  get busy(): boolean {
    return this.running;
  }

  get enabled(): boolean {
    return (
      process.env.NODE_ENV !== 'test' &&
      process.env.REMINDERS_ENABLED !== 'false' &&
      process.env.NOTIFICATIONS_SCHEDULER_ENABLED !== 'false'
    );
  }

  /** État du planificateur, pour la supervision : aucun passage depuis 35 min = panne. */
  get health(): { enabled: boolean; lastPassAt: string | null } {
    return {
      enabled: this.enabled,
      lastPassAt: this.lastPassAt?.toISOString() ?? null,
    };
  }

  @Cron('* * * * *', { name: 'reminders' })
  async handleCron(): Promise<void> {
    if (!this.enabled) return;
    try {
      const res = await this.tick();
      if (res && res.due > 0) {
        this.logger.log(
          `Rappels : ${res.due} dus, ${res.emailed} e-mails, ${res.pushed} push, ${res.failed} échecs.`,
        );
      }
    } catch (error) {
      this.logger.error(`Job de rappels en échec : ${errorText(error)}`);
    }
  }

  /** Un passage s'il y a une raison ; `null` sinon, sans aucune requête. */
  async tick(now: Date = new Date()): Promise<ReminderRunResult | null> {
    if (this.running) return null;
    const full = now.getTime() >= this.fullPassAt;
    if (!full && now.getTime() < this.wakeAt && !this.changes.pending) {
      return null;
    }
    return this.run(now, full);
  }

  /** Un passage complet, sans condition. */
  runOnce(now: Date = new Date()): Promise<ReminderRunResult> {
    return this.run(now, true);
  }

  /**
   * Le verrou est `pg_try_advisory_xact_lock` pris dans une transaction interactive : avec
   * PgBouncer en mode transaction (Neon pooled), un verrou de SESSION (`pg_try_advisory_lock`)
   * pourrait être pris et relâché sur des connexions serveur différentes. Le verrou de transaction
   * est libéré automatiquement, y compris en cas de crash.
   */
  private async run(now: Date, full: boolean): Promise<ReminderRunResult> {
    const result: ReminderRunResult = {
      locked: false,
      generated: 0,
      due: 0,
      emailed: 0,
      pushed: 0,
      failed: 0,
    };
    if (this.running) {
      this.logger.debug('Exécution précédente encore en cours : tick ignoré.');
      return result;
    }
    this.running = true;
    const changed = this.changes.take();
    try {
      const collected = await this.prisma.$transaction(
        async (tx) => {
          const rows = await tx.$queryRaw<{ locked: boolean }[]>(
            Prisma.sql`SELECT pg_try_advisory_xact_lock(${REMINDERS_LOCK_KEY}::bigint) AS locked`,
          );
          if (!rows[0]?.locked) {
            this.logger.debug(
              'Verrou de rappels détenu par une autre instance.',
            );
            return null;
          }
          await tx.notificationEvent.updateMany({
            where: { status: 'pending', dispatchLeaseUntil: { lte: now } },
            data: { notifiedAt: null, dispatchLeaseUntil: null },
          });
          const checkpoint = full
            ? await tx.automationJobState.findUnique({
                where: { name: 'reminders' },
                select: { lastCompletedAt: true },
              })
            : null;
          const generation = full
            ? await this.generateAll(
                now,
                changed,
                checkpoint?.lastCompletedAt ?? null,
              )
            : await this.generateFor(now, changed);
          if (full && generation.complete) {
            await tx.$executeRaw`INSERT INTO "AutomationJobState" ("name","lastCompletedAt") VALUES ('reminders',${now}) ON CONFLICT ("name") DO UPDATE SET "lastCompletedAt"=GREATEST("AutomationJobState"."lastCompletedAt",EXCLUDED."lastCompletedAt")`;
          }
          return { generation, ...(await this.claimDue(tx, now)) };
        },
        { maxWait: 10_000, timeout: 4 * 60 * 1000 },
      );
      if (!collected) {
        changed.forEach((id) => this.changes.mark(id));
        return result;
      }

      const { generation, ready, waitUntil } = collected;
      const sent = await this.dispatch(ready, now);
      const visitWake = await this.visitNotices
        ?.drain(now)
        .catch((error: unknown) => {
          this.logger.warn(
            `Boîte de sortie de visites en échec : ${errorText(error)}`,
          );
          return new Date(now.getTime() + 60_000);
        });
      const next = [
        visitWake,
        await this.nextDueAt(now),
        waitUntil,
        sent.retryAt,
        generation.complete ? null : now,
      ].flatMap((d) => (d ? [d.getTime()] : []));
      this.wakeAt = next.length > 0 ? Math.min(...next) : Infinity;
      if (full && generation.complete) {
        this.nextMidnight = generation.nextMidnight;
        this.fullPassAt = Math.min(
          now.getTime() + FULL_PASS_EVERY_MS,
          generation.nextMidnight,
        );
      }
      this.lastPassAt = new Date();
      this.changes.reconciled();
      return {
        locked: true,
        generated: generation.generated,
        due: ready.length,
        emailed: sent.emailed,
        pushed: sent.pushed,
        failed: sent.failed,
      };
    } catch (error) {
      changed.forEach((id) => this.changes.mark(id));
      this.wakeAt = 0;
      throw error;
    } finally {
      this.running = false;
    }
  }

  // ---------------------------------------------------------------------------
  // Génération du jour
  // ---------------------------------------------------------------------------

  /** Tous les comptes qui ont des soins : le jour a changé, ou une source a été modifiée. */
  private async generateAll(
    now: Date,
    changed: string[],
    checkpoint: Date | null,
  ) {
    const scanStart = new Date();
    const stale = new Set([...changed, ...(await this.changedSinceLastScan())]);
    let generated = 0;
    let complete = true;
    let nextMidnight = Infinity;
    const timeZones = new Set<string>();
    let cursor: string | undefined;
    for (;;) {
      const users = await this.prisma.user.findMany({
        where: {
          OR: [
            { notificationPreferences: { some: {} } },
            {
              animals: {
                some: {
                  archivedAt: null,
                  OR: [
                    { routines: { some: { active: true } } },
                    { medications: { some: { active: true } } },
                    { vetAppointments: { some: { status: 'scheduled' } } },
                    { vaccinations: { some: { nextDueDate: { not: null } } } },
                  ],
                },
              },
            },
          ],
        },
        select: { id: true, timezone: true },
        orderBy: { id: 'asc' },
        take: USER_PAGE_SIZE,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      for (const user of users) {
        const timeZone = resolveTimeZone(user.timezone);
        if (!timeZones.has(timeZone)) {
          timeZones.add(timeZone);
          const { end } = localDayBounds(localDay(now, timeZone), timeZone);
          nextMidnight = Math.min(nextMidnight, end.getTime() + 1);
        }
        const day = localDay(now, timeZone);
        if (this.generatedDay.get(user.id) === day && !stale.has(user.id)) {
          continue;
        }
        if (generated >= MAX_GENERATIONS_PER_RUN) {
          complete = false;
          // Repris à la minute suivante : ces changements ne doivent pas être oubliés.
          if (stale.has(user.id)) this.changes.mark(user.id);
          continue;
        }
        if (await this.generate(user.id, now, timeZone, checkpoint))
          generated++;
        else complete = false;
      }
      if (users.length < USER_PAGE_SIZE) break;
      cursor = users[users.length - 1].id;
    }
    this.scannedAt = scanStart;
    return { generated, complete, nextMidnight };
  }

  /** Seulement les comptes modifiés sur cette instance. */
  private async generateFor(now: Date, changed: string[]) {
    const batch = changed.slice(0, MAX_GENERATIONS_PER_RUN);
    changed
      .slice(MAX_GENERATIONS_PER_RUN)
      .forEach((id) => this.changes.mark(id));
    const users =
      batch.length === 0
        ? []
        : await this.prisma.user.findMany({
            where: { id: { in: batch } },
            select: { id: true, timezone: true },
          });
    let generated = 0;
    let complete = batch.length === changed.length;
    for (const user of users) {
      if (await this.generate(user.id, now, resolveTimeZone(user.timezone)))
        generated++;
      else {
        this.changes.mark(user.id);
        complete = false;
      }
    }
    return { generated, complete, nextMidnight: Infinity };
  }

  private async generate(
    userId: string,
    now: Date,
    timeZone: string,
    checkpoint: Date | null = null,
  ): Promise<boolean> {
    try {
      const days = catchUpDays(now, timeZone, checkpoint);
      for (const day of days)
        await this.gradeService.getOrCreateTodayEvents(userId, day);
      this.generatedDay.set(userId, localDay(now, timeZone));
      return true;
    } catch (error) {
      this.logger.warn(
        `Génération des rappels impossible pour ${userId} : ${errorText(error)}`,
      );
      return false;
    }
  }

  /** Comptes dont une source a changé depuis la dernière lecture (autre instance comprise). */
  private async changedSinceLastScan(): Promise<string[]> {
    if (!this.scannedAt) return [];
    const updatedAt = {
      gte: new Date(this.scannedAt.getTime() - CLOCK_SKEW_MS),
    };
    const some = { some: { updatedAt } };
    const users = await this.prisma.user.findMany({
      where: {
        OR: [
          { updatedAt },
          { notificationPreferences: some },
          {
            animals: {
              some: {
                OR: [
                  { updatedAt },
                  { routines: some },
                  { medications: some },
                  { vetAppointments: some },
                  { vaccinations: some },
                ],
              },
            },
          },
        ],
      },
      select: { id: true },
    });
    return users.map((u) => u.id);
  }

  /** Prochain rappel à donner déjà connu. */
  private async nextDueAt(now: Date): Promise<Date | null> {
    const open = { status: 'pending', notifiedAt: null };
    const [scheduled, snoozed, leased] = await Promise.all([
      this.prisma.notificationEvent.findFirst({
        where: { ...open, snoozedUntil: null, scheduledAt: { gt: now } },
        orderBy: { scheduledAt: 'asc' },
        select: { scheduledAt: true },
      }),
      this.prisma.notificationEvent.findFirst({
        where: { ...open, snoozedUntil: { gt: now } },
        orderBy: { snoozedUntil: 'asc' },
        select: { snoozedUntil: true },
      }),
      this.prisma.notificationEvent.findFirst({
        where: { status: 'pending', dispatchLeaseUntil: { gt: now } },
        orderBy: { dispatchLeaseUntil: 'asc' },
        select: { dispatchLeaseUntil: true },
      }),
    ]);
    const instants = [
      scheduled?.scheduledAt,
      snoozed?.snoozedUntil,
      leased?.dispatchLeaseUntil,
    ].flatMap((d) => (d ? [d.getTime()] : []));
    return instants.length > 0 ? new Date(Math.min(...instants)) : null;
  }

  // ---------------------------------------------------------------------------
  // Réservation
  // ---------------------------------------------------------------------------

  /**
   * Dans la transaction du verrou : lit les rappels dus, décide de chacun et RÉSERVE ceux qui
   * partent. Seuls les rappels effectivement réservés seront envoyés : un rappel passé à « fait »
   * entre-temps, ou réservé par une exécution qui se chevauche, est exclu. Aucun appel réseau ici.
   */
  private async claimDue(
    tx: Prisma.TransactionClient,
    now: Date,
  ): Promise<{ ready: ReadyReminder[]; waitUntil: Date | null }> {
    const toSend: ReadyReminder[] = [];
    const stale: string[] = [];
    const silent: string[] = [];
    let waitUntil: Date | null = null;
    const wait = (until: Date) => {
      if (!waitUntil || until < waitUntil) waitUntil = until;
    };
    const resolvers = new Map<string, LocalTimeResolver>();
    const since = new Date(now.getTime() - MAX_LATE_MS);

    // Les rappels en attente (heures calmes) restent dus : la lecture avance page par page pour
    // qu'ils ne masquent jamais ceux qui peuvent partir.
    let cursor: string | undefined;
    for (;;) {
      const page: ReminderEvent[] = await tx.notificationEvent.findMany({
        where: {
          status: 'pending',
          notifiedAt: null,
          OR: [
            { snoozedUntil: null, scheduledAt: { gt: since, lte: now } },
            { snoozedUntil: { gt: since, lte: now } },
          ],
        },
        orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
        take: EVENT_PAGE_SIZE,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: REMINDER_EVENT_SELECT,
      });
      const vaccines = await this.vaccineStates(tx, page);
      for (const event of page) {
        const timeZone = resolveTimeZone(event.user.timezone);
        let resolve = resolvers.get(timeZone);
        if (!resolve) {
          resolve = makeLocalTimeResolver(timeZone);
          resolvers.set(timeZone, resolve);
        }
        const window = deliveryWindowOf(
          event.user.notificationPreferences[0]?.schedule,
        );
        const reminder = currentReminder(
          event,
          timeZone,
          resolve,
          vaccines.latest,
        );
        const plan = planReminder(event, reminder, {
          now,
          timeZone,
          resolve,
          window,
          settled:
            reminder?.type === 'vaccination' &&
            vaccines.settled.has(
              `${event.sourceKey}|${reminder.occurrenceAt.getTime()}`,
            ),
        });
        if (plan.action === 'stale') stale.push(event.id);
        else if (plan.action === 'silence') silent.push(event.id);
        else if (plan.action === 'wait') wait(plan.until);
        else {
          const { locale } = event.user;
          toSend.push({
            event,
            reminder,
            late: plan.late,
            timeZone,
            window,
            // Intitulé du moment : soin renommé ou langue changée depuis la génération.
            label: reminder
              ? careReminderLabel(reminder, { locale, timeZone, now })
              : reminderTypeLabel(event.label || event.type, locale),
          });
        }
      }
      if (page.length < EVENT_PAGE_SIZE) break;
      if (toSend.length >= MAX_DISPATCH_PER_RUN) {
        wait(now);
        break;
      }
      cursor = page[page.length - 1].id;
    }

    // Après un arrêt ou une nuit d'heures calmes : une seule fois chaque soin, la dernière.
    const last = new Map<string, number>();
    const key = ({ event }: ReadyReminder) =>
      `${event.userId}|${event.sourceKey ?? event.id}`;
    for (const r of toSend) {
      last.set(
        key(r),
        Math.max(last.get(key(r)) ?? 0, r.event.scheduledAt.getTime()),
      );
    }
    const lateKeys = toSend.filter((r) => r.late && r.event.sourceKey);
    if (lateKeys.length) {
      const settled = await tx.notificationEvent.findMany({
        where: {
          userId: { in: [...new Set(lateKeys.map((r) => r.event.userId))] },
          sourceKey: {
            in: [...new Set(lateKeys.flatMap((r) => r.event.sourceKey ?? []))],
          },
          status: { in: ['done', 'skipped', 'dismissed'] },
          scheduledAt: { gt: since, lte: now },
        },
        select: { userId: true, sourceKey: true, scheduledAt: true },
      });
      for (const row of settled) {
        const k = `${row.userId}|${row.sourceKey}`;
        last.set(k, Math.max(last.get(k) ?? 0, row.scheduledAt.getTime()));
      }
    }
    const due = toSend.filter((r) => {
      const superseded =
        r.late && r.event.scheduledAt.getTime() < (last.get(key(r)) ?? 0);
      if (superseded) silent.push(r.event.id);
      return !superseded;
    });

    const open = { status: 'pending', notifiedAt: null };
    if (stale.length > 0) {
      await tx.notificationEvent.deleteMany({
        where: { id: { in: stale }, ...open },
      });
      this.logger.debug(`${stale.length} rappel(s) sans objet supprimé(s).`);
    }
    if (silent.length > 0) {
      await tx.notificationEvent.updateMany({
        where: { id: { in: silent }, ...open },
        data: { notifiedAt: now },
      });
    }
    if (due.length === 0) return { ready: [], waitUntil };
    if (due.length > MAX_DISPATCH_PER_RUN) wait(now);
    const batch = due.slice(0, MAX_DISPATCH_PER_RUN);

    const rows = await tx.$queryRaw<{ id: string }[]>(
      Prisma.sql`UPDATE "NotificationEvent"
                 SET "notifiedAt" = ${now.toISOString()}::timestamptz, "dispatchLeaseUntil" = ${new Date(now.getTime() + REMINDER_LEASE_MS).toISOString()}::timestamptz, "updatedAt" = CURRENT_TIMESTAMP
                 WHERE "id" IN (${Prisma.join(batch.map((r) => r.event.id))})
                   AND "notifiedAt" IS NULL AND "status" = 'pending'
                 RETURNING "id"`,
    );
    const claimed = new Set(rows.map((r) => r.id));
    return { ready: batch.filter((r) => claimed.has(r.event.id)), waitUntil };
  }

  /** Vaccins d'une page : dernières injections, et échéances déjà cochées. */
  private async vaccineStates(
    tx: Prisma.TransactionClient,
    page: ReminderEvent[],
  ): Promise<{ latest: Set<string>; settled: Set<string> }> {
    const animalIds = [
      ...new Set(page.flatMap((e) => e.vaccination?.animalId ?? [])),
    ];
    if (animalIds.length === 0)
      return { latest: new Set(), settled: new Set() };
    const [injections, settled] = await Promise.all([
      tx.vaccination.findMany({
        where: { animalId: { in: animalIds } },
        select: {
          id: true,
          animalId: true,
          name: true,
          date: true,
          createdAt: true,
        },
      }),
      tx.notificationEvent.findMany({
        where: {
          sourceKey: {
            in: page.flatMap((e) => (e.vaccination ? (e.sourceKey ?? []) : [])),
          },
          status: { in: ['done', 'skipped'] },
        },
        select: { sourceKey: true, scheduledAt: true },
      }),
    ]);
    return {
      latest: new Set(latestVaccinations(injections).map((v) => v.id)),
      settled: new Set(
        settled.map((e) => `${e.sourceKey}|${e.scheduledAt.getTime()}`),
      ),
    };
  }

  // ---------------------------------------------------------------------------
  // Envoi
  // ---------------------------------------------------------------------------

  /** Envoie les rappels réservés, HORS transaction : d'abord les push, puis les e-mails. */
  private async dispatch(ready: ReadyReminder[], now: Date) {
    const result = {
      emailed: 0,
      pushed: 0,
      failed: 0,
      retryAt: null as Date | null,
    };
    if (ready.length === 0) return result;
    // Budget du canal natif pour toute l'exécution (horloge réelle) : FCM / Google lents ne
    // retiennent jamais le job ; e-mail et Web Push ne sont pas concernés.
    const nativeDeadline = Date.now() + NATIVE_PUSH_RUN_BUDGET_MS;

    const outcomes = new Map<string, PushOutcome>();
    const channelOf = ({ event: { user } }: ReadyReminder) =>
      effectiveChannel(
        user.notificationPreferences[0]?.deliveryChannel,
        user.email,
        user.emailVerifiedAt,
      );
    await this.inBatches(
      this.pushMessages(ready.filter((r) => channelOf(r) !== 'email')),
      async (message) => {
        const outcome = await this.push(message, nativeDeadline, now).catch(
          () => 'failed' as const,
        );
        if (outcome === 'reached' || outcome === 'partial') result.pushed++;
        message.reminders.forEach((r) => outcomes.set(r.event.id, outcome));
      },
    );

    const lastTry = (r: ReadyReminder) =>
      attemptsOf(r.event).attempts + 1 >= MAX_DELIVERY_ATTEMPTS;
    const wantsEmail = (r: ReadyReminder): boolean => {
      if (channelOf(r) !== 'push') return true;
      const { user } = r.event;
      const outcome = outcomes.get(r.event.id);
      return (
        !!user.email &&
        !!user.emailVerifiedAt &&
        emailFallbackEnabled(user.notificationPreferences[0]?.schedule) &&
        (outcome === 'unreachable' || (outcome === 'failed' && lastTry(r)))
      );
    };
    const byUser = new Map<string, ReadyReminder[]>();
    for (const r of ready.filter(wantsEmail)) {
      byUser.set(r.event.userId, [...(byUser.get(r.event.userId) ?? []), r]);
    }
    const emailFailed = new Set<string>();
    await this.inBatches(
      [...byUser].map(([userId, reminders]) => ({ userId, reminders })),
      async (message) => {
        const outcome = await this.email(message, now).catch(
          () => 'failed' as const,
        );
        if (outcome === 'sent') result.emailed++;
        if (outcome === 'failed') {
          message.reminders.forEach((r) => emailFailed.add(r.event.id));
        }
      },
    );

    for (const r of ready) {
      const { id, deliveryVersion } = r.event;
      const push = outcomes.get(id);
      const failed =
        (channelOf(r) !== 'email' && push === undefined) ||
        push === 'failed' ||
        push === 'partial' ||
        emailFailed.has(id);
      const where = {
        id,
        notifiedAt: now,
        deliveryVersion,
        dispatchLeaseUntil: new Date(now.getTime() + REMINDER_LEASE_MS),
      };
      try {
        if (!failed || lastTry(r)) {
          if (failed) {
            result.failed++;
            this.logger.warn(
              `Rappel ${id} abandonné après ${attemptsOf(r.event).attempts + 1} essais.`,
            );
          }
          await this.prisma.notificationEvent.updateMany({
            where,
            data: { dispatchLeaseUntil: null },
          });
          continue;
        }
        result.failed++;
        const retryAt = await this.deliveries.recordFailure(
          { eventId: id, version: deliveryVersion },
          attemptsOf(r.event).attempts,
          now,
        );
        await this.prisma.notificationEvent.updateMany({
          where,
          data: { notifiedAt: null, dispatchLeaseUntil: null },
        });
        if (!result.retryAt || retryAt < result.retryAt)
          result.retryAt = retryAt;
      } catch (error) {
        this.logger.warn(
          `Libération du rappel ${id} impossible : ${errorText(error)}`,
        );
      }
    }
    return result;
  }

  /** Par lots de `DISPATCH_CONCURRENCY` ; un message qui lève n'interrompt pas les autres. */
  private async inBatches(
    messages: UserMessage[],
    send: (message: UserMessage) => Promise<void>,
  ): Promise<void> {
    for (let i = 0; i < messages.length; i += DISPATCH_CONCURRENCY) {
      await Promise.all(
        messages
          .slice(i, i + DISPATCH_CONCURRENCY)
          .map((message) =>
            send(message).catch((error: unknown) =>
              this.logger.warn(`Envoi impossible : ${errorText(error)}`),
            ),
          ),
      );
    }
  }

  /** Un push par rappel à l'heure ; les rappels en retard d'une personne tiennent en un seul. */
  private pushMessages(reminders: ReadyReminder[]): UserMessage[] {
    const late = new Map<string, ReadyReminder[]>();
    const messages: UserMessage[] = [];
    for (const r of reminders) {
      const { userId } = r.event;
      if (r.late) late.set(userId, [...(late.get(userId) ?? []), r]);
      else messages.push({ userId, reminders: [r] });
    }
    for (const [userId, items] of late) {
      messages.push({ userId, reminders: items });
    }
    return messages;
  }

  private async push(
    { userId, reminders }: UserMessage,
    nativeDeadline: number,
    now: Date,
  ): Promise<PushOutcome> {
    const localReminders = reminders.flatMap((r) => {
      const resolve = makeLocalTimeResolver(r.timeZone);
      return localReminderFor(r.event, r.reminder, { ...r, resolve }) ?? [];
    });
    const payload: PushReminderPayload = {
      ...this.pushText(reminders, now),
      // Un message groupé n'est couvert que si le téléphone a programmé tous ses rappels.
      ...(localReminders.length === reminders.length ? { localReminders } : {}),
      nativeDeadline,
      delivery: { events: deliveredEvents(reminders), now },
    };
    try {
      const res = await this.pushSender.deliver(userId, payload);
      const reached = res.sent + (res.covered ?? 0) > 0;
      if (res.failed > 0) return reached ? 'partial' : 'failed';
      return reached ? 'reached' : 'unreachable';
    } catch (error) {
      this.logger.warn(`Push en échec : ${errorText(error)}`);
      return 'failed';
    }
  }

  /** Titre, texte et données (lues par l'app et par `sw.js` au toucher). */
  private pushText(
    reminders: ReadyReminder[],
    now: Date,
  ): Pick<PushReminderPayload, 'title' | 'body' | 'data'> {
    const { event, reminder, label, late, timeZone } = reminders[0];
    // Préfixe de langue de l'adresse ouverte au toucher.
    const { locale } = event.user;
    if (reminders.length > 1) {
      return {
        title: groupedRemindersTitle(reminders.length, locale),
        body: groupedRemindersList(reminders.map(withAnimal), locale),
        data: { type: 'digest', count: reminders.length, locale },
      };
    }
    const animalName = event.animal?.name;
    const due = late
      ? scheduledForLabel(event.scheduledAt, now, timeZone, locale)
      : null;
    return {
      title: label,
      body: [animalName, due].filter(Boolean).join(', ') || label,
      data: {
        eventId: event.id,
        type: event.type,
        animalId: event.animalId,
        locale,
        ...(reminder
          ? {
              careType: reminder.type,
              sourceId: reminder.source.id,
              scheduledAt: event.scheduledAt.toISOString(),
              occurrenceAt: reminder.occurrenceAt.toISOString(),
            }
          : {}),
      },
    };
  }

  /** Un seul e-mail par personne et par passage. */
  private async email(
    { userId, reminders }: UserMessage,
    now: Date,
  ): Promise<'sent' | 'failed' | 'none'> {
    const { user } = reminders[0].event;
    const to = user.email;
    if (!to) return 'none';
    const routinesOnly = reminders.every(
      (r) => r.reminder?.type === 'routine' || r.reminder?.type === 'reminder',
    );
    if (routinesOnly) {
      const since = new Date(now.getTime() - 24 * 3_600_000);
      const sent = await this.deliveries.emailsSince(userId, since);
      if (sent >= MAX_ROUTINE_EMAILS_PER_DAY) {
        this.logger.warn(
          `Plafond d'e-mails de rappel atteint pour ${userId} : routines non envoyées.`,
        );
        return 'none';
      }
    }
    const [first] = reminders;
    const single = reminders.length === 1;
    const send = async () => {
      const res = await this.mailService.sendCareReminder(to, user.locale, {
        label: withoutLinks(
          single
            ? first.label
            : groupedRemindersList(reminders.map(withAnimal), user.locale),
        ),
        animalName:
          single && first.event.animal
            ? withoutLinks(first.event.animal.name)
            : undefined,
        scheduledAt: first.event.scheduledAt,
        timezone: first.timeZone,
        appUrl: (process.env.FRONTEND_URL || '').replace(/\/+$/, '') || null,
      });
      if (!res.sent || res.simulated) {
        throw new Error('Reminder email not accepted');
      }
    };
    return this.deliveries
      .send(deliveredEvents(reminders), 'email', send, now)
      .then((sent) => (sent ? 'sent' : 'failed'))
      .catch(() => 'failed');
  }
}

const deliveredEvents = (reminders: ReadyReminder[]) =>
  reminders.map(({ event }) => ({
    eventId: event.id,
    version: event.deliveryVersion,
  }));

/** « Nourrissage (Moka) ». */
const withAnimal = ({ event, label }: ReadyReminder): string =>
  event.animal ? `${label} (${event.animal.name})` : label;
