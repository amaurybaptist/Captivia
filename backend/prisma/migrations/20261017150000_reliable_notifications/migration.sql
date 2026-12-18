ALTER TABLE "NotificationPreference" ADD COLUMN "timeZone" TEXT NOT NULL DEFAULT 'Europe/Brussels';
ALTER TABLE "NotificationEvent" ADD COLUMN "occurrenceKey" TEXT,
  ADD COLUMN "snoozedUntil" TIMESTAMPTZ(3),
  ADD COLUMN "deliveryVersion" INTEGER NOT NULL DEFAULT 0;
-- La production issue de Quentin stocke déjà les instants en UTC.
-- Conserver les horaires, les statuts et chaque rappel existant, sans dédoublonnage.
UPDATE "NotificationPreference" AS p SET "timeZone" = u."timezone"
FROM "User" AS u WHERE p."userId" = u."id";
UPDATE "NotificationEvent" SET "occurrenceKey" = "userId" || ':' ||
  COALESCE("sourceKey", 'event:' || "id") || ':' ||
  to_char("scheduledAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
CREATE UNIQUE INDEX "NotificationEvent_occurrenceKey_key" ON "NotificationEvent"("occurrenceKey");
CREATE TABLE "NotificationDelivery" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "channel" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 0,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "leaseUntil" TIMESTAMPTZ(3),
  "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sentAt" TIMESTAMPTZ(3),
  CONSTRAINT "NotificationDelivery_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "NotificationDelivery_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "NotificationEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "NotificationDelivery_eventId_channel_version_key" ON "NotificationDelivery"("eventId", "channel", "version");
ALTER TABLE "NotificationEvent" DROP CONSTRAINT "NotificationEvent_status_check";
ALTER TABLE "NotificationEvent" ADD CONSTRAINT "NotificationEvent_status_check"
  CHECK (status IN ('pending', 'done', 'skipped', 'dismissed', 'obsolete'));
