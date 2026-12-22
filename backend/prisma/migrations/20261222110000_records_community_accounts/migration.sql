-- Carnet, communauté, compte : ce qui manquait pour tenir un suivi complet.
--  * "Animal" : allergies, archivage (animal décédé ou confié) sans perdre son carnet ;
--  * "Medication" : heures de prise, fréquence en jours ou en mois, vermifuge et antiparasitaire ;
--  * "VetAppointment" : rappel quelques heures avant ; "BreedingRecord" : ponte, incubation, éclosion ;
--  * "SpeciesProfile"."searchText" et "SpeciesName" : recherche sans accents, noms sourcés par langue ;
--  * communauté : activité, signalement d'un membre, date de modification, suivi d'un signalement
--    conservé quand le contenu est supprimé ;
--  * "EmailChangeToken" : changement d'adresse confirmé par lien ;
--  * index manquants sur des clés étrangères et deux requêtes fréquentes.
-- Compatibilité N-1 : tables neuves, colonnes facultatives ou avec valeur par défaut, contraintes
-- seulement élargies. Limite connue en cas de retour arrière : l'API précédente lit une fréquence
-- « every_x_days » ou « every_x_months » comme quotidienne et enverrait un rappel par jour.
-- Verrous : les index portent sur des tables de quelques centaines de lignes en production.
BEGIN;

-- DropForeignKey
ALTER TABLE "CommunityReport" DROP CONSTRAINT "CommunityReport_commentId_fkey";

-- DropForeignKey
ALTER TABLE "CommunityReport" DROP CONSTRAINT "CommunityReport_postId_fkey";

-- AlterTable
ALTER TABLE "Animal" ADD COLUMN     "allergies" TEXT,
ADD COLUMN     "archiveReason" TEXT,
ADD COLUMN     "archivedAt" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "CommunityComment" ADD COLUMN     "editedAt" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "CommunityPost" ADD COLUMN     "editedAt" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "CommunityProfile" ADD COLUMN     "notifyPush" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "notifyReactions" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "notifyReplies" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "CommunityReport" ADD COLUMN     "targetId" TEXT,
ADD COLUMN     "targetType" "CommunityModerationTarget";

-- AlterTable
ALTER TABLE "Medication" ADD COLUMN     "intervalCount" INTEGER,
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'treatment',
ADD COLUMN     "times" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "SpeciesProfile" ADD COLUMN     "searchText" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "VetAppointment" ADD COLUMN     "reminderHours" INTEGER DEFAULT 2;

-- CreateTable
CREATE TABLE "EmailChangeToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "newEmail" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailChangeToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SpeciesName" (
    "speciesId" INTEGER NOT NULL,
    "locale" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,

    CONSTRAINT "SpeciesName_pkey" PRIMARY KEY ("speciesId","locale")
);

