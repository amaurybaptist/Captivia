-- Communauté : réseau social complet.
--  * "CommunityFollow", "CommunityTopicFollow" : membres et thèmes (espèces) suivis, fil « Abonnements » ;
--  * "CommunityPost"."speciesId" : thème d'une publication ; "CommunitySavedPost" : publications enregistrées ;
--  * "CommunityProfile" : présentation, préférences d'activité, qui peut écrire ; "CommunityShownAnimal" :
--    animaux montrés sur le profil public ;
--  * "CommunityConversation", "CommunityConversationMember", "CommunityMessage" : messages privés ;
--    "CommunityMessageReport" : message signalé, copié avec quelques messages qui le précèdent ;
--  * recherche : index trigrammes sur le pseudo et le texte des publications.
-- Compatibilité N-1 : tables neuves, colonnes facultatives ou avec valeur par défaut, contrainte et
-- énumération seulement élargies. Limite connue en cas de retour arrière : l'API précédente ne sait pas
-- lire une décision de modération sur une présentation ou un message privé.
-- Verrous : les index portent sur des tables de quelques centaines de lignes au plus (volet fermé).
BEGIN;

-- CreateEnum
CREATE TYPE "CommunityMessagePolicy" AS ENUM ('EVERYONE', 'FOLLOWING', 'NOBODY');

-- AlterEnum
ALTER TYPE "CommunityModerationTarget" ADD VALUE 'BIO';
ALTER TYPE "CommunityModerationTarget" ADD VALUE 'MESSAGE';

-- AlterTable
ALTER TABLE "CommunityProfile" ADD COLUMN     "bio" TEXT,
ADD COLUMN     "messagePolicy" "CommunityMessagePolicy" NOT NULL DEFAULT 'EVERYONE',
ADD COLUMN     "notifyFollows" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "notifyMentions" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "notifyMessages" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "CommunityPost" ADD COLUMN     "speciesId" INTEGER;

-- CreateTable
CREATE TABLE "CommunityFollow" (
    "id" TEXT NOT NULL,
    "followerId" TEXT NOT NULL,
    "followedId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityFollow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityTopicFollow" (
    "userId" TEXT NOT NULL,
    "speciesId" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityTopicFollow_pkey" PRIMARY KEY ("userId","speciesId")
);

-- CreateTable
CREATE TABLE "CommunitySavedPost" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunitySavedPost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityShownAnimal" (
    "animalId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CommunityShownAnimal_pkey" PRIMARY KEY ("animalId")
);

