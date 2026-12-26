-- Consultation clinique : provenance privée des actes, colonnes facultatives compatibles N-1.
-- Extension de la liste des types sans réécriture des entrées historiques.
ALTER TABLE "AnimalHealthRecord" ADD COLUMN "visitSubmittedAt" TIMESTAMPTZ(3), ADD COLUMN "professionalVerifiedAt" TIMESTAMPTZ(3), ADD COLUMN "professionalNumber" TEXT, ADD COLUMN "professionalCountry" TEXT, ADD COLUMN "professionalName" TEXT;
ALTER TABLE "Medication" ADD COLUMN "visitSubmittedAt" TIMESTAMPTZ(3), ADD COLUMN "professionalVerifiedAt" TIMESTAMPTZ(3), ADD COLUMN "professionalNumber" TEXT, ADD COLUMN "professionalCountry" TEXT, ADD COLUMN "professionalName" TEXT;
ALTER TABLE "VetAppointment" ADD COLUMN "visitSubmittedAt" TIMESTAMPTZ(3), ADD COLUMN "professionalVerifiedAt" TIMESTAMPTZ(3), ADD COLUMN "professionalNumber" TEXT, ADD COLUMN "professionalCountry" TEXT, ADD COLUMN "professionalName" TEXT;
ALTER TABLE "AnimalMeasurement" ADD COLUMN "visitSubmittedAt" TIMESTAMPTZ(3), ADD COLUMN "professionalVerifiedAt" TIMESTAMPTZ(3), ADD COLUMN "professionalNumber" TEXT, ADD COLUMN "professionalCountry" TEXT, ADD COLUMN "professionalName" TEXT;
ALTER TABLE "AnimalHealthRecord" DROP CONSTRAINT "AnimalHealthRecord_type_check";
ALTER TABLE "AnimalHealthRecord" ADD CONSTRAINT "AnimalHealthRecord_type_check" CHECK ("type" IN ('vaccine', 'surgery', 'specific_food', 'medical_history', 'analysis', 'document'));
