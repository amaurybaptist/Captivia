import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import {
  DEFAULT_TIMEZONE,
  addDays,
  dayToUtcMidnight,
  localDay,
  localDayBounds,
  makeLocalTimeResolver,
  resolveTimeZone,
} from '../common/timezone';
import {
  LocalTimeResolver,
  medicationOccurrencesOn,
  routineOccurrencesOn,
  routinePlan,
} from '../common/care-occurrences';
import {
  CareSources,
  CareType,
  activeAnimalWhere,
  careRemindersOn,
  careSourceKey,
  latestVaccinations,
  loadCareSources,
  vaccineDueDay,
  vaccineEventAt,
} from '../common/care-engine';
import {
  DeliveryWindow,
  deliveryWindowOf,
  reminderDeliveryAt,
} from '../common/delivery-window';
import {
  careReminderLabel,
  medicationLabel,
  reminderTypeLabel,
  routineLabel,
} from '../notifications/reminder-labels';
import { agendaLabels } from './agenda.labels';
import { buildIcs } from './ics';
import type {
  AgendaItem,
  AgendaItemStatus,
  AgendaReminder,
  AgendaResult,
  OverviewAnimal,
} from './agenda.types';

const DAY_MS = 86_400_000;
/** Amplitude maximale d'une requête (jours, bornes incluses) : douze mois, année bissextile comprise. */
export const MAX_AGENDA_DAYS = 366;
/** Période par défaut quand `to` est omis (jours, bornes incluses). */
export const DEFAULT_AGENDA_DAYS = 30;
/** Nombre maximal d'éléments renvoyés (au-delà : `truncated: true`). */
export const MAX_AGENDA_ITEMS = 2500;
/** Soins oubliés : jours passés relus, et plafond d'éléments rendus. */
export const MISSED_DAYS = 7;
export const MAX_MISSED_ITEMS = 200;
/**
 * Flux iCalendar : 7 jours passés, puis 84 jours de soins courants. Rendez-vous et vaccins vont
 * jusqu'à 400 jours : un rappel annuel doit déjà figurer dans l'agenda de la personne.
 */
const FEED_PAST_DAYS = 7;
const FEED_FUTURE_DAYS = 84;
const FEED_LONG_DAYS = 400;
/** Un soin du jour est « en retard » une heure après la sienne, pas à la minute. */
const LATE_GRACE_MS = 3_600_000;
/** Animaux rendus par la vue d'ensemble. */
const OVERVIEW_ANIMALS = 500;
const TOKEN_REGEX = /^[A-Za-z0-9_-]{20,128}$/;

export interface AgendaRange {
  fromDay: string;
  toDay: string;
  /** Instant UTC du début (minuit local) du premier jour, dans le fuseau de l'utilisateur. */
  start: Date;
  /** Dernier instant (ms) du dernier jour local. */
  end: Date;
}

