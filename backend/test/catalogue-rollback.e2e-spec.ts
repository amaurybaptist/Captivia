/**
 * Retour arrière du catalogue (prisma/rollback/20261222-catalogue.sql) : ce que la migration
 * 20261222120000 retire ou corrige revient à l'identique, sans toucher à ce que les personnes ont fait.
 * Prérequis : DATABASE_URL pointe vers une base migrée ET seedée. Tout se passe dans une transaction annulée.
 */
import { Prisma, PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

jest.setTimeout(60000);

const TABLES = [
  'SpeciesProfile',
  'SpeciesFeeding',
  'SpeciesHabitat',
  'SpeciesBehavior',
  'SpeciesHealthContent',
  'SpeciesLegislation',
  'SpeciesReproduction',
  'SpeciesRoutineTemplate',
  'RecommendedEquipment',
];
const RETIRED = 1999999991;
const KEPT = 1999999992;
const OTHER = 1999999993;

describe('Retour arrière du catalogue', () => {
  const prisma = new PrismaClient();
  const script = fs.readFileSync(
    path.resolve(__dirname, '../prisma/rollback/20261222-catalogue.sql'),
    'utf-8',
  );
  afterAll(() => prisma.$disconnect());

  const fingerprint = async (tx: Prisma.TransactionClient) => {
    const result: Record<string, unknown> = {};
    for (const table of TABLES) {
      const [row] = await tx.$queryRawUnsafe<{ n: number; hash: string }[]>(
        `SELECT count(*)::int AS n, md5(string_agg(to_jsonb(t)::text, '|' ORDER BY t."id")) AS hash FROM "${table}" t`,
      );
      result[table] = row;
    }
    return result;
  };

  it('rend le catalogue à l’identique et respecte les choix faits depuis', async () => {
    const cancelled = new Error('annulée');
    let before: unknown;
    let after: unknown;
    let changed: unknown;
    let animals: { name: string; speciesId: number }[] = [];
    await prisma
      .$transaction(
        async (tx) => {
          for (const speciesId of [RETIRED, KEPT, OTHER])
            await tx.speciesProfile.create({
              data: {
                speciesId,
                commonNameFr: `Fiche ${speciesId}`,
                scientificName: `Testus ${speciesId}`,
                category: 'mammifère',
                domesticationType: 'domestique',
              },
            });
          await tx.recommendedEquipment.create({
            data: { speciesId: RETIRED, category: 'cage', label: 'Panier' },
          });
          const user = await tx.user.create({
            data: { email: 'rollback@example.test', passwordHash: 'x' },
          });
          for (const name of ['Rex', 'Oslo'])
            await tx.animal.create({
              data: { userId: user.id, speciesId: RETIRED, name },
            });

          // La copie, comme la font les migrations sur une base remplie.
          for (const table of TABLES) {
            await tx.$executeRawUnsafe(
              `TRUNCATE "archive_20261222"."${table}"`,
            );
            await tx.$executeRawUnsafe(
              `INSERT INTO "archive_20261222"."${table}" SELECT * FROM "${table}"`,
            );
          }
          await tx.$executeRawUnsafe(
            `INSERT INTO "archive_20261222"."Animal" SELECT "id", "speciesId" FROM "Animal"`,
          );
          await tx.$executeRawUnsafe(
            `INSERT INTO "archive_20261222"."Retired" VALUES (${RETIRED}, ${KEPT})`,
          );
          before = await fingerprint(tx);

          // La migration : doublon retiré, animaux et matériel déplacés, textes supprimés ou corrigés.
          for (const table of ['Animal', 'RecommendedEquipment'])
            await tx.$executeRawUnsafe(
              `UPDATE "${table}" SET "speciesId" = ${KEPT} WHERE "speciesId" = ${RETIRED}`,
            );
          await tx.speciesProfile.delete({ where: { speciesId: RETIRED } });
          await tx.speciesProfile.updateMany({
            data: { description: 'autre', lastReviewedAt: null },
          });
          await tx.speciesHealthContent.deleteMany();
          await tx.speciesFeeding.updateMany({ data: { dietType: 'autre' } });
          // Depuis, une personne a choisi une autre espèce.
          await tx.animal.updateMany({
            where: { name: 'Oslo', userId: user.id },
            data: { speciesId: OTHER },
          });
          changed = await fingerprint(tx);

          await tx.$executeRawUnsafe(script);
          await tx.$executeRawUnsafe(script);
          after = await fingerprint(tx);
          animals = await tx.animal.findMany({
            where: { userId: user.id },
            select: { name: true, speciesId: true },
            orderBy: { name: 'asc' },
          });
          throw cancelled;
        },
        { timeout: 50000 },
      )
      .catch((e) => {
        if (e !== cancelled) throw e;
      });
    expect(changed).not.toEqual(before);
    expect(after).toEqual(before);
    expect(animals).toEqual([
      { name: 'Oslo', speciesId: OTHER },
      { name: 'Rex', speciesId: RETIRED },
    ]);
  });
});
