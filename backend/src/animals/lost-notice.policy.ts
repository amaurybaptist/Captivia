import { Prisma } from '@prisma/client';

/**
 * Durée de vie d'un avis de recherche, comptée depuis sa dernière confirmation (publication,
 * modification ou « Toujours perdu »). Règle écrite dans `docs/PRODUCT.md`.
 *
 * - après {@link LOST_NOTICE_ASK_DAYS} jours : « Toujours perdu ? » dans l'app, et un seul e-mail ;
 * - après {@link LOST_NOTICE_OFFLINE_DAYS} jours sans réponse : l'avis n'est plus public. Il reste en
 *   brouillon chez son propriétaire, qui le remet en ligne en un geste.
 */
export const LOST_NOTICE_ASK_DAYS = 30;
export const LOST_NOTICE_OFFLINE_DAYS = 90;

const DAY_MS = 86_400_000;
/** Entre la question et la mise hors ligne. */
const GRACE_MS = (LOST_NOTICE_OFFLINE_DAYS - LOST_NOTICE_ASK_DAYS) * DAY_MS;

/**
 * L'échéance est un `NotificationEvent` de ce type, un seul par animal : `scheduledAt` porte le jour
 * de la question, `notifiedAt` l'envoi de l'e-mail. Le statut `skipped` le tient hors des rappels de
 * soins (planificateur, agenda, points). La purge des événements (90 jours après `scheduledAt`) le
 * retire bien après la mise hors ligne : sans échéance, un avis n'est pas public.
 */
export const LOST_CHECK_TYPE = 'LostNoticeCheck';
const checkKey = (animalId: string) => `lost-notice:${animalId}`;

/** À joindre au `select` d'un animal pour savoir si son avis est public. */
export const LOST_CHECK_SELECT = {
  where: { type: LOST_CHECK_TYPE },
  select: { scheduledAt: true },
  orderBy: { scheduledAt: 'desc' },
  take: 1,
} satisfies Prisma.Animal$notificationEventsArgs;

export interface LostDeadlines {
  lostSince: Date | null;
  notificationEvents: { scheduledAt: Date }[];
}

/** Instant où l'avis cesse d'être public ; `null` s'il n'a pas d'échéance connue. */
export function offlineAt(animal: LostDeadlines): Date | null {
  const check = animal.notificationEvents[0];
  return check ? new Date(check.scheduledAt.getTime() + GRACE_MS) : null;
}

/** Calculé à la lecture : l'avis sort de la page publique à l'heure, même si la maintenance est en retard. */
export function isNoticeOnline(animal: LostDeadlines, now = new Date()) {
  const end = offlineAt(animal);
  return animal.lostSince !== null && end !== null && end > now;
}

/** « Toujours perdu ? » est à demander. */
export function isCheckDue(animal: LostDeadlines, now = new Date()): boolean {
  return (
    isNoticeOnline(animal, now) &&
    animal.notificationEvents[0].scheduledAt <= now
  );
}

/** Bornes de `scheduledAt` des avis en ligne dont la question est due. */
export const dueChecks = (now: Date) => ({
  gt: new Date(now.getTime() - GRACE_MS),
  lte: now,
});

type Db = Prisma.TransactionClient;

/** Repart pour une période entière : l'avis vient d'être publié, modifié ou confirmé. */
export async function renewLostCheck(
  db: Db,
  animalId: string,
  userId: string,
  now = new Date(),
): Promise<void> {
  const scheduledAt = new Date(now.getTime() + LOST_NOTICE_ASK_DAYS * DAY_MS);
  const key = checkKey(animalId);
  await db.notificationEvent.upsert({
    where: { occurrenceKey: key },
    create: {
      occurrenceKey: key,
      sourceKey: key,
      type: LOST_CHECK_TYPE,
      status: 'skipped',
      userId,
      animalId,
      scheduledAt,
    },
    update: { scheduledAt, notifiedAt: null },
    select: { id: true },
  });
}

/**
 * Efface tout ce que l'avis rendait public, et son échéance. Sans effet sur un animal sans avis :
 * « Il est retrouvé » et l'archivage l'appellent sans condition, dans leur transaction.
 */
export async function eraseLostNotice(db: Db, animalId: string): Promise<void> {
  await db.animal.update({
    where: { id: animalId },
    data: {
      lostSince: null,
      lostPlace: null,
      lostMessage: null,
      lostContact: null,
    },
    select: { id: true },
  });
  await forgetLostCheck(db, animalId);
}

/** Retire l'échéance seule, pour un animal qui va être supprimé. */
export async function forgetLostCheck(db: Db, animalId: string): Promise<void> {
  await db.notificationEvent.deleteMany({
    where: { occurrenceKey: checkKey(animalId) },
  });
}