/** Date calendaire stricte `YYYY-MM-DD`, de 1900 à 2199 (rejette 2026-02-31), sinon null. */
function parseStrictDay(value: string): string | null {
  if (!/^(19|20|21)\d{2}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value)
    return null;
  return value;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Période [fromDay ; toDay] en jours LOCAUX du fuseau (bornes = instants UTC). */
function rangeOfDays(
  fromDay: string,
  toDay: string,
  timeZone: string,
): AgendaRange {
  return {
    fromDay,
    toDay,
    start: localDayBounds(fromDay, timeZone).start,
    end: localDayBounds(toDay, timeZone).end,
  };
}

/**
 * Résout et valide la période demandée, en jours LOCAUX de `timeZone` : `from` par défaut =
 * `todayDay` (aujourd'hui local) ; `to` par défaut = `from` + 29 jours. Rejette (400) un
 * format/une date invalide, `to < from` et plus de 366 jours.
 */
export function resolveAgendaRange(
  from: string | undefined,
  to: string | undefined,
  todayDay: string,
  timeZone: string = DEFAULT_TIMEZONE,
): AgendaRange {
  const fromDay = parseStrictDay(from ?? todayDay);
  if (!fromDay)
    throw new BadRequestException(
      'from must be a valid date formatted YYYY-MM-DD',
    );
  const toDay =
    to !== undefined
      ? parseStrictDay(to)
      : addDays(fromDay, DEFAULT_AGENDA_DAYS - 1);
  if (!toDay)
    throw new BadRequestException(
      'to must be a valid date formatted YYYY-MM-DD',
    );
  if (toDay < fromDay) {
    throw new BadRequestException('to must be on or after from');
  }
  const days =
    Math.round((dayToUtcMidnight(toDay) - dayToUtcMidnight(fromDay)) / DAY_MS) +
    1;
  if (days > MAX_AGENDA_DAYS) {
    throw new BadRequestException(
      `The requested period cannot exceed ${MAX_AGENDA_DAYS} days`,
    );
  }
  return rangeOfDays(fromDay, toDay, resolveTimeZone(timeZone));
}

const TYPE_ORDER: Record<AgendaItem['type'], number> = {
  vet_appointment: 0,
  medication: 1,
  routine: 2,
  vaccination: 3,
  reminder: 4,
};

function compareItems(a: AgendaItem, b: AgendaItem): number {
  return (
    a.date.localeCompare(b.date) ||
    TYPE_ORDER[a.type] - TYPE_ORDER[b.type] ||
    (a.animalName ?? '').localeCompare(b.animalName ?? '') ||
    a.title.localeCompare(b.title) ||
    a.id.localeCompare(b.id)
  );
}

/**
 * Éléments générés jour après jour (ordre chronologique) jusqu'à dépasser `limit` : la mémoire
 * reste bornée (au pire un jour de trop) même pour des routines horaires sur 366 jours.
 */
function collectByDay(
  days: string[],
  limit: number,
  itemsForDay: (day: string) => AgendaItem[],
): AgendaItem[] {
  const out: AgendaItem[] = [];
  for (const day of days) {
    out.push(...itemsForDay(day).sort(compareItems));
    if (out.length > limit) break;
  }
  return out;
}

/** Ce que la base sait d'une occurrence. */
interface EventState {
  id: string;
  status: string;
  snoozedUntil: Date | null;
  createdAt?: Date;
}

/** Contexte commun à tous les éléments d'une réponse. */
interface AgendaContext {
  locale: string;
  timeZone: string;
  resolve: LocalTimeResolver;
  now: Date;
  events: Map<string, EventState>;
  /** Soins cochés depuis un lien de garde. */
  sitters: Map<string, { label: string; at: string }>;
}

export interface AgendaOptions {
  /** Un seul animal du compte (404 s'il ne l'est pas). */
  animalId?: string;
  /** Plusieurs animaux du compte (lien de garde) ; les autres sont ignorés. */
  animalIds?: readonly string[];
  /** Rappels personnels et soins oubliés compris. */
  full?: boolean;
  /** Liste des rappels à programmer sur l'appareil. */
  reminders?: boolean;
  /** Langue de l'écran ; défaut : celle du compte. */
  locale?: string;
}

function isPast(
  care: { at: Date; day: string; allDay?: boolean },
  { now, timeZone }: { now: Date; timeZone: string },
): boolean {
  return (
    care.day < localDay(now, timeZone) ||
    (!care.allDay && care.at.getTime() < now.getTime() - LATE_GRACE_MS)
  );
}

/** Sans les rappels personnels : un client d'une version précédente ne connaît pas ce type. */
const BASIC_TYPES: readonly CareType[] = [
  'vet_appointment',
  'vaccination',
  'medication',
  'routine',
];
const ALL_TYPES: readonly CareType[] = [...BASIC_TYPES, 'reminder'];

/**
 * Agenda des soins : vue unique des soins de TOUS les animaux de l'utilisateur.
 *
 * Les occurrences viennent de `common/care-engine`, comme les rappels et les points, dans le même
 * fuseau (`User.timezone`) : l'agenda montre exactement ce qui sera rappelé. Le statut est celui du
 * `NotificationEvent` ; sans événement, le soin est à faire ; un rappel supprimé n'est plus montré.
 * Toutes les requêtes sont filtrées par `animal.userId` : isolation stricte entre utilisateurs.
 */
@Injectable()
export class AgendaService {
  constructor(private readonly prisma: PrismaService) {}

  async getAgenda(
    userId: string,
    from?: string,
    to?: string,
    now: Date = new Date(),
    options: AgendaOptions = {},
  ): Promise<AgendaResult> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        locale: true,
        timezone: true,
        ...(options.reminders
          ? { notificationPreferences: { select: { schedule: true }, take: 1 } }
          : {}),
      },
    });
    if (!user) throw new UnauthorizedException();
    const { animalId } = options;
    if (animalId) await this.assertAnimal(userId, animalId);

    const timeZone = resolveTimeZone(user.timezone);
    const today = localDay(now, timeZone);
    const range = resolveAgendaRange(from, to, today, timeZone);
    // Les oublis n'ont de sens que sur une période qui contient aujourd'hui.
    const missedRange =
      options.full && range.fromDay <= today && today <= range.toDay
        ? rangeOfDays(
            addDays(today, -MISSED_DAYS),
            addDays(today, -1),
            timeZone,
          )
        : null;

    // Un rappel d'hier soir peut sonner aujourd'hui (heures calmes, report) : un jour de recul.
    const loaded = rangeOfDays(
      [
        range.fromDay,
        missedRange?.fromDay ?? range.fromDay,
        options.reminders ? addDays(range.fromDay, -1) : range.fromDay,
      ].sort()[0],
      range.toDay,
      timeZone,
    );

    const sources = await loadCareSources(this.prisma, {
      userId,
      fromDay: loaded.fromDay,
      toDay: loaded.toDay,
      timeZone,
      animalId: options.animalIds ?? animalId,
      withFutureAppointments: options.reminders,
    });
    const [events, sitters] = await Promise.all([
      this.eventStates(userId, loaded.start, loaded.end),
      this.sitterChecks(userId, loaded.start, loaded.end),
    ]);
    const ctx: AgendaContext = {
      locale: options.locale ?? user.locale,
      timeZone,
      resolve: makeLocalTimeResolver(timeZone),
      now,
      events,
      sitters,
    };

    const { items, truncated } = this.buildItems(sources, range, ctx, {
      types: options.full ? ALL_TYPES : BASIC_TYPES,
    });
    return {
      from: range.fromDay,
      to: range.toDay,
      today,
      timeZone,
      items,
      truncated,
      // Instant serveur pris AVANT la lecture des soins (W6-07) : l'app le renvoie avec sa
      // couverture locale ; une source modifiée après lui n'est pas réputée programmée.
      generatedAt: now.toISOString(),
      ...(options.full
        ? {
            missed: missedRange
              ? this.missedItems(sources, missedRange, ctx)
              : [],
          }
        : {}),
      ...(options.reminders
        ? {
            reminders: await this.upcomingReminders(
              userId,
              sources,
              range,
              ctx,
              deliveryWindowOf(user.notificationPreferences?.[0]?.schedule),
            ),
          }
        : {}),
    };
  }

  private async assertAnimal(userId: string, animalId: string): Promise<void> {
    const animal = await this.prisma.animal.findFirst({
      where: { id: animalId, userId },
      select: { id: true },
    });
    if (!animal) throw new NotFoundException('Animal not found');
  }

  /** États connus des occurrences de la période, par source et instant. */
  private async eventStates(
    userId: string,
    start: Date,
    end: Date,
  ): Promise<Map<string, EventState>> {
    const events = await this.prisma.notificationEvent.findMany({
      where: {
        userId,
        sourceKey: { not: null },
        scheduledAt: { gte: start, lte: end },
      },
      select: {
        id: true,
        sourceKey: true,
        scheduledAt: true,
        status: true,
        snoozedUntil: true,
        createdAt: true,
      },
      take: 20_000,
    });
    return new Map(
      events.map((e) => [`${e.sourceKey}|${e.scheduledAt.getTime()}`, e]),
    );
  }

  /** Soins de la période cochés depuis un lien de garde, par source et instant. */
  private async sitterChecks(
    userId: string,
    start: Date,
    end: Date,
  ): Promise<AgendaContext['sitters']> {
    const entries = await this.prisma.careShareEntry.findMany({
      where: {
        kind: 'check',
        scheduledAt: { gte: start, lte: end },
        share: { userId },
      },
      select: {
        sourceKey: true,
        scheduledAt: true,
        createdAt: true,
        share: { select: { label: true } },
      },
      orderBy: { createdAt: 'asc' },
      take: 20_000,
    });
    return new Map(
      entries.map((e) => [
        `${e.sourceKey}|${e.scheduledAt?.getTime()}`,
        { label: e.share.label, at: e.createdAt.toISOString() },
      ]),
    );
  }

  /** Soins restés à faire les jours précédents, du plus récent au plus ancien. */
  private missedItems(
    sources: CareSources,
    range: AgendaRange,
    ctx: AgendaContext,
  ): AgendaItem[] {
    return this.buildItems(sources, range, ctx, {
      types: ALL_TYPES,
      max: MAX_MISSED_ITEMS,
      keep: (item) => item.late,
    }).items.reverse();
  }

  /** Rappels encore à donner sur la période, avec report et heures calmes. */
  private async upcomingReminders(
    userId: string,
    sources: CareSources,
    range: AgendaRange,
    ctx: AgendaContext,
    window: DeliveryWindow | null,
  ): Promise<AgendaReminder[]> {
    const { locale, timeZone, resolve, now, events } = ctx;
    // Un vaccin coché en avance n'est plus annoncé, même si son échéance est hors période.
    const settled = new Set(
      (
        await this.prisma.notificationEvent.findMany({
          where: {
            userId,
            vaccinationId: { in: sources.vaccinations.map((v) => v.id) },
            scheduledAt: { gte: range.start },
            status: { in: ['done', 'skipped'] },
          },
          select: { sourceKey: true, scheduledAt: true },
        })
      ).map((e) => `${e.sourceKey}|${e.scheduledAt.getTime()}`),
    );

    const out: AgendaReminder[] = [];
    const firstDay = addDays(range.fromDay, -1);
    for (let day = firstDay; day <= range.toDay; day = addDays(day, 1)) {
      if (out.length >= MAX_AGENDA_ITEMS) break;
      for (const r of careRemindersOn(sources, day, timeZone, resolve)) {
        const event = events.get(`${r.sourceKey}|${r.at.getTime()}`);
        if (event && event.status !== 'pending') continue;
        if (settled.has(`${r.sourceKey}|${r.occurrenceAt.getTime()}`)) continue;
        const at = event?.snoozedUntil
          ? event.snoozedUntil
          : reminderDeliveryAt(r, window, timeZone, resolve);
        // Rangé au jour où il sonne : deux périodes qui se suivent ne le donnent qu'une fois.
        if (at <= now || at < range.start || at > range.end) continue;
        const animal = r.type === 'reminder' ? null : r.source.animal;
        out.push({
          id: `${r.type}:${r.source.id}:${r.at.toISOString()}`,
          at: at.toISOString(),
          type: r.type,
          sourceId: r.source.id,
          occurrenceAt: r.occurrenceAt.toISOString(),
          animalId: animal?.id ?? null,
          animalName: animal?.name ?? null,
          title: careReminderLabel(r, { locale, timeZone, now: at }),
        });
      }
    }
    return out.sort(
      (a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id),
    );
  }

  // ---------------------------------------------------------------------------
  // Vue d'ensemble de tous les animaux
  // ---------------------------------------------------------------------------

  /**
   * Repères de chaque animal suivi, sans limite de nombre ni de date : dernières pesées,
   * traitements en cours, dernière injection par vaccin, prochain rendez-vous. Les règles
   * d'alerte restent côté client (`animalAlerts`), qui reçoit ici de quoi les appliquer à tous.
   */
  async getOverview(userId: string, now: Date = new Date()) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { timezone: true },
    });
    if (!user) throw new UnauthorizedException();
    const timeZone = resolveTimeZone(user.timezone);
    const today = localDay(now, timeZone);
    const animals = await this.prisma.animal.findMany({
      where: activeAnimalWhere(userId),
      select: { id: true, name: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: OVERVIEW_ANIMALS,
    });
    const ids = animals.map((a) => a.id);
    const inAnimals = { animalId: { in: ids } };

    const [weighings, medications, vaccinations, appointments] =
      ids.length === 0
        ? [[], [], [], []]
        : await Promise.all([
            this.prisma.$queryRaw<
              {
                id: string;
                animalId: string;
                weightKg: number;
                measuredAt: Date;
              }[]
            >(Prisma.sql`
              SELECT "id", "animalId", "weightKg", "measuredAt" FROM (
                SELECT "id", "animalId", "weightKg", "measuredAt",
                       ROW_NUMBER() OVER (PARTITION BY "animalId" ORDER BY "measuredAt" DESC, "createdAt" DESC) AS rank
                FROM "AnimalMeasurement"
                WHERE "weightKg" IS NOT NULL AND "animalId" IN (${Prisma.join(ids)})
              ) ranked WHERE rank <= 2 ORDER BY "measuredAt" DESC`),
            this.prisma.medication.findMany({
              where: {
                ...inAnimals,
                active: true,
                OR: [
                  { endDate: null },
                  { endDate: { gte: new Date(`${today}T00:00:00.000Z`) } },
                ],
              },
              orderBy: [{ startDate: 'asc' }, { id: 'asc' }],
            }),
            this.prisma.vaccination.findMany({
              where: inAnimals,
              select: {
                id: true,
                animalId: true,
                name: true,
                date: true,
                nextDueDate: true,
                createdAt: true,
              },
            }),
            this.prisma.vetAppointment.findMany({
              // Une heure de marge : le rendez-vous en cours reste « le prochain ».
              where: {
                ...inAnimals,
                status: 'scheduled',
                date: { gte: new Date(now.getTime() - 3_600_000) },
              },
              orderBy: [{ date: 'asc' }, { id: 'asc' }],
              distinct: ['animalId'],
            }),
          ]);
    const latest = latestVaccinations(vaccinations);
    const resolve = makeLocalTimeResolver(timeZone);
    const settled = new Set(
      (latest.length === 0
        ? []
        : await this.prisma.notificationEvent.findMany({
            where: {
              userId,
              vaccinationId: { in: latest.map((v) => v.id) },
              status: { in: ['done', 'skipped'] },
            },
            select: { vaccinationId: true, scheduledAt: true },
          })
      ).map((e) => `${e.vaccinationId}|${e.scheduledAt.getTime()}`),
    );
    const reminderSettled = (v: { id: string; nextDueDate: Date | null }) => {
      const due = vaccineDueDay(v);
      return (
        due !== null &&
        settled.has(`${v.id}|${vaccineEventAt(due, resolve).getTime()}`)
      );
    };

    return {
      generatedAt: now.toISOString(),
      today,
      timeZone,
      animals: animals.map((animal): OverviewAnimal => {
        const mine = <T extends { animalId: string }>(rows: T[]) =>
          rows.filter((row) => row.animalId === animal.id);
        const next = mine(appointments)[0];
        return {
          id: animal.id,
          name: animal.name,
          measurements: mine(weighings).map((w) => ({
            id: w.id,
            weightKg: w.weightKg,
            measuredAt: w.measuredAt.toISOString(),
          })),
          medications: mine(medications).map((m) => ({
            id: m.id,
            name: m.name,
            dose: m.dose,
            unit: m.unit,
            kind: m.kind,
            frequency: m.frequency,
            intervalHours: m.intervalHours,
            intervalCount: m.intervalCount,
            times: m.times,
            startDate: m.startDate.toISOString(),
            endDate: m.endDate?.toISOString() ?? null,
            active: m.active,
          })),
          vaccinations: mine(latest).map((v) => ({
            id: v.id,
            name: v.name,
            date: v.date.toISOString(),
            nextDueDate: v.nextDueDate?.toISOString() ?? null,
            reminderSettled: reminderSettled(v),
          })),
          nextAppointment: next
            ? {
                id: next.id,
                vetName: next.vetName,
                reason: next.reason,
                location: next.location,
                date: next.date.toISOString(),
                status: next.status,
              }
            : null,
        };
      }),
    };
  }

  // ---------------------------------------------------------------------------
  // Jeton de flux iCalendar (personnel, révocable, stocké haché)
  // ---------------------------------------------------------------------------

  async hasCalendarToken(userId: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { calendarToken: true },
    });
    return !!user?.calendarToken;
  }

  /** (Re)génère le jeton : l'éventuel ancien lien cesse immédiatement de fonctionner. */
  async regenerateCalendarToken(
    userId: string,
  ): Promise<{ token: string; feedPath: string }> {
    const token = randomBytes(32).toString('base64url');
    await this.prisma.user.update({
      where: { id: userId },
      data: { calendarToken: hashToken(token) },
    });
    return { token, feedPath: `/users/me/agenda.ics?token=${token}` };
  }

  async revokeCalendarToken(userId: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { calendarToken: null },
    });
  }

  /**
   * Flux iCalendar d'un jeton ; 401 si le jeton est absent, mal formé, inconnu ou révoqué.
   * `alarms: false` retire les alertes des rendez-vous et des vaccins.
   */
  async getFeedByToken(
    token: string | undefined,
    now: Date = new Date(),
    { alarms = true }: { alarms?: boolean } = {},
  ): Promise<string> {
    if (!token || !TOKEN_REGEX.test(token))
      throw new UnauthorizedException('Invalid calendar token');
    const user = await this.prisma.user.findUnique({
      where: { calendarToken: hashToken(token) },
      select: { id: true, locale: true, timezone: true },
    });
    if (!user) throw new UnauthorizedException('Invalid calendar token');

    const timeZone = resolveTimeZone(user.timezone);
    const today = localDay(now, timeZone);
    const from = addDays(today, -FEED_PAST_DAYS);
    const long = rangeOfDays(from, addDays(today, FEED_LONG_DAYS), timeZone);
    const short = rangeOfDays(from, addDays(today, FEED_FUTURE_DAYS), timeZone);
    const sources = await loadCareSources(this.prisma, {
      userId: user.id,
      fromDay: long.fromDay,
      toDay: long.toDay,
      timeZone,
    });
    const ctx: AgendaContext = {
      locale: user.locale,
      timeZone,
      resolve: makeLocalTimeResolver(timeZone),
      now,
      events: await this.eventStates(user.id, long.start, long.end),
      sitters: new Map(),
    };
    const items = [
      ...this.buildItems(sources, long, ctx, {
        types: ['vet_appointment', 'vaccination'],
      }).items,
      ...this.buildItems(sources, short, ctx, {
        types: ['medication', 'routine', 'reminder'],
      }).items,
    ].sort(compareItems);
    const hoursBefore = new Map(
      sources.appointments.map((a) => [a.id, a.reminderHours]),
    );
    // Les instants sont émis en UTC (DTSTART:…Z) : corrects quel que soit le fuseau du client.
    return buildIcs(items, {
      labels: agendaLabels(user.locale),
      now,
      alarmHoursBefore: alarms
        ? (item) => {
            if (item.status !== 'pending') return null;
            // Vaccin : à 08:00 sept jours avant le jour dû, le temps de prendre rendez-vous.
            if (item.type === 'vaccination') return 7 * 24 - 8;
            if (item.type !== 'vet_appointment') return null;
            return hoursBefore.get(item.sourceId) ?? null;
          }
        : undefined,
    });
  }

  // ---------------------------------------------------------------------------
  // Éléments d'agenda
  // ---------------------------------------------------------------------------

  /**
   * Construit les éléments de la période, au plus `max`.
   *
   * Priorité des sources (revue de sécurité, constat 5) : des routines fréquentes (ex. horaires)
   * ne doivent JAMAIS évincer un RDV, un rappel de vaccin ou un médicament. Les sources sont
   * donc servies dans l'ordre RDV → vaccins → médicaments → routines → rappels personnels, chacune
   * dans l'ordre chronologique et dans la limite des places restantes ; le tri final mélange le
   * tout par date. `truncated` signale qu'au moins un élément a été omis (réduire la période).
   */
  private buildItems(
    sources: CareSources,
    range: AgendaRange,
    ctx: AgendaContext,
    {
      types,
      max = MAX_AGENDA_ITEMS,
      keep = () => true,
    }: {
      types: readonly CareType[];
      max?: number;
      keep?: (item: AgendaItem) => boolean;
    },
  ): { items: AgendaItem[]; truncated: boolean } {
    const { locale, timeZone, resolve, now } = ctx;
    const days: string[] = [];
    for (let d = range.fromDay; d <= range.toDay; d = addDays(d, 1)) {
      days.push(d);
    }

    const out: AgendaItem[] = [];
    let truncated = sources.capped;
    /** Ajoute une source (déjà chronologique) dans la limite des places restantes. */
    const take = (items: AgendaItem[]): void => {
      const room = max - out.length;
      if (items.length > room) truncated = true;
      out.push(...items.slice(0, Math.max(0, room)));
    };
    const visible = (item: AgendaItem | null): item is AgendaItem =>
      item !== null && keep(item);
    const byDay = (itemsOn: (day: string) => (AgendaItem | null)[]) =>
      collectByDay(days, max - out.length, (day) =>
        itemsOn(day).filter(visible),
      );

    for (const type of types) {
      switch (type) {
        // Programmés, effectués, annulés : le statut est celui du rendez-vous lui-même.
        case 'vet_appointment':
          take(
            sources.appointments
              .filter((a) => a.date >= range.start && a.date <= range.end)
              .map((a): AgendaItem => {
                const status: AgendaItemStatus =
                  a.status === 'done' || a.status === 'cancelled'
                    ? a.status
                    : 'pending';
                const date = a.date.toISOString();
                const day = localDay(a.date, timeZone);
                return {
                  id: `${type}:${a.id}:${date}`,
                  date,
                  day,
                  allDay: false,
                  type,
                  kind: null,
                  animalId: a.animal.id,
                  animalName: a.animal.name,
                  title: a.vetName,
                  detail:
                    [a.reason, a.location]
                      .filter((v): v is string => !!v)
                      .join(' - ') || null,
                  status,
                  late:
                    status === 'pending' &&
                    isPast({ at: a.date, day }, { now, timeZone }),
                  sourceId: a.id,
                  eventId: null,
                  snoozedUntil: null,
                };
              })
              .filter(visible)
              .sort(compareItems),
          );
          break;
        // Échéance d'un jour entier, dont l'événement est posé à 08:00 heure locale.
        case 'vaccination':
          take(
            sources.vaccinations
              .flatMap((v) => {
                const day = vaccineDueDay(v);
                if (!day || day < range.fromDay || day > range.toDay) return [];
                return [
                  this.item(ctx, {
                    type,
                    source: { ...v, updatedAt: undefined },
                    at: new Date(dayToUtcMidnight(day)),
                    eventAt: vaccineEventAt(day, resolve),
                    day,
                    allDay: true,
                    kind: null,
                    title: v.name,
                    detail: v.notes ?? null,
                  }),
                ];
              })
              .filter(visible)
              .sort(compareItems),
          );
          break;
        case 'medication': {
          const meds = sources.medications.map((m) => ({
            m,
            title: medicationLabel(m),
          }));
          take(
            byDay((day) =>
              meds.flatMap(({ m, title }) =>
                medicationOccurrencesOn(m, day, resolve).map((at) =>
                  this.item(ctx, {
                    type,
                    source: m,
                    at,
                    day,
                    kind: m.kind ?? 'treatment',
                    title,
                    detail: m.notes ?? null,
                  }),
                ),
              ),
            ),
          );
          break;
        }
        case 'routine': {
          const plans = sources.routines.flatMap((r) => {
            const plan = routinePlan(r, timeZone);
            return plan ? [{ r, plan, title: routineLabel(r, locale) }] : [];
          });
          take(
            byDay((day) =>
              plans.flatMap(({ r, plan, title }) =>
                routineOccurrencesOn(plan, day, resolve).map((at) =>
                  this.item(ctx, {
                    type,
                    source: r,
                    at,
                    day,
                    kind: r.type,
                    title,
                    detail: null,
                  }),
                ),
              ),
            ),
          );
          break;
        }
        case 'reminder': {
          const plans = sources.personal.flatMap((r) => {
            const plan = routinePlan(r, timeZone);
            return plan
              ? [{ r, plan, title: reminderTypeLabel(r.id, locale) }]
              : [];
          });
          take(
            byDay((day) =>
              plans.flatMap(({ r, plan, title }) =>
                routineOccurrencesOn(plan, day, resolve).map((at) =>
                  this.item(ctx, {
                    type,
                    source: r,
                    at,
                    day,
                    kind: null,
                    title,
                    detail: null,
                  }),
                ),
              ),
            ),
          );
        }
      }
    }

    out.sort(compareItems);
    return { items: out, truncated };
  }

  /** Une occurrence et ce que la base en sait ; `null` si son rappel a été supprimé. */
  private item(
    ctx: AgendaContext,
    o: {
      type: CareType;
      source: {
        id: string;
        animal?: { id: string; name: string };
        updatedAt?: Date;
      };
      at: Date;
      /** Instant de l'événement qui porte le statut (défaut : `at`). */
      eventAt?: Date;
      day: string;
      allDay?: boolean;
      kind: string | null;
      title: string;
      detail: string | null;
    },
  ): AgendaItem | null {
    const { type, source, at, day, allDay = false } = o;
    const key = `${careSourceKey(type, source.id)}|${(o.eventAt ?? at).getTime()}`;
    const event = ctx.events.get(key);
    if (event?.status === 'dismissed' || event?.status === 'obsolete') {
      return null;
    }
    const status: AgendaItemStatus =
      event?.status === 'done' || event?.status === 'skipped'
        ? event.status
        : 'pending';
    const sitter = status === 'done' ? ctx.sitters.get(key) : undefined;
    const past = isPast({ at, day, allDay }, ctx);
    // Horaire changé (ou routine réactivée) après cette heure, jamais annoncée : pas un oubli.
    const editedSince =
      !!source.updatedAt &&
      source.updatedAt.getTime() > at.getTime() &&
      !(event?.createdAt && event.createdAt.getTime() <= at.getTime());
    const date = at.toISOString();
    return {
      id: `${type}:${source.id}:${date}`,
      date,
      day,
      allDay,
      type,
      kind: o.kind,
      animalId: source.animal?.id ?? null,
      animalName: source.animal?.name ?? null,
      title: o.title,
      detail: o.detail,
      status,
      late: status === 'pending' && past && !editedSince,
      sourceId: source.id,
      eventId: event?.id ?? null,
      snoozedUntil:
        status === 'pending'
          ? (event?.snoozedUntil?.toISOString() ?? null)
          : null,
      ...(sitter ? { sitter } : {}),
    };
  }
}
