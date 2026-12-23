import type { PrismaService } from '../prisma/prisma.service';
import { SpeciesRoutinesService } from './species-routines.service';

const DOG = 5219200;
const CAT = 5281802;
const GOLDEN_RETRIEVER = 2_000_000_003;
const MAINE_COON = 2_000_000_500;
const UNKNOWN_BREED = 2_000_000_900;

const PROFILES = [
  { speciesId: DOG, scientificName: 'Canis familiaris' },
  { speciesId: CAT, scientificName: 'Felis catus' },
  { speciesId: GOLDEN_RETRIEVER, scientificName: 'Canis lupus familiaris' },
  { speciesId: MAINE_COON, scientificName: 'Felis catus' },
  { speciesId: UNKNOWN_BREED, scientificName: 'Race sans espèce' },
];

const template = (speciesId: number, name: string) => ({
  id: `${speciesId}-${name}`,
  speciesId,
  name,
  type: 'promenade',
  frequency: 'daily',
  schedule: { time: '08:00' },
  active: true,
  order: 0,
});
const TEMPLATES = [
  template(DOG, 'Balade du matin'),
  template(CAT, 'Nettoyer la litière'),
];

function build(speciesId: number) {
  const findMany = jest.fn(
    ({ where }: { where: { speciesId: number; active: boolean } }) =>
      Promise.resolve(TEMPLATES.filter((t) => t.speciesId === where.speciesId)),
  );
  const prisma = {
    animal: {
      findFirst: () => Promise.resolve({ id: 'a1', userId: 'u1', speciesId }),
      findUnique: () => Promise.resolve({ id: 'a1', userId: 'u1', speciesId }),
    },
    user: { findUnique: () => Promise.resolve({ locale: 'fr' }) },
    speciesRoutineTemplate: { findMany },
    speciesProfile: {
      findUnique: ({ where }: { where: { speciesId: number } }) =>
        Promise.resolve(
          PROFILES.find((p) => p.speciesId === where.speciesId) ?? null,
        ),
      findFirst: ({
        where,
      }: {
        where: {
          speciesId: { lt: number };
          OR: { scientificName: { equals: string } }[];
        };
      }) =>
        Promise.resolve(
          PROFILES.find(
            (p) =>
              p.speciesId < where.speciesId.lt &&
              where.OR.some(
                (v) =>
                  v.scientificName.equals === p.scientificName.toLowerCase(),
              ),
          ) ?? null,
        ),
    },
  };
  return new SpeciesRoutinesService(prisma as unknown as PrismaService);
}

const names = async (speciesId: number) =>
  (await build(speciesId).findTemplatesForAnimal('u1', 'a1', 'fr')).map(
    (t) => t.name,
  );

describe('modèles de routines d’une race', () => {
  it('un Golden Retriever reçoit les soins du chien, un Maine Coon ceux du chat', async () => {
    expect(await names(GOLDEN_RETRIEVER)).toEqual(['Balade du matin']);
    expect(await names(MAINE_COON)).toEqual(['Nettoyer la litière']);
  });

  it('une espèce garde ses propres modèles', async () => {
    expect(await names(CAT)).toEqual(['Nettoyer la litière']);
  });

  it('une race sans espèce connue n’a pas de modèle inventé', async () => {
    expect(await names(UNKNOWN_BREED)).toEqual([]);
  });
});
