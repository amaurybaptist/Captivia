import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { readAutomationConfig } from '../automation/automation.config';
import { dailyMaintenanceWindow } from './maintenance-schedule';
import { CommunityAlertsService } from '../community/community-alerts.service';
import { NOTIFICATION_RETRY_DAYS } from '../community/community.constants';
import { CommunityMediaService } from '../community/media/community-media.service';
import {
  CommunityModerationService,
  NotificationRetryCounts,
} from '../community/community-moderation.service';
import { RANKED_ID_PREFIX } from '../quiz/quiz.constants';
import { LostNoticeService } from '../animals/lost-notice.service';
import {
  MAINTENANCE_BATCH_SIZE,
  MAINTENANCE_LOCK_KEY,
  MAINTENANCE_MAX_PER_TABLE,
  maintenanceCutoffs,
  type MaintenanceCutoffs,
} from './maintenance.constants';

/** Nombre de lignes supprimées par catégorie lors d'une exécution. */
export interface MaintenanceCounts {
  passwordResetTokens: number;
  emailVerificationTokens: number;
  /** Demandes de changement d'adresse e-mail. */
  emailChangeTokens: number;
  refreshTokens: number;
  notificationEvents: number;
  /** Jetons de push natif non réenregistrés depuis 270 jours (W6-07). */
  deviceTokens: number;
  /** Communauté : décisions de modération de plus de 365 jours. */
  communityModerationActions: number;
  /** Communauté : signalements traités de plus de 365 jours. */
  communityReports: number;
  /** Communauté : signalements de membres traités de plus de 365 jours. */
  communityUserReports: number;
  /** Communauté : signalements de messages traités de plus de 365 jours (copies comprises). */
  communityMessageReports: number;
  /** Communauté : conversations privées sans message depuis 365 jours. */
  communityConversations: number;
  /** Communauté : activité (réponses, « j'aime ») sans nouveauté depuis 90 jours. */
  communityNotifications: number;
  /** Communauté : images orphelines (fichier + ligne). */
  communityMedia: number;
  /** Communauté : réservations de pseudos libérés arrivées à expiration (60 jours). */
  communityHandleHolds: number;
  /** Communauté : tentatives de téléversement de plus de 24 h (limite horaire). */
  communityUploadAttempts: number;
  /** Quiz : parties classées abandonnées ou qui ne comptent plus au classement. */
  careShares: number;
  vaccinationVisits: number;
  quizRuns: number;
}

export interface MaintenanceResult {
  /** false : une autre instance détient le verrou, rien n'a été fait. */
  locked: boolean;
  deleted: MaintenanceCounts;
  /** Notifications de modération relancées (DSA art. 16(5) et 17), après la purge. */
  retried: NotificationRetryCounts;
  /** E-mails « Toujours perdu ? » envoyés (avis de recherche sans nouvelle depuis 30 jours). */
  lostNoticesAsked: number;
  /** Rappels envoyés aux opérateurs : la file de modération attend depuis plus de 12 h. */
  operatorReminders: number;
  durationMs: number;
}

type Tx = Prisma.TransactionClient;

const DAY_MS = 24 * 60 * 60 * 1000;

const EMPTY_COUNTS: MaintenanceCounts = {
  passwordResetTokens: 0,
  emailVerificationTokens: 0,
  emailChangeTokens: 0,
  refreshTokens: 0,
  notificationEvents: 0,
  deviceTokens: 0,
  communityModerationActions: 0,
  communityReports: 0,
  communityUserReports: 0,
  communityMessageReports: 0,
  communityConversations: 0,
  communityNotifications: 0,
  communityMedia: 0,
  communityHandleHolds: 0,
  communityUploadAttempts: 0,
  careShares: 0,
  vaccinationVisits: 0,
  quizRuns: 0,
};

const NO_RETRY: NotificationRetryCounts = { decisions: 0, reports: 0 };

