-- Copie du catalogue avant 20261222120000_species_reviews_and_search, qui retire des fiches en double et
-- des textes sans source. Retour arrière : prisma/rollback/20261222-catalogue.sql (docs/RUNBOOK.md § 3.6).
--
-- Schéma à part : Prisma et l'API ne le voient pas, `pg_dump` l'emporte. Une base neuve y range des
-- tables vides. À supprimer 30 jours après la mise en ligne.
CREATE SCHEMA "archive_20261222";
CREATE TABLE "archive_20261222"."SpeciesProfile" AS TABLE "SpeciesProfile";
CREATE TABLE "archive_20261222"."SpeciesFeeding" AS TABLE "SpeciesFeeding";
CREATE TABLE "archive_20261222"."SpeciesHabitat" AS TABLE "SpeciesHabitat";
CREATE TABLE "archive_20261222"."SpeciesBehavior" AS TABLE "SpeciesBehavior";
CREATE TABLE "archive_20261222"."SpeciesHealthContent" AS TABLE "SpeciesHealthContent";
CREATE TABLE "archive_20261222"."SpeciesLegislation" AS TABLE "SpeciesLegislation";
CREATE TABLE "archive_20261222"."SpeciesReproduction" AS TABLE "SpeciesReproduction";
CREATE TABLE "archive_20261222"."SpeciesRoutineTemplate" AS TABLE "SpeciesRoutineTemplate";
CREATE TABLE "archive_20261222"."RecommendedEquipment" AS TABLE "RecommendedEquipment";
-- Des animaux, seulement le lien vers leur fiche : aucun nom, aucune donnée de carnet.
CREATE TABLE "archive_20261222"."Animal" AS SELECT "id", "speciesId" FROM "Animal";