-- CreateTable
CREATE TABLE "CommunityNotification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "actorId" TEXT,
    "postId" TEXT,
    "commentId" TEXT,
    "count" INTEGER NOT NULL DEFAULT 1,
    "groupKey" TEXT NOT NULL,
    "readAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CommunityNotification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityUserReport" (
    "id" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "profileUserId" TEXT NOT NULL,
    "reason" "CommunityReason" NOT NULL,
    "details" TEXT,
    "status" "CommunityReportStatus" NOT NULL DEFAULT 'OPEN',
    "resolvedAt" TIMESTAMPTZ(3),
    "decisionId" TEXT,
    "notifiedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityUserReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmailChangeToken_tokenHash_key" ON "EmailChangeToken"("tokenHash");

-- CreateIndex
CREATE INDEX "EmailChangeToken_userId_idx" ON "EmailChangeToken"("userId");

-- CreateIndex
CREATE INDEX "EmailChangeToken_expiresAt_idx" ON "EmailChangeToken"("expiresAt");

-- CreateIndex
CREATE INDEX "SpeciesName_locale_name_idx" ON "SpeciesName"("locale", "name");

-- CreateIndex
CREATE INDEX "CommunityNotification_userId_readAt_updatedAt_idx" ON "CommunityNotification"("userId", "readAt", "updatedAt");

-- CreateIndex
CREATE INDEX "CommunityNotification_actorId_idx" ON "CommunityNotification"("actorId");

-- CreateIndex
CREATE INDEX "CommunityNotification_postId_idx" ON "CommunityNotification"("postId");

-- CreateIndex
CREATE INDEX "CommunityNotification_commentId_idx" ON "CommunityNotification"("commentId");

-- CreateIndex
CREATE INDEX "CommunityNotification_updatedAt_idx" ON "CommunityNotification"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CommunityNotification_userId_groupKey_key" ON "CommunityNotification"("userId", "groupKey");

-- CreateIndex
CREATE INDEX "CommunityUserReport_status_createdAt_idx" ON "CommunityUserReport"("status", "createdAt");

-- CreateIndex
CREATE INDEX "CommunityUserReport_profileUserId_status_idx" ON "CommunityUserReport"("profileUserId", "status");

-- CreateIndex
CREATE INDEX "CommunityUserReport_decisionId_idx" ON "CommunityUserReport"("decisionId");

-- CreateIndex
CREATE UNIQUE INDEX "CommunityUserReport_reporterId_profileUserId_key" ON "CommunityUserReport"("reporterId", "profileUserId");

-- CreateIndex
CREATE INDEX "CommunityModerationAction_operatorId_idx" ON "CommunityModerationAction"("operatorId");

-- CreateIndex
CREATE INDEX "NotificationEvent_animalId_idx" ON "NotificationEvent"("animalId");

-- CreateIndex
CREATE INDEX "SpeciesProfile_searchText_trgm_idx" ON "SpeciesProfile" USING GIN ("searchText" gin_trgm_ops);

-- AddForeignKey
ALTER TABLE "CommunityReport" ADD CONSTRAINT "CommunityReport_postId_fkey" FOREIGN KEY ("postId") REFERENCES "CommunityPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityReport" ADD CONSTRAINT "CommunityReport_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "CommunityComment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailChangeToken" ADD CONSTRAINT "EmailChangeToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpeciesName" ADD CONSTRAINT "SpeciesName_speciesId_fkey" FOREIGN KEY ("speciesId") REFERENCES "SpeciesProfile"("speciesId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityNotification" ADD CONSTRAINT "CommunityNotification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityNotification" ADD CONSTRAINT "CommunityNotification_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityNotification" ADD CONSTRAINT "CommunityNotification_postId_fkey" FOREIGN KEY ("postId") REFERENCES "CommunityPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityNotification" ADD CONSTRAINT "CommunityNotification_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "CommunityComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityUserReport" ADD CONSTRAINT "CommunityUserReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityUserReport" ADD CONSTRAINT "CommunityUserReport_profileUserId_fkey" FOREIGN KEY ("profileUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityUserReport" ADD CONSTRAINT "CommunityUserReport_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "CommunityModerationAction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CHECK (Prisma ne les décrit pas)
ALTER TABLE "Animal"
  ADD CONSTRAINT "Animal_allergies_check" CHECK ("allergies" IS NULL OR char_length("allergies") <= 500),
  ADD CONSTRAINT "Animal_archiveReason_check" CHECK ("archiveReason" IS NULL OR "archiveReason" IN ('deceased', 'rehomed', 'other'));

ALTER TABLE "Medication"
  DROP CONSTRAINT "Medication_frequency_check",
  ADD CONSTRAINT "Medication_frequency_check" CHECK ("frequency" IN ('daily', 'every_x_hours', 'weekly', 'every_x_days', 'every_x_months')),
  ADD CONSTRAINT "Medication_intervalCount_check" CHECK ("intervalCount" IS NULL OR "intervalCount" BETWEEN 1 AND 365),
  ADD CONSTRAINT "Medication_interval_required_check" CHECK ("frequency" NOT IN ('every_x_days', 'every_x_months') OR "intervalCount" IS NOT NULL),
  ADD CONSTRAINT "Medication_kind_check" CHECK ("kind" IN ('treatment', 'dewormer', 'antiparasitic', 'supplement')),
  ADD CONSTRAINT "Medication_times_check" CHECK ("times" IS NULL OR cardinality("times") <= 12);

ALTER TABLE "VetAppointment"
  ADD CONSTRAINT "VetAppointment_reminderHours_check" CHECK ("reminderHours" IS NULL OR "reminderHours" BETWEEN 1 AND 24);

ALTER TABLE "BreedingRecord"
  DROP CONSTRAINT "BreedingRecord_eventType_check",
  ADD CONSTRAINT "BreedingRecord_eventType_check" CHECK ("eventType" IN ('heat', 'mating', 'pregnancy', 'birth', 'weaning', 'laying', 'incubation', 'hatching'));

ALTER TABLE "EmailChangeToken"
  ADD CONSTRAINT "EmailChangeToken_newEmail_check" CHECK ("newEmail" = lower(btrim("newEmail")) AND char_length("newEmail") BETWEEN 3 AND 320);

ALTER TABLE "SpeciesName"
  ADD CONSTRAINT "SpeciesName_values_check" CHECK ("locale" IN ('en', 'es', 'de', 'it', 'pt') AND char_length(btrim("name")) BETWEEN 1 AND 120 AND "sourceUrl" LIKE 'https://%');

-- Un signalement vise un contenu au plus : plus aucun quand ce contenu a été supprimé.
ALTER TABLE "CommunityReport"
  DROP CONSTRAINT "CommunityReport_target_check",
  ADD CONSTRAINT "CommunityReport_target_check" CHECK (num_nonnulls("postId", "commentId") <= 1);

ALTER TABLE "CommunityNotification"
  ADD CONSTRAINT "CommunityNotification_values_check" CHECK ("kind" IN ('comment', 'reply', 'like', 'helpful', 'moderation') AND "count" >= 1 AND char_length("groupKey") BETWEEN 1 AND 120);

ALTER TABLE "CommunityUserReport"
  ADD CONSTRAINT "CommunityUserReport_values_check" CHECK ("reporterId" <> "profileUserId" AND ("details" IS NULL OR char_length("details") <= 500));

-- Reprise : les signalements existants gardent la trace de leur cible.
UPDATE "CommunityReport" SET "targetType" = 'POST', "targetId" = "postId" WHERE "postId" IS NOT NULL AND "targetId" IS NULL;
UPDATE "CommunityReport" SET "targetType" = 'COMMENT', "targetId" = "commentId" WHERE "commentId" IS NOT NULL AND "targetId" IS NULL;

-- Index partiels (absents de schema.prisma, que Prisma ne sait pas décrire)
CREATE INDEX "NotificationEvent_snoozedUntil_partial_idx" ON "NotificationEvent" ("snoozedUntil") WHERE "snoozedUntil" IS NOT NULL;
CREATE INDEX "QuizRun_leaderboard_partial_idx" ON "QuizRun" ("category", "difficulty", "score" DESC, "completedAt") WHERE "completedAt" IS NOT NULL;

COMMIT;