-- CreateTable
CREATE TABLE "CommunityConversation" (
    "id" TEXT NOT NULL,
    "pairKey" TEXT NOT NULL,
    "requesterId" TEXT,
    "acceptedAt" TIMESTAMPTZ(3),
    "lastMessageAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityConversationMember" (
    "conversationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lastReadAt" TIMESTAMPTZ(3),
    "clearedAt" TIMESTAMPTZ(3),

    CONSTRAINT "CommunityConversationMember_pkey" PRIMARY KEY ("conversationId","userId")
);

-- CreateTable
CREATE TABLE "CommunityMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "clientKey" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityMessageReport" (
    "id" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "senderId" TEXT,
    "messageId" TEXT,
    "body" TEXT NOT NULL,
    "sentAt" TIMESTAMPTZ(3) NOT NULL,
    "context" JSONB NOT NULL DEFAULT '[]',
    "reason" "CommunityReason" NOT NULL,
    "details" TEXT,
    "status" "CommunityReportStatus" NOT NULL DEFAULT 'OPEN',
    "resolvedAt" TIMESTAMPTZ(3),
    "decisionId" TEXT,
    "notifiedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityMessageReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CommunityFollow_followerId_createdAt_idx" ON "CommunityFollow"("followerId", "createdAt");

-- CreateIndex
CREATE INDEX "CommunityFollow_followedId_createdAt_idx" ON "CommunityFollow"("followedId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CommunityFollow_followerId_followedId_key" ON "CommunityFollow"("followerId", "followedId");

-- CreateIndex
CREATE INDEX "CommunityTopicFollow_speciesId_idx" ON "CommunityTopicFollow"("speciesId");

-- CreateIndex
CREATE INDEX "CommunitySavedPost_userId_createdAt_idx" ON "CommunitySavedPost"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "CommunitySavedPost_postId_idx" ON "CommunitySavedPost"("postId");

-- CreateIndex
CREATE UNIQUE INDEX "CommunitySavedPost_userId_postId_key" ON "CommunitySavedPost"("userId", "postId");

-- CreateIndex
CREATE INDEX "CommunityShownAnimal_userId_position_idx" ON "CommunityShownAnimal"("userId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "CommunityConversation_pairKey_key" ON "CommunityConversation"("pairKey");

-- CreateIndex
CREATE INDEX "CommunityConversation_lastMessageAt_idx" ON "CommunityConversation"("lastMessageAt");

-- CreateIndex
CREATE INDEX "CommunityConversation_requesterId_idx" ON "CommunityConversation"("requesterId");

-- CreateIndex
CREATE INDEX "CommunityConversationMember_userId_idx" ON "CommunityConversationMember"("userId");

-- CreateIndex
CREATE INDEX "CommunityMessage_conversationId_createdAt_id_idx" ON "CommunityMessage"("conversationId", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CommunityMessage_senderId_clientKey_key" ON "CommunityMessage"("senderId", "clientKey");

-- CreateIndex
CREATE INDEX "CommunityMessageReport_status_createdAt_idx" ON "CommunityMessageReport"("status", "createdAt");

-- CreateIndex
CREATE INDEX "CommunityMessageReport_reporterId_createdAt_idx" ON "CommunityMessageReport"("reporterId", "createdAt");

-- CreateIndex
CREATE INDEX "CommunityMessageReport_senderId_idx" ON "CommunityMessageReport"("senderId");

-- CreateIndex
CREATE INDEX "CommunityMessageReport_messageId_idx" ON "CommunityMessageReport"("messageId");

-- CreateIndex
CREATE INDEX "CommunityMessageReport_decisionId_idx" ON "CommunityMessageReport"("decisionId");

-- CreateIndex
CREATE UNIQUE INDEX "CommunityMessageReport_reporterId_messageId_key" ON "CommunityMessageReport"("reporterId", "messageId");

-- CreateIndex
CREATE INDEX "CommunityProfile_handleKey_trgm_idx" ON "CommunityProfile" USING GIN ("handleKey" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "CommunityPost_speciesId_status_createdAt_idx" ON "CommunityPost"("speciesId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "CommunityPost_body_trgm_idx" ON "CommunityPost" USING GIN ("body" gin_trgm_ops);

-- AddForeignKey
ALTER TABLE "CommunityPost" ADD CONSTRAINT "CommunityPost_speciesId_fkey" FOREIGN KEY ("speciesId") REFERENCES "SpeciesProfile"("speciesId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityFollow" ADD CONSTRAINT "CommunityFollow_followerId_fkey" FOREIGN KEY ("followerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityFollow" ADD CONSTRAINT "CommunityFollow_followedId_fkey" FOREIGN KEY ("followedId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityTopicFollow" ADD CONSTRAINT "CommunityTopicFollow_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityTopicFollow" ADD CONSTRAINT "CommunityTopicFollow_speciesId_fkey" FOREIGN KEY ("speciesId") REFERENCES "SpeciesProfile"("speciesId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunitySavedPost" ADD CONSTRAINT "CommunitySavedPost_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunitySavedPost" ADD CONSTRAINT "CommunitySavedPost_postId_fkey" FOREIGN KEY ("postId") REFERENCES "CommunityPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityShownAnimal" ADD CONSTRAINT "CommunityShownAnimal_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "Animal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityShownAnimal" ADD CONSTRAINT "CommunityShownAnimal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityConversation" ADD CONSTRAINT "CommunityConversation_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityConversationMember" ADD CONSTRAINT "CommunityConversationMember_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "CommunityConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityConversationMember" ADD CONSTRAINT "CommunityConversationMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityMessage" ADD CONSTRAINT "CommunityMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "CommunityConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityMessage" ADD CONSTRAINT "CommunityMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityMessageReport" ADD CONSTRAINT "CommunityMessageReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityMessageReport" ADD CONSTRAINT "CommunityMessageReport_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityMessageReport" ADD CONSTRAINT "CommunityMessageReport_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "CommunityMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityMessageReport" ADD CONSTRAINT "CommunityMessageReport_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "CommunityModerationAction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Thème des publications existantes : l'espèce de l'animal montré.
UPDATE "CommunityPost" p SET "speciesId" = a."speciesId"
FROM "Animal" a WHERE a."id" = p."animalId" AND p."speciesId" IS NULL;

-- CHECK (Prisma ne les décrit pas)
ALTER TABLE "CommunityProfile"
  ADD CONSTRAINT "CommunityProfile_bio_check" CHECK ("bio" IS NULL OR char_length("bio") BETWEEN 1 AND 160);

ALTER TABLE "CommunityNotification" DROP CONSTRAINT "CommunityNotification_values_check";
ALTER TABLE "CommunityNotification"
  ADD CONSTRAINT "CommunityNotification_values_check" CHECK ("kind" IN ('comment', 'reply', 'like', 'helpful', 'moderation', 'follow', 'mention') AND "count" >= 1 AND char_length("groupKey") BETWEEN 1 AND 120);

ALTER TABLE "CommunityFollow"
  ADD CONSTRAINT "CommunityFollow_self_check" CHECK ("followerId" <> "followedId");

ALTER TABLE "CommunityMessage"
  ADD CONSTRAINT "CommunityMessage_values_check" CHECK (char_length("body") BETWEEN 1 AND 1000 AND char_length("clientKey") BETWEEN 1 AND 64);

ALTER TABLE "CommunityMessageReport"
  ADD CONSTRAINT "CommunityMessageReport_values_check" CHECK ("reporterId" <> "senderId" AND char_length("body") BETWEEN 1 AND 1000 AND ("details" IS NULL OR char_length("details") <= 500) AND jsonb_typeof("context") = 'array');

COMMIT;
