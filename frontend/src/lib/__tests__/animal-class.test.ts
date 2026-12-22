import { silhouetteKindOf } from '@/components/ui/AnimalSilhouette';
import { animalClassOf } from '../animal-class';
import { breedingEventsFor } from '../breeding';
import { defaultWeightUnit } from '../weight';

describe('animalClassOf', () => {
  it.each([
    ['Mammalia', 'mammifère', 'mammal'],
    ['Testudines', 'reptile', 'reptile'],
    ['Squamata', 'reptile', 'reptile'],
    [undefined, 'arachnide', 'invertebrate'],
    ['Malacostraca', 'insecte', 'invertebrate'],
    ['Actinopterygii', 'poisson', 'fish'],
    [undefined, null, 'other'],
  ])('%s, %s : %s', (gbifClass, category, expected) => {
    expect(animalClassOf(gbifClass, category)).toBe(expected);
  });

  it('un chien garde le dessin du chien et les événements d’un mammifère', () => {
    expect(silhouetteKindOf('dog', 'Mammalia')).toBe('dog');
    const kind = animalClassOf('Mammalia', 'mammifère');
    expect(breedingEventsFor(kind)).toContain('pregnancy');
    expect(breedingEventsFor(kind)).not.toContain('laying');
    expect(defaultWeightUnit(null, kind)).toBe('kg');
  });
});
