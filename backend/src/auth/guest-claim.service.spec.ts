import { Prisma } from '@prisma/client';
import { GUEST_RELATIONS } from './guest-claim.service';

describe('rattachement d’un invité à un compte existant', () => {
  it('chaque relation de User a une décision : rien n’est effacé en silence avec l’invité', () => {
    const user = Prisma.dmmf.datamodel.models.find((m) => m.name === 'User')!;
    const relations = user.fields
      .filter((f) => f.kind === 'object')
      .map((f) => f.name)
      .sort();
    expect(Object.keys(GUEST_RELATIONS).sort()).toEqual(relations);
  });
});
