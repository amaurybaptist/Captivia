-- Identité professionnelle contrôlée, extension additive et compatible N-1.
ALTER TABLE "Vaccination" ADD COLUMN "professionalVerifiedAt" TIMESTAMPTZ(3),
ADD COLUMN "professionalNumber" TEXT, ADD COLUMN "professionalCountry" TEXT;
CREATE TABLE "VerifiedVeterinarian" (
  "id" TEXT NOT NULL, "email" TEXT NOT NULL, "fullName" TEXT NOT NULL,
  "country" TEXT NOT NULL, "registrationNumber" TEXT NOT NULL,
  "registryReference" TEXT NOT NULL, "verifiedBy" TEXT NOT NULL,
  "verifiedAt" TIMESTAMPTZ(3) NOT NULL, "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "revokedAt" TIMESTAMPTZ(3), "lastCodeSentAt" TIMESTAMPTZ(3), "lastUsedAt" TIMESTAMPTZ(3),
  CONSTRAINT "VerifiedVeterinarian_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "VerifiedVeterinarian_email_key" ON "VerifiedVeterinarian"("email");
CREATE UNIQUE INDEX "VerifiedVeterinarian_country_registrationNumber_key" ON "VerifiedVeterinarian"("country", "registrationNumber");
ALTER TABLE "VaccinationVisit" ADD COLUMN "professionalId" TEXT,
ADD COLUMN "challengeHash" TEXT, ADD COLUMN "challengeExpiresAt" TIMESTAMPTZ(3),
ADD COLUMN "challengeSentAt" TIMESTAMPTZ(3), ADD COLUMN "challengeAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "VaccinationVisit" ADD CONSTRAINT "VaccinationVisit_professionalId_fkey"
FOREIGN KEY ("professionalId") REFERENCES "VerifiedVeterinarian"("id") ON DELETE SET NULL ON UPDATE CASCADE;
