/** Corrections sourcées : appliquées une fois, sans jamais écraser un texte retouché depuis. */
import { PrismaClient } from '@prisma/client';
import { applyCorrections, type Correction } from '../prisma/apply-corrections';

describe('apply-corrections', () => {
  const prisma = new PrismaClient();
  const speciesId = 1_960_000_000 + Math.floor(Math.random() * 1_000_000);
  const source = {
    type: 'vet',
    url: 'https://example.org/page',
    title: 'Page',
  };
  const correction: Correction = {
    speciesId,
    section: 'habitat',
    reason: 'test',
    was: { tempMin: 10, tempMax: 21 },
    set: { tempMin: 15, sources: [source] },
  };
  const where = { speciesId_locale: { speciesId, locale: 'fr' } };

  beforeAll(async () => {
    await prisma.speciesProfile.create({
      data: {
        speciesId,
        commonNameFr: `Correction ${speciesId}`,
        scientificName: `Correctus ${speciesId}`,
        category: 'poisson',
        domesticationType: 'NAC',
      },
    });
    await prisma.speciesHabitat.create({
      data: {
        speciesId,
        locale: 'fr',
        tempMin: 10,
        tempMax: 21,
        sources: [source],
      },
    });
  });

  afterAll(async () => {
    await prisma.speciesProfile.deleteMany({ where: { speciesId } });
    await prisma.$disconnect();
  });

  it('remplace la valeur attendue, puis ne change plus rien', async () => {
    expect(await applyCorrections(prisma, [correction])).toEqual({
      applied: 1,
      already: 0,
      skipped: [],
    });
    expect(await prisma.speciesHabitat.findUnique({ where })).toMatchObject({
      tempMin: 15,
      tempMax: 21,
    });
    expect(await applyCorrections(prisma, [correction])).toEqual({
      applied: 0,
      already: 1,
      skipped: [],
    });
  });

  it('laisse une valeur retouchée depuis, et le dit', async () => {
    await prisma.speciesHabitat.update({ where, data: { tempMin: 12 } });
    const report = await applyCorrections(prisma, [correction]);
    expect(report.applied).toBe(0);
    expect(report.skipped).toHaveLength(1);
    expect(await prisma.speciesHabitat.findUnique({ where })).toMatchObject({
      tempMin: 12,
    });
  });

  it('retire une section sans source sérieuse, sauf si elle a été retouchée', async () => {
    const removal: Correction = {
      ...correction,
      was: { tempMin: 10 },
      set: null,
    };
    expect((await applyCorrections(prisma, [removal])).skipped).toHaveLength(1);
    removal.was = { tempMin: 12 };
    expect((await applyCorrections(prisma, [removal])).applied).toBe(1);
    expect(await prisma.speciesHabitat.findUnique({ where })).toBeNull();
    expect((await applyCorrections(prisma, [removal])).already).toBe(1);
    await prisma.speciesHabitat.create({
      data: {
        speciesId,
        locale: 'fr',
        tempMin: 12,
        tempMax: 21,
        sources: [source],
      },
    });
  });

  it('refuse une plage de température impossible', async () => {
    const wrong: Correction = {
      ...correction,
      was: { tempMin: 12 },
      set: { tempMin: 30 },
    };
    await expect(applyCorrections(prisma, [wrong])).rejects.toThrow(
      'plage de température invalide',
    );
  });
});
