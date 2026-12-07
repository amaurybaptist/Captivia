-- Synchronisation : aligner les index de livraison avec le schéma conservé de main.
-- Ajout uniquement ; compatible avec les versions précédentes de l'API.
CREATE INDEX IF NOT EXISTS "NotificationDelivery_nextAttemptAt_idx"
ON "NotificationDelivery"("nextAttemptAt");
CREATE INDEX IF NOT EXISTS "NotificationDelivery_leaseUntil_idx"
ON "NotificationDelivery"("leaseUntil");
