import { BadRequestException } from '@nestjs/common';
import {
  afterKeyset,
  decodeKeyset,
  encodeKeyset,
  toKeysetPage,
} from './keyset';

const ID = '3f0c1f5e-8a52-4c3b-9b1e-2f6f1d1f0a11';
const DAY = new Date('2026-12-01T00:00:00.000Z');
const CREATED = new Date('2026-12-02T10:11:12.345Z');

describe('Pagination par clés décroissantes', () => {
  it('le curseur garde les valeurs exactes de la dernière ligne', () => {
    expect(decodeKeyset(encodeKeyset([DAY, CREATED, ID]), 2)).toEqual([
      DAY,
      CREATED,
      ID,
    ]);
    expect(decodeKeyset(undefined, 2)).toBeNull();
  });

  it.each([
    ['texte quelconque', 'pas-un-curseur'],
    ['nombre de clés différent', encodeKeyset([DAY, ID])],
    [
      'an zéro',
      Buffer.from(
        `0000-01-01T00:00:00.000Z|${DAY.toISOString()}|${ID}`,
      ).toString('base64url'),
    ],
    [
      'année hors de la base',
      Buffer.from(
        `+200000-01-01T00:00:00.000Z|${DAY.toISOString()}|${ID}`,
      ).toString('base64url'),
    ],
    ['date illisible', Buffer.from(`x|y|${ID}`).toString('base64url')],
    [
      'identifiant illisible',
      Buffer.from(
        `${DAY.toISOString()}|${DAY.toISOString()}|' OR 1=1`,
      ).toString('base64url'),
    ],
  ])('curseur invalide (%s) → 400', (_, raw) => {
    expect(() => decodeKeyset(raw, 2)).toThrow(BadRequestException);
  });

  it('la condition départage les lignes à égalité, dans l’ordre du tri', () => {
    expect(
      afterKeyset(['spentAt', 'createdAt', 'id'], [DAY, CREATED, ID]),
    ).toEqual({
      OR: [
        { spentAt: { lt: DAY } },
        { spentAt: DAY, createdAt: { lt: CREATED } },
        { spentAt: DAY, createdAt: CREATED, id: { lt: ID } },
      ],
    });
    expect(afterKeyset(['takenAt', 'id'], null)).toEqual({});
  });

  it('pas de curseur suivant quand la dernière page est pleine', () => {
    const rows = [1, 2, 3].map(() => ({ at: DAY, id: ID }));
    const keys = (r: { at: Date; id: string }) => [r.at, r.id];
    expect(toKeysetPage(rows, 3, keys).nextCursor).toBeNull();
    const page = toKeysetPage(rows, 2, keys);
    expect(page.items).toHaveLength(2);
    expect(decodeKeyset(page.nextCursor!, 1)).toEqual([DAY, ID]);
  });
});
