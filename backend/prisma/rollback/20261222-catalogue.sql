-- Remet le catalogue tel qu'il était avant 20261222120000_species_reviews_and_search, à partir de la copie
-- faite par 20261222115000_catalogue_archive. Mode d'emploi : docs/RUNBOOK.md § 3.6.
--
--   psql "<URL Neon directe>" -v ON_ERROR_STOP=1 -1 -f prisma/rollback/20261222-catalogue.sql
--
-- `-1` : tout ou rien. Peut être relancé. Les comptes, les carnets et les fiches ajoutées depuis restent en
-- place ; un animal rattaché à la fiche gardée retrouve sa fiche d'origine, sauf si la personne a changé son espèce depuis.
DO $$
DECLARE
  sections text[] := ARRAY['SpeciesFeeding', 'SpeciesHabitat', 'SpeciesBehavior', 'SpeciesHealthContent',
                           'SpeciesLegislation', 'SpeciesReproduction', 'SpeciesRoutineTemplate'];
  target text;
  columns text;
  updates text;
BEGIN
  -- Fiches et matériel : ce qui manque revient, ce qui a changé reprend son ancienne valeur.
  FOREACH target IN ARRAY ARRAY['SpeciesProfile', 'RecommendedEquipment'] LOOP
    SELECT string_agg(format('%I', column_name), ', '), string_agg(format('%1$I = EXCLUDED.%1$I', column_name), ', ')
      INTO columns, updates
      FROM information_schema.columns WHERE table_schema = 'archive_20261222' AND table_name = target;
    EXECUTE format('INSERT INTO %1$I (%2$s) SELECT %2$s FROM "archive_20261222".%1$I ON CONFLICT ("id") DO UPDATE SET %3$s',
                   target, columns, updates);
  END LOOP;

  -- Sections : celles des fiches d'alors, à l'identique.
  FOREACH target IN ARRAY sections LOOP
    SELECT string_agg(format('%I', column_name), ', ') INTO columns
      FROM information_schema.columns WHERE table_schema = 'archive_20261222' AND table_name = target;
    EXECUTE format('DELETE FROM %I WHERE "speciesId" IN (SELECT "speciesId" FROM "archive_20261222"."SpeciesProfile")', target);
    EXECUTE format('INSERT INTO %1$I (%2$s) SELECT %2$s FROM "archive_20261222".%1$I', target, columns);
  END LOOP;

  UPDATE "Animal" a SET "speciesId" = b."speciesId"
    FROM "archive_20261222"."Animal" b
    JOIN "archive_20261222"."Retired" r ON r."id" = b."speciesId"
    WHERE a."id" = b."id" AND a."speciesId" = r."keptId";
END $$;
