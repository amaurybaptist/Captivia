import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ANIMAL_LIMIT_CODE,
  FREE_ANIMAL_LIMIT,
} from '../animals/animals.service';
import { EntitlementService } from '../entitlement/entitlement.service';
import { queueAccountWrites } from '../common/helpers/account-queue';
import { retryOnConflict } from '../common/helpers/retry-conflict';
import { resolveTimeZone } from '../common/timezone';
import { setAccountTimeZone } from '../grade/care-time-zone';
import { pointsToGrade } from '../grade/grade.service';
import { PrismaService } from '../prisma/prisma.service';
import { hashOpaqueToken } from './opaque-token';
import { unusedSuccessor } from './refresh-replay';
import { lockUserRow, type LockedUser } from './user-lock';

const invalidGuestSession = () =>
  new BadRequestException({
    statusCode: 400,
    code: 'GUEST_SESSION_INVALID',
    message: 'This guest session is no longer valid.',
  });

export interface ClaimedGuest {
  animals: { id: string; name: string }[];
}

/**
 * Ce que devient chaque relation de l'invité quand son animal rejoint un compte existant.
 * `move` : la ligne change de propriétaire. `merge` : traitée à part ci-dessous. `drop` : propre à
 * la session invitée, effacée avec elle. Un test compare cette table au schéma : une relation
 * ajoutée à User sans décision ici échoue, au lieu d'être effacée en silence avec l'invité.
 */
export const GUEST_RELATIONS: Record<string, 'move' | 'merge' | 'drop'> = {
  animals: 'move',
  habitatProjects: 'move',
  expenses: 'move',
  careShares: 'move',
  quizRuns: 'move',
  pushSubscriptions: 'move',
  deviceTokens: 'move',
  subscriptions: 'move',
  paymentEvents: 'move',
  notificationEvents: 'merge',
  clinicalVisitNotices: 'move',
  notificationPreferences: 'merge',
  refreshTokens: 'drop',
  passwordResetTokens: 'drop',
  emailVerificationTokens: 'drop',
  emailChangeTokens: 'drop',
  // Un invité n'a ni profil ni contenu dans la communauté (GUEST_ACCOUNT / publish).
  communityProfile: 'drop',
  communityPosts: 'drop',
  communityComments: 'drop',
  communityReactions: 'drop',
  communityMedia: 'drop',
  communityReports: 'drop',
  communityBlocksMade: 'drop',
  communityBlocksReceived: 'drop',
  communityModerationSubject: 'drop',
  communityModerationTaken: 'drop',
  communityHandleHolds: 'drop',
  communityUploadAttempts: 'drop',
  communityNotifications: 'drop',
  communityNotificationsCaused: 'drop',
  communityUserReportsMade: 'drop',
  communityUserReportsReceived: 'drop',
  communityFollowing: 'drop',
  communityFollowers: 'drop',
  communityTopicFollows: 'drop',
  communitySavedPosts: 'drop',
  communityShownAnimals: 'drop',
  communityConversations: 'drop',
  communityConversationsAsked: 'drop',
  communityMessagesSent: 'drop',
  communityMessageReportsMade: 'drop',
  communityMessageReportsReceived: 'drop',
};

/**
 * « Essayer sans compte », puis « j'ai déjà un compte » : rattache l'animal de l'invité, avec tout
 * son carnet, au compte qui vient de se connecter. Le refresh token de l'invité prouve que la
 * personne détient bien cette session.
 *
 * Une place doit être libre (compte gratuit : un animal) ; sinon 403 `ANIMAL_LIMIT` et RIEN n'est
 * touché : la session invitée reste valable et pourra être rattachée plus tard.
 */
@Injectable()
export class GuestClaimService {
  private readonly logger = new Logger(GuestClaimService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly entitlement: EntitlementService,
  ) {}

