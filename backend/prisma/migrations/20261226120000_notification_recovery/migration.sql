-- Additif, compatible N-1 : reprise et boîte de sortie privée, sans données cliniques.
ALTER TABLE "NotificationEvent" ADD COLUMN "dispatchLeaseUntil" TIMESTAMPTZ(3);
CREATE INDEX "NotificationEvent_dispatchLeaseUntil_idx" ON "NotificationEvent"("dispatchLeaseUntil");
CREATE TABLE "ClinicalVisitNotice" (
  "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "animalId" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "leaseUntil" TIMESTAMPTZ(3),
  CONSTRAINT "ClinicalVisitNotice_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ClinicalVisitNotice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ClinicalVisitNotice_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "Animal"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ClinicalVisitNotice_nextAttemptAt_idx" ON "ClinicalVisitNotice"("nextAttemptAt");
CREATE INDEX "ClinicalVisitNotice_leaseUntil_idx" ON "ClinicalVisitNotice"("leaseUntil");
CREATE INDEX "ClinicalVisitNotice_createdAt_idx" ON "ClinicalVisitNotice"("createdAt");
CREATE INDEX "ClinicalVisitNotice_userId_idx" ON "ClinicalVisitNotice"("userId");
CREATE INDEX "ClinicalVisitNotice_animalId_idx" ON "ClinicalVisitNotice"("animalId");
CREATE TABLE "ClinicalVisitDelivery" (
  "id" TEXT NOT NULL, "noticeId" TEXT NOT NULL, "channel" TEXT NOT NULL, "sentAt" TIMESTAMPTZ(3),
  CONSTRAINT "ClinicalVisitDelivery_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ClinicalVisitDelivery_noticeId_fkey" FOREIGN KEY ("noticeId") REFERENCES "ClinicalVisitNotice"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ClinicalVisitDelivery_noticeId_channel_key" ON "ClinicalVisitDelivery"("noticeId", "channel");
CREATE TABLE "AutomationJobState" (
  "name" TEXT NOT NULL, "lastCompletedAt" TIMESTAMPTZ(3), "leaseUntil" TIMESTAMPTZ(3),
  CONSTRAINT "AutomationJobState_pkey" PRIMARY KEY ("name")
);
