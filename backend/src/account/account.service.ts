import {
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { SubscriptionSource } from '@prisma/client';
import { CURRENT_TERMS_VERSION } from '../auth/auth.constants';
import { PasswordCheckService } from '../auth/password-check.service';
import { PublicUser, toPublicUser } from '../auth/public-user';
import {
  activeSubscriptionWhere,
  entitledSubscriptionsSelect,
} from '../common/operators';
import { CommunityDataService } from '../community/community-data.service';
import { lockAccount } from '../grade/grade.service';
import { setAccountTimeZone } from '../grade/care-time-zone';
import { queueAccountWrites } from '../common/helpers/account-queue';
import { retryOnConflict } from '../common/helpers/retry-conflict';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateProfileDto } from './dto/profile.dto';

/**
 * Version du format d'export (à incrémenter si la structure change).
 * v2 : emailVerifiedAt, sessions, état du flux calendrier, nombre d'abonnements push actifs.
 * v3 : profile.isGuest et profile.lastActiveAt (mode invité ; `email` vaut null pour un invité).
 * v4 : section `community` (profil public, publications, commentaires, réactions, signalements
 *      émis, blocages, décisions de modération, images).
 *      Ajout rétrocompatible (W6-07) : section `appInstallations` (installations de l'app inscrites
 *      au push natif — plateforme, langue, dates ; jamais le jeton FCM). Les lecteurs v4 l'ignorent.
 *      Ajouts rétrocompatibles : `animals[].environmentReadings` (relevés d'habitat) et section
 *      `expenses` (dépenses, y compris celles sans animal).
 * v5 : habitats enregistrés, parties de quiz et réponses, dépenses, liens de garde, abonnements
 *      et journal de paiement, changements d'adresse demandés ; relevés d'habitat de chaque animal.
 */
export const EXPORT_FORMAT_VERSION = 5;

/**
 * Relations de User et d'Animal, et où les trouver dans l'export (art. 15 et 20 du RGPD). `null` :
 * volontairement absente, avec la raison. Un test compare ces tables au schéma : une donnée
 * ajoutée au modèle sans décision ici échoue (quatre tables avaient été oubliées).
 */
export const EXPORTED_USER_RELATIONS: Record<string, string | null> = {
  animals: 'animals',
  pushSubscriptions: 'pushSubscriptions',
  deviceTokens: 'appInstallations',
  notificationPreferences: 'notificationPreferences',
  notificationEvents: 'notificationEvents',
  clinicalVisitNotices: 'clinicalVisitNotices',
  refreshTokens: 'sessions',
  subscriptions: 'subscriptions',
  paymentEvents: 'paymentEvents',
  habitatProjects: 'habitatProjects',
  quizRuns: 'quizRuns',
  expenses: 'expenses',
  careShares: 'careShares',
  emailChangeTokens: 'emailChanges',
  // Secrets à usage unique, effacés dès leur emploi ou en quelques heures.
  passwordResetTokens: null,
  emailVerificationTokens: null,
  // Section `community` (CommunityDataService.exportFor).
  communityProfile: 'community',
  communityPosts: 'community',
  communityComments: 'community',
  communityReactions: 'community',
  communityMedia: 'community',
  communityReports: 'community',
  communityBlocksMade: 'community',
  communityModerationSubject: 'community',
  communityNotifications: 'community',
  communityUserReportsMade: 'community',
  communityFollowing: 'community',
  communityFollowers: 'community',
  communityTopicFollows: 'community',
  communitySavedPosts: 'community',
  communityShownAnimals: 'community',
  communityConversations: 'community',
  communityMessagesSent: 'community',
  communityMessageReportsMade: 'community',
  // Données d'autres personnes : qui m'a bloqué ou signalé, activité que j'ai déclenchée chez elles.
  communityBlocksReceived: null,
  communityUserReportsReceived: null,
  communityMessageReportsReceived: null,
  communityNotificationsCaused: null,
  // Dans l'export, chaque conversation dit déjà qui l'a ouverte.
  communityConversationsAsked: null,
  // Travail de modération d'un opérateur, pseudos réservés et compteur anti-abus : données internes.
  communityModerationTaken: null,
  communityHandleHolds: null,
  communityUploadAttempts: null,
};