  async claim(userId: string, guestToken: string): Promise<ClaimedGuest> {
    const tokenHash = hashOpaqueToken(guestToken);
    const owner = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      select: { userId: true },
    });
    if (!owner || owner.userId === userId) throw invalidGuestSession();

    const animals = await retryOnConflict(() =>
      this.attach(userId, owner.userId, tokenHash),
    );
    this.logger.log(
      `Session invitée rattachée au compte (userId=${userId}, ${animals.length} animal)`,
    );
    return { animals };
  }

  private attach(userId: string, guestId: string, tokenHash: string) {
    return this.prisma.$transaction(async (tx) => {
      // Toujours dans le même ordre : deux rattachements croisés ne peuvent pas se bloquer.
      const ids = [userId, guestId].sort();
      for (const id of ids) await queueAccountWrites(tx, id);
      const locked = new Map<string, LockedUser>();
      for (const id of ids) {
        const row = await lockUserRow(tx, id);
        if (!row) throw invalidGuestSession();
        locked.set(id, row);
      }
      const session = await tx.refreshToken.findUnique({
        where: { tokenHash },
        include: {
          user: {
            select: {
              id: true,
              isGuest: true,
              points: true,
              tokenVersion: true,
            },
          },
        },
      });
      const now = new Date();
      const guest = session?.user;
      if (
        !session ||
        !guest?.isGuest ||
        session.expiresAt.getTime() <= now.getTime() ||
        (session.tokenVersion !== null &&
          session.tokenVersion !== guest.tokenVersion) ||
        // Même tolérance qu'au renouvellement : sans elle, une réponse perdue juste avant la
        // connexion ferait perdre l'animal.
        (session.revokedAt && !(await unusedSuccessor(tx, session, true, now)))
      ) {
        throw invalidGuestSession();
      }

      const moved = await tx.animal.findMany({
        where: { userId: guest.id },
        select: { id: true, name: true },
      });
      // Les soins déjà cochés gardent leur heure (« 08:00 ») dans le fuseau du compte.
      await setAccountTimeZone(
        tx,
        guest.id,
        resolveTimeZone(locked.get(userId)?.timezone),
      );
      // Le transfert d'abord : un abonnement pris en invité compte pour la place. Un refus annule tout.
      await this.transfer(tx, guest.id, userId);
      if (moved.length > 0) await this.assertRoom(tx, userId);
      if (guest.points > 0) {
        const { points } = await tx.user.update({
          where: { id: userId },
          data: { points: { increment: guest.points } },
          select: { points: true },
        });
        await tx.user.update({
          where: { id: userId },
          data: { grade: pointsToGrade(points) },
        });
      }
      await tx.user.delete({ where: { id: guest.id } });
      return moved;
    });
  }

  /** Même règle qu'à la création d'un animal (AnimalsService.create). */
  private async assertRoom(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<void> {
    const owned = await tx.animal.count({
      where: { userId, archivedAt: null },
    });
    if (owned <= FREE_ANIMAL_LIMIT) return;
    if (await this.entitlement.isPremium(userId, tx)) return;
    throw new ForbiddenException({
      statusCode: 403,
      code: ANIMAL_LIMIT_CODE,
      message: 'This account has no free slot for another animal.',
    });
  }

  private async transfer(
    tx: Prisma.TransactionClient,
    from: string,
    to: string,
  ): Promise<void> {
    const where = { userId: from };
    const data = { userId: to };
    await tx.animal.updateMany({ where, data });
    await tx.habitatProject.updateMany({ where, data });
    await tx.expense.updateMany({ where, data });
    await tx.careShare.updateMany({ where, data });
    await tx.quizRun.updateMany({ where, data });
    await tx.pushSubscription.updateMany({ where, data });
    await tx.deviceToken.updateMany({ where, data });
    await tx.subscription.updateMany({ where, data });
    await tx.paymentEvent.updateMany({ where, data });

    // Le carnet transféré conserve ses confirmations de consultation. Annuler une ancienne
    // réservation empêche une livraison en cours pour la session supprimée d'effacer la notice.
    await tx.clinicalVisitNotice.updateMany({
      where,
      data: { ...data, leaseUntil: null },
    });

    // Rappels nés des préférences (« pref:… », sans animal) : le compte a les siens, et la clé
    // d'unicité (compte + source + heure) les ferait se heurter.
    await tx.notificationEvent.deleteMany({
      where: { userId: from, sourceKey: { startsWith: 'pref:' } },
    });
    await tx.notificationEvent.updateMany({ where, data });

    // Une seule ligne de préférences par compte : celles du compte l'emportent.
    const own = await tx.notificationPreference.count({
      where: { userId: to },
    });
    if (own === 0) {
      await tx.notificationPreference.updateMany({ where, data });
    }
  }
}