/**
 * Job de maintenance quotidien (W2-08, RGPD : limitation de la conservation).
 *
 * Supprime, par lots de {@link MAINTENANCE_BATCH_SIZE} lignes :
 * - les jetons de réinitialisation de mot de passe expirés (durée de vie 1 h) ;
 * - les liens de vérification et de changement d'adresse, 24 h après leur expiration ou leur usage ;
 * - les refresh tokens expirés ou révoqués depuis plus de 30 jours (tous les comptes) ;
 * - les `NotificationEvent` dont la date prévue remonte à plus de 90 jours ;
 * - les jetons de push natif (`DeviceToken`) que l'app n'a pas réenregistrés depuis 270 jours ;
 * - communauté : décisions de modération (sauf recours en attente) et signalements traités de plus
 *   de 365 jours, images orphelines (ni publication ni avatar ; propriétaire supprimé ou
 *   téléversées depuis plus de 24 h), fichier compris (1 000 au plus par exécution), réservations
 *   de pseudos expirées, tentatives de téléversement de plus de 24 h ;
 * - quiz : parties classées abandonnées depuis 7 jours, parties terminées depuis 30 jours sauf la
 *   meilleure de chaque joueur à chaque niveau, gardée 12 mois (réponses supprimées en cascade).
 * - communauté : activité sans nouveauté depuis 90 jours, conversations privées sans message depuis
 *   365 jours.
 *
 * Puis, hors transaction, relance les notifications de modération en échec de moins de 7 jours
 * (auteurs des contenus : `notificationPending` ; auteurs des signalements : `notifiedAt` NULL),
 * rejoue le retrait des images de contenus masqués, rappelle aux opérateurs ce qui attend et demande
 * « Toujours perdu ? » aux propriétaires d'un avis de recherche ancien (lost-notice.policy).
 *
 * Ne touche JAMAIS à `PaymentEvent` : journal des notifications de paiement des stores, conservé
 * au titre des obligations comptables et de la preuve des transactions (cf. registre).
 * Ne supprime aucun compte : les invités relèvent de `GuestPurgeService`, les comptes inactifs
 * depuis 36 mois d'une procédure manuelle avec préavis (docs/RUNBOOK.md).
 *
 * Tous les jours à 03:41 UTC, sous verrou consultatif de transaction (même mécanique que le
 * scheduler de rappels et la purge des invités : compatible PgBouncer en mode transaction, une
 * seule instance travaille). `MAINTENANCE_ENABLED=false` suspend le job.
 */
