import { BadRequestException } from '@nestjs/common';
import { validateHabitatSnapshot } from './habitat-validation';

const item = (over: Record<string, unknown> = {}) => ({
  id: 'driftwood-1',
  code: 'driftwood',
  kind: 'driftwood',
  position: [0.1, 0.02, -0.05],
  size: [0.3, 0.18, 0.16],
  rotation: 0.4,
  locked: false,
  custom: false,
  ...over,
});
const studio = (over: Record<string, unknown> = {}) => ({
  version: 3,
  speciesId: 'betta',
  dimensions: { width: 60, depth: 30, height: 36 },
  variant: 2,
  animalId: '',
  notes: '',
  checked: ['tank', 'filter', 'tank'],
  items: null,
  ...over,
});
const refused = (input: unknown) =>
  expect(() => validateHabitatSnapshot(input)).toThrow(BadRequestException);

describe('validateHabitatSnapshot — version 3 (atelier)', () => {
  it('accepte une disposition non modifiée et retire les doublons', () => {
    expect(validateHabitatSnapshot(studio())).toEqual({
      ...studio(),
      checked: ['tank', 'filter'],
    });
  });

  it('garde les éléments déplacés sans les propriétés inconnues', () => {
    const saved = validateHabitatSnapshot(
      studio({ items: [item({ src: 'https://exemple.test/a.glb' })] }),
    );
    expect(saved.items).toEqual([item()]);
    expect(
      validateHabitatSnapshot({ ...studio(), script: 'x' }),
    ).not.toHaveProperty('script');
  });

  it('accepte un pré, son abri et son point d’eau', () => {
    const saved = validateHabitatSnapshot(
      studio({
        speciesId: 'dama_dama',
        dimensions: { width: 10000, depth: 10000, height: 200 },
        items: [
          item({ id: 'shelter-1', kind: 'shelter', position: [-46, 0, -45] }),
        ],
      }),
    );
    expect(saved).toMatchObject({
      speciesId: 'dama_dama',
      dimensions: { width: 10000 },
      items: [{ kind: 'shelter' }],
    });
  });

  it.each([
    ['une version inconnue', studio({ version: 4 })],
    ['un code d’espèce libre', studio({ speciesId: 'Betta <b>' })],
    [
      'une taille hors bornes',
      studio({ dimensions: { width: 10001, depth: 30, height: 36 } }),
    ],
    ['une taille manquante', studio({ dimensions: { width: 60, depth: 30 } })],
    ['une variante négative', studio({ variant: -1 })],
    ['une case au texte libre', studio({ checked: ['<img>'] })],
    ['des notes trop longues', studio({ notes: 'a'.repeat(3001) })],
    ['un type d’élément inconnu', studio({ items: [item({ kind: 'mesh' })] })],
    ['un identifiant en double', studio({ items: [item(), item()] })],
    [
      'une position infinie',
      studio({ items: [item({ position: [0, Number.NaN, 0] })] }),
    ],
    [
      'trop d’éléments',
      studio({
        items: Array.from({ length: 81 }, (_, i) => item({ id: `a-${i}` })),
      }),
    ],
    ['un tableau', []],
    ['rien', null],
  ])('refuse %s', (_label, input) => refused(input));
});

describe('validateHabitatSnapshot — version 2 (app pas encore à jour)', () => {
  const legacy = {
    version: 2,
    profileId: 'marine',
    dimensions: { width: 90, depth: 45, height: 50 },
    variant: 0,
    animalId: '',
    notes: '',
    checked: ['filter'],
    items: [
      {
        id: 'filter',
        kind: 'filter',
        label: 'Filtre',
        reason: 'Filtration',
        placement: 'Fond',
        position: [0, 0.1, 0],
        size: [0.06, 0.2, 0.06],
        color: '#374d4a',
        rotation: 0,
        locked: true,
        custom: false,
      },
    ],
  };
  it('reste acceptée telle quelle', () => {
    expect(validateHabitatSnapshot(legacy)).toEqual(legacy);
  });
  it('refuse toujours un modèle inconnu', () => {
    refused({ ...legacy, profileId: 'dragon' });
  });
});
