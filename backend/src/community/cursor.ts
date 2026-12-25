import { badRequest } from './community.errors';
import { HANDLE_PATTERN } from './handle';

/**
 * Curseur opaque des fils (ordre `createdAt DESC, id DESC`, ou ASC pour les commentaires) :
 * base64url de « <ISO date>|<id> ». Stable même si des contenus sont publiés entre deux pages.
 */
export interface CursorValue {
  createdAt: Date;
  id: string;
}

export function encodeCursor(value: CursorValue): string {
  return Buffer.from(
    `${value.createdAt.toISOString()}|${value.id}`,
    'utf8',
  ).toString('base64url');
}

export function decodeCursor(raw: string | undefined): CursorValue | null {
  if (!raw) return null;
  const decoded = Buffer.from(raw, 'base64url').toString('utf8');
  const sep = decoded.indexOf('|');
  const date = new Date(decoded.slice(0, sep));
  const id = decoded.slice(sep + 1);
  if (
    sep <= 0 ||
    Number.isNaN(date.getTime()) ||
    !/^[0-9a-f-]{36}$/i.test(id)
  ) {
    throw badRequest('INVALID_CURSOR', 'Invalid cursor');
  }
  return { createdAt: date, id };
}

/**
 * Condition Prisma « après le curseur » pour un tri (date, id) décroissant ou croissant. `field` :
 * date de tri (`updatedAt` pour l'activité, qui remonte à chaque nouvelle action).
 */
export function afterCursor(
  cursor: CursorValue | null,
  direction: 'desc' | 'asc' = 'desc',
  field: 'createdAt' | 'updatedAt' = 'createdAt',
) {
  if (!cursor) return {};
  const op = direction === 'desc' ? 'lt' : 'gt';
  return {
    OR: [
      { [field]: { [op]: cursor.createdAt } },
      { [field]: cursor.createdAt, id: { [op]: cursor.id } },
    ],
  };
}

/** Curseur d'une liste triée par une clé de texte (pseudo) : base64url de cette clé. */
export function encodeKeyCursor(key: string): string {
  return Buffer.from(key, 'utf8').toString('base64url');
}

export function decodeKeyCursor(raw: string | undefined): string | null {
  if (!raw) return null;
  const key = Buffer.from(raw, 'base64url').toString('utf8');
  if (!HANDLE_PATTERN.test(key)) {
    throw badRequest('INVALID_CURSOR', 'Invalid cursor');
  }
  return key;
}

/** Découpe une page lue avec `take: limit + 1` et calcule le curseur suivant. */
export function paginate<T extends { createdAt: Date; id: string }>(
  rows: T[],
  limit: number,
): { items: T[]; nextCursor: string | null } {
  const items = rows.slice(0, limit);
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: rows.length > limit && last ? encodeCursor(last) : null,
  };
}
