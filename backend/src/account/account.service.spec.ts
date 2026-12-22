import { Prisma } from '@prisma/client';
import {
  EXPORTED_ANIMAL_RELATIONS,
  EXPORTED_USER_RELATIONS,
} from './account.service';

function relationsOf(model: string): string[] {
  return Prisma.dmmf.datamodel.models
    .find((m) => m.name === model)!
    .fields.filter((f) => f.kind === 'object')
    .map((f) => f.name)
    .sort();
}

/** RGPD art. 15 et 20 : une relation ajoutée au schéma doit être exportée, ou exclue sciemment. */
describe('export des données : couverture du schéma', () => {
  it('toutes les relations de User', () => {
    expect(Object.keys(EXPORTED_USER_RELATIONS).sort()).toEqual(
      relationsOf('User'),
    );
  });

  it('toutes les relations d’Animal', () => {
    expect(Object.keys(EXPORTED_ANIMAL_RELATIONS).sort()).toEqual(
      relationsOf('Animal'),
    );
  });
});
