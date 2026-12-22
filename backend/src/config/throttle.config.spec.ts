import 'reflect-metadata';
import { FoodController } from '../food/food.controller';
import {
  GLOBAL_THROTTLE,
  SPECIES_PAGE_THROTTLE_LIMIT,
} from './throttle.config';

describe('throttle.config', () => {
  it('limites relevées en test, strictes sinon (300 global / 120 fiche)', () => {
    // jest => NODE_ENV=test : limites très hautes pour les e2e
    expect(GLOBAL_THROTTLE.limit).toBeGreaterThan(120);
    expect(GLOBAL_THROTTLE.ttl).toBe(60_000);
  });

  it('les valeurs de production sont 300 et 120 par minute', async () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await jest.isolateModulesAsync(async () => {
        const prod = await import('./throttle.config');
        expect(prod.GLOBAL_THROTTLE).toEqual({ ttl: 60_000, limit: 300 });
        expect(prod.SPECIES_PAGE_THROTTLE).toEqual({
          default: { ttl: 60_000, limit: 120 },
        });
      });
    } finally {
      process.env.NODE_ENV = previous;
    }
  });

  it('GET /food/species/:species (onglet Alimentation de chaque fiche) : limite de fiche', () => {
    const handler = Object.getOwnPropertyDescriptor(
      FoodController.prototype,
      'getFoodBySpecies',
    )?.value as object;
    expect(Reflect.getMetadata('THROTTLER:LIMITdefault', handler)).toBe(
      SPECIES_PAGE_THROTTLE_LIMIT,
    );
  });
});
