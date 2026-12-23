import data from '@/content/habitat/species.json';
import { placeOfHabitat } from '@/lib/place';

describe('placeOfHabitat', () => {
  const species = (Array.isArray(data) ? data : (data as { species: unknown[] }).species) as { id: string; group: string; layout: string }[];
  const place = (id: string) => placeOfHabitat(species.find((entry) => entry.id === id)!);

  it('donne à chaque espèce de l’atelier le milieu où elle vit', () => {
    expect(['betta', 'clownfish', 'axolotl', 'muskturtle'].map(place)).toEqual(['water', 'water', 'water', 'water']);
    expect(['bearded', 'leopard', 'hognose', 'tarantula'].map(place)).toEqual(['desert', 'desert', 'desert', 'desert']);
    expect(['treefrog', 'dartfrog', 'chameleon', 'mantis'].map(place)).toEqual(['garden', 'garden', 'garden', 'garden']);
    expect(place('hamster')).toBe('cat');
  });
});
