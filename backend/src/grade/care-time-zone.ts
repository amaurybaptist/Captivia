import type { Prisma } from '@prisma/client';
import { careTypeOfKey } from '../common/care-engine';
import { medicationTimes } from '../common/care-occurrences';
import {
  makeLocalTimeResolver,
  resolveTimeZone,
  sameWallClock,
} from '../common/timezone';

/** Deux heures qui n'en font plus qu'une (passage à l'heure d'été) : le geste déjà fait l'emporte. */
const STATUS_RANK: Record<string, number> = { done: 0, skipped: 1, pending: 2 };
const rankOf = (status: string) => STATUS_RANK[status] ?? 3;

const PARKED = 'moving|';

/** Écart ramené à moins d'un demi-pas : la prise la plus proche dans la nouvelle grille. */
function nearestShift(delta: number, step: number): number {
  const rest = ((delta % step) + step) % step;
  return rest > step / 2 ? rest - step : rest;
}

/**
 * Le compte change de fuseau : ses événements suivent l'heure murale de leurs soins (« 08:00 » à
 * Paris devient « 08:00 » à New York). Un événement est retrouvé par son instant : sans ce
 * déplacement, tout ce qui est fait redeviendrait « à faire », puis « oublié ».
 *
 * Un traitement « toutes les N heures » garde son rythme réel : ses prises rejoignent les plus
 * proches de la nouvelle grille. Un rappel de rendez-vous suit un instant réel, il ne bouge pas.
 *
 * À appeler dans la transaction qui enregistre le fuseau, ligne du compte verrouillée.
 */
export async function moveCareEvents(
  tx: Prisma.TransactionClient,
  userId: string,
  from: string,
  to: string,
  now: Date,
): Promise<void> {
  const events = await tx.notificationEvent.findMany({
    where: {
      userId,
      sourceKey: { not: null },
      NOT: { sourceKey: { startsWith: 'appointment:' } },
    },
    select: {
      id: true,
      sourceKey: true,
      scheduledAt: true,
      status: true,
      medicationId: true,
    },
  });
  const intervals = await tx.medication.findMany({
    where: {
      animal: { userId },
      frequency: 'every_x_hours',
      intervalHours: { gt: 0 },
    },
    select: { id: true, startDate: true, times: true, intervalHours: true },
  });

  const before = makeLocalTimeResolver(from);
  const after = makeLocalTimeResolver(to);
  const shifts = new Map(
    intervals.map((m) => {
      const day = m.startDate.toISOString().slice(0, 10);
      const [[hour, minute]] = medicationTimes(m.times);
      return [
        m.id,
        nearestShift(
          after(day, hour, minute).getTime() -
            before(day, hour, minute).getTime(),
          Number(m.intervalHours) * 3_600_000,
        ),
      ];
    }),
  );

  const places = new Map<string, { id: string; status: string; at: Date }>();
  const merged: string[] = [];
  const origin = new Map<string, number>();
  for (const event of events) {
    if (!careTypeOfKey(event.sourceKey)) continue;
    const { id, status, scheduledAt, medicationId } = event;
    origin.set(id, scheduledAt.getTime());
    const shift = medicationId ? shifts.get(medicationId) : undefined;
    const at =
      shift === undefined
        ? sameWallClock(scheduledAt, from, after)
        : new Date(scheduledAt.getTime() + shift);
    const place = `${event.sourceKey}|${at.getTime()}`;
    const other = places.get(place);
    if (other && rankOf(other.status) <= rankOf(status)) {
      merged.push(id);
      continue;
    }
    if (other) merged.push(other.id);
    places.set(place, { id, status, at });
  }
  const moved = [...places.values()].filter(
    ({ id, at }) => origin.get(id) !== at.getTime(),
  );
  if (merged.length > 0) {
    await tx.notificationEvent.deleteMany({ where: { id: { in: merged } } });
  }
  if (moved.length === 0) return;

  // Clé écartée le temps du déplacement : une heure libérée par l'un est prise par l'autre, et
  // l'unicité (compte, source, instant) est vérifiée ligne à ligne.
  const ids = moved.map(({ id }) => id);
  const instants = moved.map(({ at }) => at.toISOString());
  await tx.$executeRaw`
    UPDATE "NotificationEvent" SET "sourceKey" = ${PARKED} || "sourceKey"
    WHERE "id" = ANY(${ids}::text[])`;
  await tx.$executeRaw`
    UPDATE "NotificationEvent" AS e
    SET "sourceKey" = substr(e."sourceKey", ${PARKED.length + 1}::int),
        "scheduledAt" = m."at",
        "updatedAt" = ${now}
    FROM unnest(${ids}::text[], ${instants}::timestamptz[]) AS m("id", "at")
    WHERE e."id" = m."id"`;
  // Encore à venir dans le nouveau fuseau : le rappel est redonné à cette heure-là.
  await tx.notificationEvent.updateMany({
    where: {
      id: { in: ids },
      status: 'pending',
      scheduledAt: { gt: now },
      OR: [{ notifiedAt: { not: null } }, { snoozedUntil: { not: null } }],
    },
    data: {
      notifiedAt: null,
      dispatchLeaseUntil: null,
      snoozedUntil: null,
      deliveryVersion: { increment: 1 },
    },
  });
}

/**
 * Enregistre le fuseau du compte, une seule source pour l'agenda, les rappels et le flux iCalendar.
 * Ce qui est déjà fait le reste : les événements suivent. À appeler dans la file du compte
 * (`queueAccountWrites`), ligne du compte verrouillée.
 */
export async function setAccountTimeZone(
  tx: Prisma.TransactionClient,
  userId: string,
  timeZone: string,
): Promise<void> {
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
  await moveCareEvents(tx, userId, resolveTimeZone(timezone), timeZone, now);
  // Les rappels programmés sur un téléphone datent de l'ancien fuseau : tant qu'il ne les a pas
  // relus, le serveur n'y compte plus (`localReminderFor`).
  await tx.notificationPreference.updateMany({
    where: { userId },
    data: { updatedAt: now },
  });
}
