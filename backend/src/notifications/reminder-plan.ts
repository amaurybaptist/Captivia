import { Prisma } from '@prisma/client';
import {
  CareReminder,
  CareSources,
  careRemindersOn,
  careSourceKey,
  careTypeOfKey,
  personalReminders,
} from '../common/care-engine';
import {
  LocalTimeResolver,
  medicationOccurrencesOn,
} from '../common/care-occurrences';
import { DeliveryWindow, reminderDeliveryAt } from '../common/delivery-window';
import { addDays, localDay } from '../common/timezone';
import {
  MAX_DELIVERY_ATTEMPTS,
  REMINDER_ATTEMPTS_CHANNEL,
} from './notification-delivery.service';
import type { LocalReminderRef } from './push-sender';

/**
 * Que faire d'un rappel dû ? Décision pure, prise au moment de l'envoi à partir de l'état ACTUEL
 * de la source : un rendez-vous annulé, un animal archivé ou une heure modifiée depuis la
 * génération ne sonne pas.
 */

/** Au-delà, le message dit l'heure d'origine (« prévu à 08:00 ») et regroupe les rappels en retard. */
export const LATE_AFTER_MS = 10 * 60_000;
/** Une prise trop tardive n'est plus rappelée : elle reste « à faire » dans l'agenda. */
export const MAX_LATE_MEDICATION_MS = 6 * 3_600_000;
/** Un rappel plus ancien (serveur arrêté plus d'un jour) n'est plus envoyé. */
export const MAX_LATE_MS = 26 * 3_600_000;

const SOURCE_ANIMAL = {
  select: { id: true, name: true, archivedAt: true },
} as const;

/** Un rappel dû, avec l'état actuel de sa source et les réglages du compte. */
export const REMINDER_EVENT_SELECT = {
  id: true,
  type: true,
  label: true,
  scheduledAt: true,
  snoozedUntil: true,
  createdAt: true,
  updatedAt: true,
  sourceKey: true,
  userId: true,
  animalId: true,
  deliveryVersion: true,
  animal: { select: { name: true, archivedAt: true } },
  routine: { include: { animal: SOURCE_ANIMAL } },
  medication: { include: { animal: SOURCE_ANIMAL } },
  vaccination: { include: { animal: SOURCE_ANIMAL } },
  appointment: { include: { animal: SOURCE_ANIMAL } },
  deliveries: {
    where: { channel: REMINDER_ATTEMPTS_CHANNEL },
    select: { version: true, attempts: true, nextAttemptAt: true },
  },
  user: {
    select: {
      email: true,
      emailVerifiedAt: true,
      locale: true,
      timezone: true,
      notificationPreferences: {
        select: {
          deliveryChannel: true,
          types: true,
          typeSchedules: true,
          schedule: true,
          createdAt: true,
          updatedAt: true,
        },
        take: 1,
      },
    },
  },
} satisfies Prisma.NotificationEventSelect;

export type ReminderEvent = Prisma.NotificationEventGetPayload<{
  select: typeof REMINDER_EVENT_SELECT;
}>;

/** Champs d'un événement qui désignent sa source. */
export type ReminderSourceEvent = Pick<
  ReminderEvent,
  | 'sourceKey'
  | 'scheduledAt'
  | 'routine'
  | 'medication'
  | 'vaccination'
  | 'appointment'
> & {
  user: Pick<ReminderEvent['user'], 'notificationPreferences'>;
};

/**
 * Le rappel tel que l'agenda le calcule AUJOURD'HUI pour cet événement, ou `null` si sa source ne
 * le prévoit plus. `latestVaccinations` : dernière injection de chaque vaccin (sans elle, un
 * vaccin déjà refait serait encore annoncé).
 */
export function currentReminder(
  ev: ReminderSourceEvent,
  timeZone: string,
  resolve: LocalTimeResolver,
  latestVaccinations?: ReadonlySet<string>,
): CareReminder | null {
  const type = careTypeOfKey(ev.sourceKey);
  if (!type) return null;
  const sources: CareSources = {
    appointments: [],
    vaccinations: [],
    medications: [],
    routines: [],
    personal: [],
    capped: false,
  };
  const followed = <
    T extends {
      id: string;
      active?: boolean;
      animal: { archivedAt: Date | null };
    },
  >(
    source: T | null,
  ): T[] =>
    source &&
    source.active !== false &&
    !source.animal.archivedAt &&
    ev.sourceKey === careSourceKey(type, source.id)
      ? [source]
      : [];

  if (type === 'routine') sources.routines = followed(ev.routine);
  else if (type === 'medication') sources.medications = followed(ev.medication);
  else if (type === 'vet_appointment') {
    sources.appointments = followed(ev.appointment);
  } else if (type === 'vaccination') {
    sources.vaccinations = followed(ev.vaccination).filter(
      (v) => !latestVaccinations || latestVaccinations.has(v.id),
    );
  } else {
    sources.personal = personalReminders(
      ev.user.notificationPreferences[0],
    ).filter((p) => ev.sourceKey === careSourceKey(type, p.id));
  }
  return (
    careRemindersOn(
      sources,
      localDay(ev.scheduledAt, timeZone),
      timeZone,
      resolve,
    ).find((r) => r.at.getTime() === ev.scheduledAt.getTime()) ?? null
  );
}