export const EXPORTED_ANIMAL_RELATIONS: Record<string, string | null> = {
  routines: 'routines',
  history: 'actionLogs',
  healthRecords: 'healthRecords',
  medications: 'medications',
  vetAppointments: 'vetAppointments',
  measurements: 'measurements',
  vaccinations: 'vaccinations',
  breedingRecords: 'breedingRecords',
  environmentReadings: 'environmentReadings',
  // Déjà exportés au niveau du compte, avec l'identifiant de l'animal.
  notificationEvents: null,
  clinicalVisitNotices: null, // exportées au niveau du compte
  communityPosts: null,
  communityShown: null,
  habitatProjects: null,
  expenses: null,
  careShares: null,
  careShareEntries: null,
  vaccinationVisit: null, // jeton éphémère, non exporté
  // Liens vers des lignes déjà présentes (père, mère, petits) ou vers le catalogue.
  user: null,
  speciesProfile: null,
  father: null,
  mother: null,
  childrenFather: null,
  childrenMother: null,
};

@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly community: CommunityDataService,
    private readonly passwords: PasswordCheckService,
    private readonly mail: MailService,
  ) {}

  /** Langue et fuseau du compte, invité compris : ils règlent les e-mails et l'heure des rappels. */
  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<PublicUser> {
    const { locale, timezone } = dto;
    if (timezone) {
      await this.prisma.$transaction(
        async (tx) => {
          await lockAccount(tx, userId);
          await setAccountTimeZone(tx, userId, timezone);
        },
        { timeout: 30_000 },
      );
    }
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: locale ? { locale } : {},
      include: { subscriptions: entitledSubscriptionsSelect() },
    });
    return toPublicUser(user);
  }

  /**
   * Accord sur une nouvelle version des conditions (W2-03). Seule la version en vigueur est
   * acceptée : une application restée ouverte ne peut pas valider un texte qu'elle n'a pas montré.
   */
  async acceptTerms(userId: string, version: string): Promise<PublicUser> {
    if (version !== CURRENT_TERMS_VERSION) {
      throw new ConflictException({
        statusCode: 409,
        code: 'TERMS_VERSION_MISMATCH',
        message: 'These terms are no longer the current version.',
      });
    }
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { termsVersion: version, termsAcceptedAt: new Date() },
      include: { subscriptions: entitledSubscriptionsSelect() },
    });
    return toPublicUser(user);
  }

  /**
   * Suppression définitive du compte (RGPD art. 17).
   *
   * Le mot de passe est re-vérifié par bcrypt. Toutes les relations de User sont en
   * `onDelete: Cascade` dans schema.prisma (Animal -> Routine, ActionLog,
   * AnimalHealthRecord, Medication, VetAppointment, AnimalMeasurement, Vaccination,
   * BreedingRecord, EnvironmentReading ; Expense, PushSubscription, NotificationPreference, NotificationEvent,
   * PasswordResetToken). Les suppressions explicites ci-dessous, dans la même
   * transaction, rendent l'opération indépendante de ces cascades (défense en
   * profondeur) et atomique : tout ou rien.
   *
   * Communauté : profil, publications, commentaires, réactions, signalements émis et blocages sont
   * supprimés dans la même transaction ; les fichiers des images sont effacés juste après (un
   * échec est repris par le job de maintenance, la ligne restant orpheline). Le journal de
   * modération est conservé sans lien vers le compte (subjectId → NULL).
   */
  async deleteAccount(
    userId: string,
    password: string | undefined,
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        email: true,
        locale: true,
        timezone: true,
        isGuest: true,
        subscriptions: {
          where: {
            ...activeSubscriptionWhere(),
            source: {
              in: [SubscriptionSource.APPLE, SubscriptionSource.GOOGLE],
            },
          },
          select: { id: true },
          take: 1,
        },
      },
    });
    if (!user) {
      throw new UnauthorizedException('Utilisateur introuvable');
    }
    // Compte invité : aucun mot de passe à re-vérifier, l'access token suffit.
    if (!user.isGuest) await this.passwords.verify(userId, password);

    const mediaKeys = await this.community.mediaKeysOf(userId);
    await retryOnConflict(() =>
      this.prisma.$transaction(async (tx) => {
        await queueAccountWrites(tx, userId);
        await this.community.deleteRows(tx, userId, true);
        const animalFilter = { animal: { userId } };
        await tx.notificationEvent.deleteMany({ where: { userId } });
        await tx.routine.deleteMany({ where: animalFilter });
        await tx.actionLog.deleteMany({ where: animalFilter });
        await tx.animalHealthRecord.deleteMany({ where: animalFilter });
        await tx.medication.deleteMany({ where: animalFilter });
        await tx.vetAppointment.deleteMany({ where: animalFilter });
        await tx.animalMeasurement.deleteMany({ where: animalFilter });
        await tx.vaccination.deleteMany({ where: animalFilter });
        await tx.breedingRecord.deleteMany({ where: animalFilter });
        await tx.environmentReading.deleteMany({ where: animalFilter });
        await tx.expense.deleteMany({ where: { userId } });
        await tx.careShare.deleteMany({ where: { userId } });
        await tx.habitatProject.deleteMany({ where: { userId } });
        await tx.quizRun.deleteMany({ where: { userId } });
        await tx.animal.deleteMany({ where: { userId } });
        // Ordre voulu : un soin noté fait prend l'événement puis le compte ; l'inscription d'un appareil
        // prend le compte puis ses lignes. Le compte se verrouille donc entre les deux.
        await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
        await tx.pushSubscription.deleteMany({ where: { userId } });
        await tx.deviceToken.deleteMany({ where: { userId } });
        await tx.notificationPreference.deleteMany({ where: { userId } });
        await tx.passwordResetToken.deleteMany({ where: { userId } });
        await tx.user.delete({ where: { id: userId } });
      }),
    );
    await this.community.purgeMedia(mediaKeys);

    // Pas d'e-mail dans les logs : donnée personnelle.
    this.logger.log(`Compte supprimé (userId=${userId})`);

    // Adresse et langue lues avant l'effacement ; un échec d'envoi ne change rien à la suppression.
    if (user.email) {
      void this.mail
        .sendAccountDeleted(
          user.email,
          user.locale,
          new Date(),
          user.timezone,
          user.subscriptions.length > 0,
        )
        .catch(() => undefined);
    }
  }

  /**
   * Export complet des données de l'utilisateur (RGPD art. 20), gratuit pour tous.
   * Exclut passwordHash, tokens de réinitialisation, empreintes des refresh tokens, jeton du flux
   * calendrier (seul son état actif / inactif est exporté), clés cryptographiques push et jetons
   * FCM des installations de l'app.
   */
  async exportData(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        isGuest: true,
        lastActiveAt: true,
        locale: true,
        role: true,
        isPremium: true,
        termsAcceptedAt: true,
        termsVersion: true,
        emailVerifiedAt: true,
        timezone: true,
        // Jamais le jeton (même haché) : seulement l'état du flux, dérivé ci-dessous.
        calendarToken: true,
        points: true,
        grade: true,
        createdAt: true,
        updatedAt: true,
        animals: {
          orderBy: { createdAt: 'asc' },
          include: {
            routines: true,
            history: true,
            healthRecords: true,
            medications: true,
            vetAppointments: true,
            measurements: true,
            vaccinations: true,
            breedingRecords: true,
            environmentReadings: { orderBy: { takenAt: 'asc' } },
          },
        },
        expenses: { orderBy: { spentAt: 'asc' } },
        // Liens de garde : jamais l'empreinte du lien.
        careShares: {
          orderBy: { createdAt: 'asc' },
          omit: { tokenHash: true },
          include: { animals: { select: { animalId: true } }, entries: true },
        },
        subscriptions: {
          orderBy: { createdAt: 'asc' },
          select: {
            source: true,
            productId: true,
            status: true,
            currentPeriodEnd: true,
            willRenew: true,
            createdAt: true,
            updatedAt: true,
          },
        },
        // Journal de paiement : ce qui s'est passé et quand, sans le message technique de la boutique.
        paymentEvents: {
          orderBy: { receivedAt: 'asc' },
          select: {
            provider: true,
            type: true,
            outcome: true,
            receivedAt: true,
          },
        },
        emailChangeTokens: {
          orderBy: { createdAt: 'asc' },
          select: { newEmail: true, createdAt: true, expiresAt: true },
        },
        notificationPreferences: true,
        notificationEvents: { orderBy: { scheduledAt: 'asc' } },
        clinicalVisitNotices: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            animalId: true,
            createdAt: true,
            attempts: true,
            nextAttemptAt: true,
            deliveries: { select: { channel: true, sentAt: true } },
          },
        },
        pushSubscriptions: {
          // `keys` (p256dh/auth) sont des secrets techniques, non exportés.
          select: { id: true, endpoint: true, createdAt: true },
        },
        // W6-07 : installations de l'app (le jeton FCM, secret technique, n'est pas exporté).
        deviceTokens: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            platform: true,
            locale: true,
            createdAt: true,
            lastSeenAt: true,
          },
        },
        quizRuns: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            category: true,
            difficulty: true,
            score: true,
            createdAt: true,
            completedAt: true,
            answers: {
              orderBy: { position: 'asc' },
              select: { questionId: true, correct: true, createdAt: true },
            },
          },
        },
        habitatProjects: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            animalId: true,
            name: true,
            snapshot: true,
            createdAt: true,
            updatedAt: true,
          },
        },
        // Sessions (refresh tokens) : métadonnées seulement, JAMAIS l'empreinte du jeton.
        refreshTokens: {
          orderBy: { createdAt: 'asc' },
          select: {
            userAgent: true,
            createdAt: true,
            expiresAt: true,
            revokedAt: true,
          },
        },
      },
    });
    if (!user) {
      throw new UnauthorizedException('Utilisateur introuvable');
    }

    const {
      animals,
      expenses,
      habitatProjects,
      quizRuns,
      careShares,
      subscriptions,
      paymentEvents,
      emailChangeTokens,
      notificationPreferences,
      notificationEvents,
      clinicalVisitNotices,
      pushSubscriptions,
      deviceTokens,
      refreshTokens,
      calendarToken,
      points,
      grade,
      ...profile
    } = user;

    const community = await this.community.exportFor(userId);

    return {
      exportVersion: EXPORT_FORMAT_VERSION,
      exportedAt: new Date().toISOString(),
      profile,
      gamification: { points, grade },
      sessions: refreshTokens,
      calendarFeed: { enabled: calendarToken !== null },
      pushSubscriptionsActive: pushSubscriptions.length,
      animals: animals.map(({ history, ...animal }) => ({
        ...animal,
        actionLogs: history,
      })),
      expenses,
      habitatProjects,
      quizRuns,
      careShares: careShares.map(({ animals: shared, ...share }) => ({
        ...share,
        animalIds: shared.map((a) => a.animalId),
      })),
      subscriptions,
      paymentEvents,
      emailChanges: emailChangeTokens,
      notificationPreferences,
      notificationEvents,
      clinicalVisitNotices,
      pushSubscriptions,
      appInstallations: deviceTokens,
      community,
    };
  }
}
