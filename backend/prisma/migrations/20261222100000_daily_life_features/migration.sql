-- Vie quotidienne : relevés d'habitat, dépenses, lien de garde, identité et avis de recherche.
-- Pourquoi : suivre l'eau d'un aquarium ou l'air d'un terrarium, noter ce que coûte un animal,
-- confier les soins à un proche le temps d'une absence, retrouver un animal perdu.
-- Compatibilité N-1 : uniquement des tables neuves et des colonnes facultatives sur "Animal" ;
-- l'API précédente les ignore. Rien n'est supprimé, renommé ni réécrit.
BEGIN;

-- AlterTable
ALTER TABLE "Animal" ADD COLUMN     "distinctiveMarks" TEXT,
ADD COLUMN     "identificationNumber" TEXT,
ADD COLUMN     "identificationType" TEXT,
ADD COLUMN     "lostContact" TEXT,
ADD COLUMN     "lostMessage" TEXT,
ADD COLUMN     "lostPlace" TEXT,
ADD COLUMN     "lostSince" TIMESTAMPTZ(3),
ADD COLUMN     "sterilized" BOOLEAN;

-- CreateTable
CREATE TABLE "EnvironmentReading" (
    "id" TEXT NOT NULL,
    "animalId" TEXT NOT NULL,
    "takenAt" TIMESTAMPTZ(3) NOT NULL,
    "temperatureC" DOUBLE PRECISION,
    "hotspotC" DOUBLE PRECISION,
    "humidity" DOUBLE PRECISION,
    "ph" DOUBLE PRECISION,
    "ammonia" DOUBLE PRECISION,
    "nitrite" DOUBLE PRECISION,
    "nitrate" DOUBLE PRECISION,
    "gh" DOUBLE PRECISION,
    "kh" DOUBLE PRECISION,
    "salinity" DOUBLE PRECISION,
    "waterChangePercent" INTEGER,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "EnvironmentReading_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "animalId" TEXT,
    "category" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "spentAt" TIMESTAMPTZ(3) NOT NULL,
    "label" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CareShare" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "instructions" TEXT,
    "contactName" TEXT,
    "contactPhone" TEXT,
    "vetName" TEXT,
    "vetPhone" TEXT,
    "canCheck" BOOLEAN NOT NULL DEFAULT true,
    "revokedAt" TIMESTAMPTZ(3),
    "lastViewedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CareShare_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CareShareAnimal" (
    "shareId" TEXT NOT NULL,
    "animalId" TEXT NOT NULL,

    CONSTRAINT "CareShareAnimal_pkey" PRIMARY KEY ("shareId","animalId")
);

-- CreateTable
CREATE TABLE "CareShareEntry" (
    "id" TEXT NOT NULL,
    "shareId" TEXT NOT NULL,
    "animalId" TEXT,
    "kind" TEXT NOT NULL,
    "sourceKey" TEXT,
    "scheduledAt" TIMESTAMPTZ(3),
    "note" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CareShareEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EnvironmentReading_animalId_takenAt_idx" ON "EnvironmentReading"("animalId", "takenAt");

-- CreateIndex
CREATE INDEX "Expense_userId_spentAt_idx" ON "Expense"("userId", "spentAt");

-- CreateIndex
CREATE INDEX "Expense_animalId_idx" ON "Expense"("animalId");

-- CreateIndex
CREATE UNIQUE INDEX "CareShare_tokenHash_key" ON "CareShare"("tokenHash");

-- CreateIndex
CREATE INDEX "CareShare_userId_endsAt_idx" ON "CareShare"("userId", "endsAt");

-- CreateIndex
CREATE INDEX "CareShare_endsAt_idx" ON "CareShare"("endsAt");

-- CreateIndex
CREATE INDEX "CareShareAnimal_animalId_idx" ON "CareShareAnimal"("animalId");

-- CreateIndex
CREATE INDEX "CareShareEntry_shareId_createdAt_idx" ON "CareShareEntry"("shareId", "createdAt");

-- CreateIndex
CREATE INDEX "CareShareEntry_animalId_idx" ON "CareShareEntry"("animalId");

-- CreateIndex
CREATE UNIQUE INDEX "CareShareEntry_shareId_sourceKey_scheduledAt_key" ON "CareShareEntry"("shareId", "sourceKey", "scheduledAt");

-- AddForeignKey
ALTER TABLE "EnvironmentReading" ADD CONSTRAINT "EnvironmentReading_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "Animal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "Animal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CareShare" ADD CONSTRAINT "CareShare_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CareShareAnimal" ADD CONSTRAINT "CareShareAnimal_shareId_fkey" FOREIGN KEY ("shareId") REFERENCES "CareShare"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CareShareAnimal" ADD CONSTRAINT "CareShareAnimal_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "Animal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CareShareEntry" ADD CONSTRAINT "CareShareEntry_shareId_fkey" FOREIGN KEY ("shareId") REFERENCES "CareShare"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CareShareEntry" ADD CONSTRAINT "CareShareEntry_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "Animal"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Contraintes de valeurs : dernière barrière, les DTO de l'API valident en amont.
ALTER TABLE "Animal"
  ADD CONSTRAINT "Animal_identificationType_check" CHECK ("identificationType" IS NULL OR "identificationType" IN ('microchip', 'tattoo', 'ring', 'other')),
  ADD CONSTRAINT "Animal_identificationNumber_check" CHECK ("identificationNumber" IS NULL OR char_length("identificationNumber") <= 64),
  ADD CONSTRAINT "Animal_distinctiveMarks_check" CHECK ("distinctiveMarks" IS NULL OR char_length("distinctiveMarks") <= 500),
  ADD CONSTRAINT "Animal_lostPlace_check" CHECK ("lostPlace" IS NULL OR char_length("lostPlace") <= 200),
  ADD CONSTRAINT "Animal_lostMessage_check" CHECK ("lostMessage" IS NULL OR char_length("lostMessage") <= 500),
  ADD CONSTRAINT "Animal_lostContact_check" CHECK ("lostContact" IS NULL OR char_length("lostContact") <= 120);

ALTER TABLE "EnvironmentReading"
  ADD CONSTRAINT "EnvironmentReading_values_check" CHECK (num_nonnulls("temperatureC", "hotspotC", "humidity", "ph", "ammonia", "nitrite", "nitrate", "gh", "kh", "salinity", "waterChangePercent") > 0),
  ADD CONSTRAINT "EnvironmentReading_temperatureC_check" CHECK ("temperatureC" IS NULL OR "temperatureC" BETWEEN -20 AND 80),
  ADD CONSTRAINT "EnvironmentReading_hotspotC_check" CHECK ("hotspotC" IS NULL OR "hotspotC" BETWEEN -20 AND 100),
  ADD CONSTRAINT "EnvironmentReading_humidity_check" CHECK ("humidity" IS NULL OR "humidity" BETWEEN 0 AND 100),
  ADD CONSTRAINT "EnvironmentReading_ph_check" CHECK ("ph" IS NULL OR "ph" BETWEEN 0 AND 14),
  ADD CONSTRAINT "EnvironmentReading_ammonia_check" CHECK ("ammonia" IS NULL OR "ammonia" BETWEEN 0 AND 100),
  ADD CONSTRAINT "EnvironmentReading_nitrite_check" CHECK ("nitrite" IS NULL OR "nitrite" BETWEEN 0 AND 100),
  ADD CONSTRAINT "EnvironmentReading_nitrate_check" CHECK ("nitrate" IS NULL OR "nitrate" BETWEEN 0 AND 1000),
  ADD CONSTRAINT "EnvironmentReading_gh_check" CHECK ("gh" IS NULL OR "gh" BETWEEN 0 AND 100),
  ADD CONSTRAINT "EnvironmentReading_kh_check" CHECK ("kh" IS NULL OR "kh" BETWEEN 0 AND 100),
  ADD CONSTRAINT "EnvironmentReading_salinity_check" CHECK ("salinity" IS NULL OR "salinity" BETWEEN 0.9 AND 1.1),
  ADD CONSTRAINT "EnvironmentReading_waterChangePercent_check" CHECK ("waterChangePercent" IS NULL OR "waterChangePercent" BETWEEN 1 AND 100),
  ADD CONSTRAINT "EnvironmentReading_notes_check" CHECK ("notes" IS NULL OR char_length("notes") <= 500);

ALTER TABLE "Expense"
  ADD CONSTRAINT "Expense_category_check" CHECK ("category" IN ('food', 'vet', 'medication', 'equipment', 'grooming', 'insurance', 'boarding', 'other')),
  ADD CONSTRAINT "Expense_amountCents_check" CHECK ("amountCents" BETWEEN 1 AND 100000000),
  ADD CONSTRAINT "Expense_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "Expense_label_check" CHECK ("label" IS NULL OR char_length("label") <= 120);

ALTER TABLE "CareShare"
  ADD CONSTRAINT "CareShare_label_check" CHECK (char_length("label") BETWEEN 1 AND 80),
  ADD CONSTRAINT "CareShare_period_check" CHECK ("endsAt" > "startsAt" AND "endsAt" <= "startsAt" + INTERVAL '61 days'),
  ADD CONSTRAINT "CareShare_instructions_check" CHECK ("instructions" IS NULL OR char_length("instructions") <= 3000),
  ADD CONSTRAINT "CareShare_contactName_check" CHECK ("contactName" IS NULL OR char_length("contactName") <= 80),
  ADD CONSTRAINT "CareShare_contactPhone_check" CHECK ("contactPhone" IS NULL OR char_length("contactPhone") <= 40),
  ADD CONSTRAINT "CareShare_vetName_check" CHECK ("vetName" IS NULL OR char_length("vetName") <= 80),
  ADD CONSTRAINT "CareShare_vetPhone_check" CHECK ("vetPhone" IS NULL OR char_length("vetPhone") <= 40);

ALTER TABLE "CareShareEntry"
  ADD CONSTRAINT "CareShareEntry_kind_check" CHECK (
    ("kind" = 'check' AND "sourceKey" IS NOT NULL AND "scheduledAt" IS NOT NULL)
    OR ("kind" = 'note' AND "note" IS NOT NULL AND "sourceKey" IS NULL)
  ),
  ADD CONSTRAINT "CareShareEntry_note_check" CHECK ("note" IS NULL OR char_length("note") BETWEEN 1 AND 500);

COMMIT;
