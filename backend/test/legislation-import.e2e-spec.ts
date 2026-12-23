/**
 * Import de la réglementation : rejouable, sans toucher ce qu'une personne a relu.
 * Prérequis : DATABASE_URL pointe vers une base migrée.
 */
import { PrismaClient } from '@prisma/client';
import {
  importLegislation,
  readLegislationFiles,
  type LegislationFile,
} from '../prisma/import-legislation';

jest.setTimeout(120_000);

describe('importLegislation', () => {
  const prisma = new PrismaClient();
  const base = 1_940_000_000 + Math.floor(Math.random() * 1_000_000) * 10;
  const [regulated, unknown, reviewed, uncited, absent] = [1, 2, 3, 4, 5].map(
    (n) => base + n,
  );
  const country = 'ZZ';

  const entry = (
    speciesId: number,
    over: Partial<LegislationFile['entries'][number]> = {},
  ) => ({
    speciesId,
    scientificName: `Legis ${speciesId}`,
    regime: 'free_up_to' as const,
    freeUpTo: 3,
    above: 'authorisation' as const,
    variants: [],
    conditions: ['adults_only'],
    refs: ['seuil'],
    ...over,
  });
  const file = (entries: LegislationFile['entries']): LegislationFile => ({
    country,
    checkedOn: '2026-12-22',
    authority: { name: 'Autorité', url: 'https://example.org/autorite' },
    texts: [
      {
        id: 'loi',
        title: 'Loi',
        url: 'https://example.org/loi',
        lang: 'fr',
        version: '2026-01-01',
        openedFrom: 'https://example.org/loi',
        sha256: '0'.repeat(64),
      },
    ],
    excerpts: {
      seuil: { text: 'loi', article: 'article 1', quote: 'trois au plus' },
    },
    entries,
    breedRules: [],
    notOpened: [],
  });
  // Les vrais fichiers accompagnent le fichier de test : une base déjà remplie garde ses lignes.
  const run = (entries: LegislationFile['entries']) =>
    importLegislation(prisma, [...readLegislationFiles(), file(entries)]);
  const rows = () =>
    prisma.speciesLegislation.findMany({
      where: { country },
      orderBy: { speciesId: 'asc' },
    });

  beforeAll(async () => {
    for (const speciesId of [regulated, unknown, reviewed, uncited]) {
      await prisma.speciesProfile.create({
        data: {
          speciesId,
          commonNameFr: `Legis ${speciesId}`,
          scientificName: `Legis ${speciesId}`,
          category: 'mammifère',
          domesticationType: 'NAC',
        },
      });
    }
    await prisma.speciesLegislation.create({
      data: {
        speciesId: reviewed,
        country,
        status: 'allowed',
        details: { needsReview: false, note: 'relu' },
        sources: ['https://example.org/avis'],
      },
    });
  });

  afterAll(async () => {
    await prisma.speciesLegislation.deleteMany({ where: { country } });
    await prisma.speciesProfile.deleteMany({
      where: { speciesId: { in: [regulated, unknown, reviewed, uncited] } },
    });
    await prisma.$disconnect();
  });

  const entries = () => [
    entry(regulated),
    entry(unknown, {
      regime: null,
      freeUpTo: null,
      above: null,
      reasonCode: 'not_stated',
    }),
    entry(reviewed, { regime: 'prohibited', freeUpTo: null, above: null }),
    entry(uncited, { regime: null, freeUpTo: null, above: null, refs: [] }),
    entry(absent),
  ];

  it('écrit la règle, son texte et sa relecture à faire', async () => {
    const result = await run(entries());
    expect(result.kept).toBeGreaterThanOrEqual(1);
    const [first, second, third, ...rest] = await rows();
    expect(rest).toEqual([]);
    expect(first).toMatchObject({
      speciesId: regulated,
      status: 'allowed',
      sources: ['https://example.org/loi'],
      details: {
        needsReview: true,
        regime: 'free_up_to',
        freeUpTo: 3,
        citations: [{ article: 'article 1', quote: 'trois au plus' }],
      },
    });
    // Sans réponse dans les textes : jamais « allowed ».
    expect(second).toMatchObject({
      speciesId: unknown,
      status: 'permit_required',
      details: { regime: null, reasonCode: 'not_stated' },
    });
    expect(third).toMatchObject({
      speciesId: reviewed,
      status: 'allowed',
      details: { needsReview: false, note: 'relu' },
    });
  });

  it('ne réécrit rien au second passage', async () => {
    const before = await rows();
    const result = await run(entries());
    expect([result.written, result.removed]).toEqual([0, 0]);
    expect(await rows()).toEqual(before);
  });

  it('remplace une règle modifiée et retire celle qui a disparu, sauf si elle est relue', async () => {
    await run([entry(regulated, { freeUpTo: 5 })]);
    const after = await rows();
    expect(after.map((r) => r.speciesId)).toEqual([regulated, reviewed]);
    expect(after[0].details).toMatchObject({ freeUpTo: 5 });
  });
});
