-- Carnet numérique : ajout compatible N-1, aucun changement des anciennes entrées.
ALTER TABLE "Vaccination" ADD COLUMN "barcode" TEXT, ADD COLUMN "labelPhoto" TEXT,
ADD COLUMN "visitSubmittedAt" TIMESTAMPTZ(3);
CREATE TABLE "VaccinationVisit" (
  "animalId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "VaccinationVisit_pkey" PRIMARY KEY ("animalId")
);
CREATE UNIQUE INDEX "VaccinationVisit_tokenHash_key" ON "VaccinationVisit"("tokenHash");
ALTER TABLE "VaccinationVisit" ADD CONSTRAINT "VaccinationVisit_animalId_fkey"
FOREIGN KEY ("animalId") REFERENCES "Animal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "VaccinationVisit_expiresAt_idx" ON "VaccinationVisit"("expiresAt");
