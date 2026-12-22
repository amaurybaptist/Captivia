import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { FOOD_QUERY_MAX_LENGTH, FoodSpeciesParamDto } from './food-search.dto';

const errorsFor = <T extends object>(
  cls: new () => T,
  plain: Record<string, unknown>,
) => validateSync(plainToInstance(cls, plain));

describe('FoodSpeciesParamDto', () => {
  it('borne le nom d’espèce interpolé dans la recherche', () => {
    expect(
      errorsFor(FoodSpeciesParamDto, { species: 'Boa constrictor' }),
    ).toHaveLength(0);
    expect(
      errorsFor(FoodSpeciesParamDto, {
        species: 'a'.repeat(FOOD_QUERY_MAX_LENGTH + 1),
      }).length,
    ).toBeGreaterThan(0);
  });
});
