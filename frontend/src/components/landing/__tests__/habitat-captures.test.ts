import { existsSync } from 'node:fs';
import path from 'node:path';
import { startingDimensions } from '@/lib/habitat/studio/sizing';
import { getHabitatSpecies } from '@/lib/habitat/studio/species';
import captures from '../habitat-captures.json';

/** Les vues de l'accueil sont prises une fois : si une taille de l'atelier change, il faut les refaire. */
describe('vues de l’atelier sur l’accueil', () => {
  it.each(Object.entries(captures))('%s : la vue montre la taille proposée par l’atelier', (id, captured) => {
    const species = getHabitatSpecies(id);
    expect(species).toBeDefined();
    // Écart : `node scripts/capture-habitat.mjs <adresse du site>`.
    expect(startingDimensions(species!)).toEqual(captured);
    for (const width of [480, 960]) {
      for (const type of ['avif', 'webp']) {
        expect(existsSync(path.join(process.cwd(), 'public', 'images', 'habitat', `${id}-${width}.${type}`))).toBe(true);
      }
    }
  });
});