export type ReminderPlan =
  /** La source ne prévoit plus ce rappel : l'événement est supprimé. */
  | { action: 'stale' }
  /** Encore à faire, mais plus à rappeler. */
  | { action: 'silence' }
  | { action: 'wait'; until: Date }
  | { action: 'send'; late: boolean };

export interface PlanContext {
  now: Date;
  timeZone: string;
  resolve: LocalTimeResolver;
  window: DeliveryWindow | null;
  /** Le vaccin annoncé est déjà coché. */
  settled?: boolean;
}

/** Délai au-delà duquel une prise n'est plus rappelée : la moitié de l'écart avec la suivante. */
function medicationLateLimit(
  r: Extract<CareReminder, { type: 'medication' }>,
  { timeZone, resolve }: PlanContext,
): number {
  const day = localDay(r.at, timeZone);
  for (const d of [day, addDays(day, 1)]) {
    const next = medicationOccurrencesOn(r.source, d, resolve).find(
      (at) => at.getTime() > r.at.getTime(),
    );
    if (next) {
      return Math.min(
        MAX_LATE_MEDICATION_MS,
        (next.getTime() - r.at.getTime()) / 2,
      );
    }
  }
  return MAX_LATE_MEDICATION_MS;
}

/** Échecs déjà comptés pour la version courante du rappel. */
export function attemptsOf(
  ev: Pick<ReminderEvent, 'deliveries' | 'deliveryVersion'>,
): { attempts: number; nextAttemptAt: Date | null } {
  const row = ev.deliveries.find((d) => d.version === ev.deliveryVersion);
  return {
    attempts: row?.attempts ?? 0,
    nextAttemptAt: row?.nextAttemptAt ?? null,
  };
}

export function planReminder(
  ev: Pick<
    ReminderEvent,
    | 'sourceKey'
    | 'scheduledAt'
    | 'snoozedUntil'
    | 'createdAt'
    | 'deliveries'
    | 'deliveryVersion'
  > & { animal?: { archivedAt: Date | null } | null },
  reminder: CareReminder | null,
  ctx: PlanContext,
): ReminderPlan {
  const { now, timeZone, resolve, window } = ctx;
  // Clé inconnue (donnée historique) : aucune source à vérifier.
  if (!reminder && careTypeOfKey(ev.sourceKey)) return { action: 'stale' };
  if (ev.animal?.archivedAt) return { action: 'stale' };
  if (ctx.settled) return { action: 'silence' };

  const { attempts, nextAttemptAt } = attemptsOf(ev);
  if (attempts >= MAX_DELIVERY_ATTEMPTS) return { action: 'silence' };

  // Un report est une demande explicite : il sonne à l'heure dite, même en heures calmes.
  const dueAt =
    ev.snoozedUntil ??
    reminderDeliveryAt(
      {
        at: ev.scheduledAt,
        type: reminder?.type ?? null,
        occurrenceAt: reminder?.occurrenceAt,
      },
      window,
      timeZone,
      resolve,
    );
  if (dueAt.getTime() > now.getTime()) return { action: 'wait', until: dueAt };
  if (nextAttemptAt && nextAttemptAt.getTime() > now.getTime()) {
    return { action: 'wait', until: nextAttemptAt };
  }

  if (reminder && !ev.snoozedUntil) {
    // Soin saisi ou modifié après cette heure : il n'est pas en retard, il commence demain.
    const at = ev.scheduledAt.getTime();
    if (
      ev.createdAt.getTime() > at &&
      reminder.source.updatedAt.getTime() > at
    ) {
      return { action: 'silence' };
    }
  }
  const lateness = now.getTime() - dueAt.getTime();
  if (
    reminder?.type === 'medication' &&
    lateness > medicationLateLimit(reminder, ctx)
  ) {
    return { action: 'silence' };
  }
  if (
    reminder?.type === 'vet_appointment' &&
    reminder.occurrenceAt.getTime() <= now.getTime()
  ) {
    return { action: 'silence' };
  }
  const shown = ev.snoozedUntil ?? ev.scheduledAt;
  return {
    action: 'send',
    late: now.getTime() - shown.getTime() > LATE_AFTER_MS,
  };
}

/**
 * Rappel que l'app a AUSSI programmé sur le téléphone, avec l'instant où il y sonne et la dernière
 * modification dont il dépend (soin, réglages, report) : un appareil dont la liste est plus récente
 * n'a pas besoin du push. L'app programme `reminders` de l'agenda, calculée par le même moteur.
 */
export function localReminderFor(
  ev: Pick<ReminderEvent, 'scheduledAt' | 'snoozedUntil' | 'updatedAt'> & {
    user: Pick<ReminderEvent['user'], 'notificationPreferences'>;
  },
  reminder: CareReminder | null,
  ctx: Pick<PlanContext, 'timeZone' | 'resolve' | 'window'>,
): LocalReminderRef | undefined {
  if (!reminder) return undefined;
  const changes = [
    reminder.source.updatedAt,
    ev.user.notificationPreferences[0]?.updatedAt,
    ev.snoozedUntil ? ev.updatedAt : undefined,
  ].flatMap((d) => (d ? [d.getTime()] : []));
  return {
    at:
      ev.snoozedUntil ??
      reminderDeliveryAt(reminder, ctx.window, ctx.timeZone, ctx.resolve),
    sourceUpdatedAt: new Date(Math.max(...changes)),
  };
}
