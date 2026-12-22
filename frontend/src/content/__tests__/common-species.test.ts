import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { COMMON_SPECIES } from '../common-species';

const backend = (path: string) => readFileSync(join(process.cwd(), '..', 'backend', path), 'utf8');

/** La liste de l'app est une copie : elle doit suivre l'ordre de l'API et les noms des fiches. */
describe('animaux courants', () => {
  it('mêmes identifiants et même ordre que la recherche de l’API', () => {
    const source = backend('src/species/species-groups.ts');
    const ids = [...source.slice(source.indexOf('COMMON_SPECIES')).matchAll(/^\s+(\d+),/gm)].map((m) => Number(m[1]));
    expect(ids.length).toBeGreaterThan(20);
    expect(COMMON_SPECIES.map((species) => species.id)).toEqual(ids);
  });

  it('mêmes noms que ceux des fiches dans les cinq autres langues', () => {
    const file = JSON.parse(backend('prisma/species-names.json')) as { species: Array<{ speciesId: number; names: Record<string, string> }> };
    const byId = new Map(file.species.map((entry) => [entry.speciesId, entry.names]));
    for (const species of COMMON_SPECIES) {
      expect({ id: species.id, names: species.names }).toEqual({ id: species.id, names: byId.get(species.id) ?? {} });
    }
  });
});