@Injectable()
export class MaintenanceService {
  private readonly logger = new Logger(MaintenanceService.name);
  private static readonly DAILY_LEASE_MS = 15 * 60_000;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly communityMedia?: CommunityMediaService,
    @Optional()
    private readonly communityModeration?: CommunityModerationService,
    @Optional() private readonly lostNotices?: LostNoticeService,
    @Optional() private readonly communityAlerts?: CommunityAlertsService,
  ) {}

  get enabled(): boolean {
    return (
      process.env.NODE_ENV !== 'test' &&
      process.env.MAINTENANCE_ENABLED !== 'false'
    );
  }

  @Cron('41 3 * * *', { name: 'maintenance', timeZone: 'UTC' })
  async handleCron(): Promise<void> {
    if (!this.enabled) return;
    try {
      const res = readAutomationConfig()
        ? (await this.runDailyOnce()).result
        : await this.runOnce();
      if (!res) return;
      if (!res.locked) {
        this.logger.log(
          'Maintenance : verrou détenu par une autre instance, exécution ignorée.',
        );
        return;
      }
      const d = res.deleted;
      this.logger.log(
        `Maintenance : ${d.passwordResetTokens} jeton(s) de réinitialisation, ` +
          `${d.emailVerificationTokens} jeton(s) de vérification d'e-mail, ` +
          `${d.emailChangeTokens} demande(s) de changement d'adresse, ` +
          `${d.refreshTokens} refresh token(s), ${d.notificationEvents} événement(s) de rappel, ` +
          `${d.deviceTokens} jeton(s) de push natif inactif(s), ` +
          `${d.communityModerationActions} décision(s) de modération, ${d.communityReports} signalement(s) ` +
          `traité(s), ${d.communityUserReports} signalement(s) de membre, ` +
          `${d.communityMessageReports} signalement(s) de message, ${d.communityConversations} conversation(s), ${d.communityNotifications} ligne(s) d'activité, ` +
          `${d.communityMedia} image(s) orpheline(s), ${d.communityHandleHolds} réservation(s) de pseudo, ` +
          `${d.communityUploadAttempts} tentative(s) de téléversement, ` +
          `${d.careShares} lien(s) de garde, ${d.vaccinationVisits} lien(s) de visite, ` +
          `${d.quizRuns} partie(s) de quiz supprimé(s) ; ` +
          `${res.retried.decisions + res.retried.reports} notification(s) de modération relancée(s), ` +
          `${res.operatorReminders} rappel(s) aux opérateurs en ${res.durationMs} ms ; ` +
          `${res.lostNoticesAsked} avis de recherche à confirmer.`,
      );
    } catch (error) {
      this.logger.error(
        `Maintenance en échec : ${error instanceof Error ? error.message : 'erreur inconnue'}`,
      );
    }
  }

  /**
   * Rattrape la dernière maintenance prévue après une veille, au plus une fois par
   * échéance UTC. Réservation durable, même si Render redémarre entre deux appels.
   * Le cron local et le réveil externe partagent la même réservation ; les
   * opérations métier existantes conservent leurs vérifications idempotentes.
   */
  async runDailyOnce(now: Date = new Date()): Promise<{
    nextWakeAt: Date;
    result?: MaintenanceResult;
  }> {
    const { due, next } = dailyMaintenanceWindow(now);
    const lease = new Date(now.getTime() + MaintenanceService.DAILY_LEASE_MS);
    const name = 'maintenance';
    const rows = await this.prisma.$queryRaw<{ name: string }[]>`
      INSERT INTO "AutomationJobState" ("name", "lastCompletedAt", "leaseUntil")
      VALUES (${name}, NULL, ${lease})
      ON CONFLICT ("name") DO UPDATE SET "leaseUntil" = EXCLUDED."leaseUntil"
      WHERE
        ("AutomationJobState"."lastCompletedAt" IS NULL
          OR "AutomationJobState"."lastCompletedAt" < ${due})
        AND ("AutomationJobState"."leaseUntil" IS NULL
          OR "AutomationJobState"."leaseUntil" <= ${now})
      RETURNING "name"
    `;
    if (!rows.length) {
      const current = await this.prisma.$queryRaw<
        { lastCompletedAt: Date | null; leaseUntil: Date | null }[]
      >`
        SELECT "lastCompletedAt", "leaseUntil" FROM "AutomationJobState"
        WHERE "name" = ${name}
      `;
      if (current[0]?.lastCompletedAt && current[0].lastCompletedAt >= due) {
        return { nextWakeAt: next };
      }
      return {
        nextWakeAt: new Date(
          Math.max(
            now.getTime() + 60_000,
            current[0]?.leaseUntil?.getTime() ?? 0,
          ),
        ),
      };
    }
    try {
      const result = await this.runOnce(now);
      if (!result.locked) {
        await this.prisma.$executeRaw`
          UPDATE "AutomationJobState" SET "leaseUntil" = NULL
          WHERE "name" = ${name} AND "leaseUntil" = ${lease}
        `;
        return { nextWakeAt: new Date(now.getTime() + 60_000) };
      }
      // Inscrit l'échéance réellement exécutée (et non l'heure de fin). Si
      // l'exécution chevauche 03:41, elle ne valide pas le nouveau jour.
      await this.prisma.$executeRaw`
        UPDATE "AutomationJobState"
        SET "lastCompletedAt" = ${due}, "leaseUntil" = NULL
        WHERE "name" = ${name} AND "leaseUntil" = ${lease}
      `;
      this.logger.log(
        'Maintenance quotidienne confirmée pour son échéance UTC.',
      );
      return { nextWakeAt: next, result };
    } catch (error) {
      await this.prisma.$executeRaw`
        UPDATE "AutomationJobState" SET "leaseUntil" = NULL
        WHERE "name" = ${name} AND "leaseUntil" = ${lease}
      `;
      throw error;
    }
  }

  /** Une exécution complète (toutes les purges) à l'instant `now`. */
  async runOnce(now: Date = new Date()): Promise<MaintenanceResult> {
    const started = Date.now();
    const cutoffs = maintenanceCutoffs(now);
    const result = await this.prisma.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<{ locked: boolean }[]>(
          Prisma.sql`SELECT pg_try_advisory_xact_lock(${MAINTENANCE_LOCK_KEY}::bigint) AS locked`,
        );
        if (!rows[0]?.locked) {
          return { locked: false, deleted: { ...EMPTY_COUNTS } };
        }
        const deleted: MaintenanceCounts = {
          passwordResetTokens: await this.deleteInBatches(
            tx,
            Prisma.sql`"PasswordResetToken"`,
            Prisma.sql`"expiresAt" < ${cutoffs.oneTimeTokensExpiredBefore}`,
          ),
          emailVerificationTokens: await this.deleteInBatches(
            tx,
            Prisma.sql`"EmailVerificationToken"`,
            Prisma.sql`"expiresAt" < ${cutoffs.emailLinksBefore}`,
          ),
          emailChangeTokens: await this.deleteInBatches(
            tx,
            Prisma.sql`"EmailChangeToken"`,
            Prisma.sql`"expiresAt" < ${cutoffs.emailLinksBefore}`,
          ),
          refreshTokens: await this.deleteInBatches(
            tx,
            Prisma.sql`"RefreshToken"`,
            Prisma.sql`("expiresAt" < ${cutoffs.refreshTokensBefore} OR "revokedAt" < ${cutoffs.refreshTokensBefore})`,
          ),
          notificationEvents: await this.deleteInBatches(
            tx,
            Prisma.sql`"NotificationEvent"`,
            Prisma.sql`"scheduledAt" < ${cutoffs.notificationEventsBefore}`,
          ),
          deviceTokens: await this.deleteInBatches(
            tx,
            Prisma.sql`"DeviceToken"`,
            Prisma.sql`"lastSeenAt" < ${cutoffs.deviceTokensBefore}`,
          ),
          // Une décision dont le recours est en attente n'est jamais purgée (DSA art. 20).
          communityModerationActions: await this.deleteInBatches(
            tx,
            Prisma.sql`"CommunityModerationAction"`,
            Prisma.sql`"createdAt" < ${cutoffs.moderationBefore} AND "appealStatus" <> 'PENDING'`,
          ),
          communityReports: await this.deleteInBatches(
            tx,
            Prisma.sql`"CommunityReport"`,
            Prisma.sql`"status" <> 'OPEN' AND "createdAt" < ${cutoffs.moderationBefore}`,
          ),
          communityUserReports: await this.deleteInBatches(
            tx,
            Prisma.sql`"CommunityUserReport"`,
            Prisma.sql`"status" <> 'OPEN' AND "createdAt" < ${cutoffs.moderationBefore}`,
          ),
          communityMessageReports: await this.deleteInBatches(
            tx,
            Prisma.sql`"CommunityMessageReport"`,
            Prisma.sql`"status" <> 'OPEN' AND "createdAt" < ${cutoffs.moderationBefore}`,
          ),
          communityConversations: await this.deleteInBatches(
            tx,
            Prisma.sql`"CommunityConversation"`,
            Prisma.sql`"lastMessageAt" < ${cutoffs.communityConversationsBefore}`,
          ),
          communityNotifications: await this.deleteInBatches(
            tx,
            Prisma.sql`"CommunityNotification"`,
            Prisma.sql`"updatedAt" < ${cutoffs.communityNotificationsBefore}`,
          ),
          communityMedia: this.communityMedia
            ? await this.communityMedia.purgeOrphans(now, tx)
            : 0,
          communityHandleHolds: await this.deleteInBatches(
            tx,
            Prisma.sql`"CommunityHandleHold"`,
            Prisma.sql`"expiresAt" < ${now}`,
          ),
          communityUploadAttempts: await this.deleteInBatches(
            tx,
            Prisma.sql`"CommunityUploadAttempt"`,
            Prisma.sql`"createdAt" < ${cutoffs.uploadAttemptsBefore}`,
          ),
          careShares: await this.deleteInBatches(
            tx,
            Prisma.sql`"CareShare"`,
            Prisma.sql`"endsAt" < ${cutoffs.careSharesBefore}`,
          ),
          vaccinationVisits: await this.deleteInBatches(
            tx,
            Prisma.sql`"VaccinationVisit"`,
            Prisma.sql`"expiresAt" < ${now}`,
            Prisma.sql`"animalId"`,
          ),
          quizRuns: await this.deleteInBatches(
            tx,
            Prisma.sql`"QuizRun"`,
            this.staleQuizRuns(cutoffs),
          ),
        };
        return { locked: true, deleted };
      },
      { maxWait: 10_000, timeout: 5 * 60 * 1000 },
    );
    // Envois d'e-mails hors transaction (pas de verrou tenu pendant les appels SMTP), seulement
    // par l'instance qui a obtenu le verrou.
    const retried =
      result.locked && this.communityModeration
        ? await this.communityModeration.retryNotifications(now)
        : { ...NO_RETRY };
    // Un échec ici ne masque pas la purge déjà faite : l'envoi reprend le lendemain.
    const lostNoticesAsked =
      result.locked && this.lostNotices
        ? await this.lostNotices.askStillLost(now).catch((error: unknown) => {
            this.logger.error(
              `Avis de recherche à confirmer : ${error instanceof Error ? error.message : 'erreur inconnue'}`,
            );
            return 0;
          })
        : 0;
    if (result.locked) {
      await this.communityMedia?.reconcile(
        new Date(now.getTime() - NOTIFICATION_RETRY_DAYS * DAY_MS),
      );
    }
    const operatorReminders =
      result.locked && this.communityAlerts
        ? await this.communityAlerts.remind(now)
        : 0;
    return {
      ...result,
      retried,
      lostNoticesAsked,
      operatorReminders,
      durationMs: Date.now() - started,
    };
  }

  /** Une partie terminée reste tant qu'aucune autre, encore classée, ne la dépasse. */
  private staleQuizRuns(cutoffs: MaintenanceCutoffs): Prisma.Sql {
    const ranked = `${RANKED_ID_PREFIX}%`;
    return Prisma.sql`
      ("completedAt" IS NULL AND "expiresAt" < ${cutoffs.quizOpenRunsBefore})
      OR ("completedAt" < ${cutoffs.quizRunsBefore} AND (
        "completedAt" <= ${cutoffs.quizRankingSince}
        OR "questionIds"[1] NOT LIKE ${ranked}
        OR EXISTS (
          SELECT 1 FROM "QuizRun" b
          WHERE b."userId" = "QuizRun"."userId"
            AND b."difficulty" = "QuizRun"."difficulty"
            AND b."questionIds"[1] LIKE ${ranked}
            AND b."completedAt" > ${cutoffs.quizRankingSince}
            AND (b."score" > "QuizRun"."score" OR (b."score" = "QuizRun"."score"
              AND (b."completedAt", b."id") < ("QuizRun"."completedAt", "QuizRun"."id")))
        )
      ))`;
  }

  /**
   * `DELETE … WHERE key IN (SELECT key … LIMIT n)` répété jusqu'à épuisement ou jusqu'à la borne
   * par exécution. La clé primaire vaut id sauf VaccinationVisit (animalId).
   * `table`, `where` et `key` sont des fragments construits dans ce fichier uniquement
   * (aucune entrée utilisateur) ; les dates sont passées en paramètres liés.
   */
  private async deleteInBatches(
    tx: Tx,
    table: Prisma.Sql,
    where: Prisma.Sql,
    key: Prisma.Sql = Prisma.sql`"id"`,
  ): Promise<number> {
    let total = 0;
    while (total < MAINTENANCE_MAX_PER_TABLE) {
      const limit = Math.min(
        MAINTENANCE_BATCH_SIZE,
        MAINTENANCE_MAX_PER_TABLE - total,
      );
      const count = await tx.$executeRaw(
        Prisma.sql`DELETE FROM ${table} WHERE ${key} IN (SELECT ${key} FROM ${table} WHERE ${where} LIMIT ${limit})`,
      );
      total += count;
      if (count < limit) break;
    }
    return total;
  }
}
