import { PrismaService } from '../prisma/prisma.service';
import { RETIRED_SPECIES } from './retired-species';
import { SpeciesProfileService } from './species-profile.service';

it('plan du site : une fiche en double n’est pas annoncée, elle renvoie vers la fiche gardée', async () => {
  const retired = Number(Object.keys(RETIRED_SPECIES)[0]);
  const kept = RETIRED_SPECIES[retired].keptId;
  const updatedAt = new Date();
  const findMany = jest
    .fn()
    .mockResolvedValue(
      [kept, retired].map((speciesId) => ({ speciesId, updatedAt })),
    );
  const service = new SpeciesProfileService({
    speciesProfile: { findMany },
  } as unknown as PrismaService);

  await expect(service.listIndexable()).resolves.toEqual([
    { id: kept, updatedAt },
  ]);
});
