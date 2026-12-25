import { STUDIO_SPECIES } from '@/lib/habitat/studio/catalog';
import { creatureGeometry } from '../creatures';

const colorsOf = (id: string) => creatureGeometry(id, 1.2)?.getAttribute('color');

describe('animaux de l’atelier', () => {
  it.each(STUDIO_SPECIES.map(({ id }) => id))('%s : aucune couleur hors bornes, un mélange trop poussé ferait virer la teinte', (id) => {
    const values = colorsOf(id)?.array ?? [];
    expect(values.length).toBeGreaterThan(0);
    let min = 0;
    let max = 1;
    for (const value of values) {
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
    expect(min).toBeGreaterThanOrEqual(-1e-6);
    expect(max).toBeLessThanOrEqual(1 + 1e-6);
  });

  it('python royal : bruns et crème, jamais de rouge ni d’orange vif', () => {
    const colors = colorsOf('python')!;
    for (let i = 0; i < colors.count; i += 1) expect(colors.getX(i) - colors.getY(i)).toBeLessThan(0.2);
  });
});
