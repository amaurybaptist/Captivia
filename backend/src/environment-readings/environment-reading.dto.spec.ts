import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  CreateEnvironmentReadingDto,
  UpdateEnvironmentReadingDto,
} from './dto/environment-reading.dto';

const invalid = (
  payload: object,
  Dto:
    | typeof CreateEnvironmentReadingDto
    | typeof UpdateEnvironmentReadingDto = CreateEnvironmentReadingDto,
) => validateSync(plainToInstance(Dto, payload)).map((error) => error.property);

describe('DTO d’un relevé d’habitat', () => {
  it.each([
    ['temperatureC', -20, 80],
    ['hotspotC', -20, 100],
    ['humidity', 0, 100],
    ['ph', 0, 14],
    ['ammonia', 0, 100],
    ['nitrite', 0, 100],
    ['nitrate', 0, 1000],
    ['gh', 0, 100],
    ['kh', 0, 100],
    ['salinity', 0.9, 1.1],
    ['waterChangePercent', 1, 100],
  ])('%s : bornes de la base (%d à %d)', (field, min, max) => {
    expect(invalid({ [field]: min })).toEqual([]);
    expect(invalid({ [field]: max })).toEqual([]);
    expect(invalid({ [field]: min - 0.1 })).toEqual([field]);
    expect(invalid({ [field]: max + 0.1 })).toEqual([field]);
  });

  it('un champ vide ou un texte n’est jamais lu comme 0', () => {
    expect(invalid({ ammonia: '' })).toEqual(['ammonia']);
    expect(invalid({ nitrite: '0' })).toEqual(['nitrite']);
    expect(invalid({ ph: null, temperatureC: 25 })).toEqual([]);
  });

  it('changement d’eau : pourcentage entier', () => {
    expect(invalid({ waterChangePercent: 12.5 })).toEqual([
      'waterChangePercent',
    ]);
  });

  it.each([
    ['sans fuseau', '2026-10-01T10:00:00'],
    ['sans heure', '2026-10-01'],
    ['jour impossible', '2026-02-30T10:00:00Z'],
    ['avant 2000', '1999-12-31T10:00:00Z'],
    ['dans deux heures', new Date(Date.now() + 2 * 3600_000).toISOString()],
    ['null', null],
  ])('date refusée : %s', (_, takenAt) => {
    expect(invalid({ ph: 7, takenAt })).toEqual(['takenAt']);
    expect(invalid({ takenAt }, UpdateEnvironmentReadingDto)).toEqual([
      'takenAt',
    ]);
  });

  it('date acceptée avec son décalage ; absente aussi', () => {
    expect(invalid({ ph: 7, takenAt: '2026-10-01T10:00:00+02:00' })).toEqual(
      [],
    );
    expect(invalid({ ph: 7 })).toEqual([]);
  });

  it('note vidée → null, 500 caractères au plus', () => {
    expect(
      plainToInstance(CreateEnvironmentReadingDto, { notes: '  ' }),
    ).toEqual(expect.objectContaining({ notes: null }));
    expect(invalid({ ph: 7, notes: 'a'.repeat(501) })).toEqual(['notes']);
  });
});
