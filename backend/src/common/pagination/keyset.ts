import { BadRequestException } from '@nestjs/common';

/** Code de la 400 « curseur illisible » (le client repart de la première page). */
export const INVALID_CURSOR_CODE = 'INVALID_CURSOR';

/** Clés de tri décroissant d'une ligne : des dates, puis l'identifiant qui départage. */
export type KeysetValue = Date | string;

/**
 * Curseur opaque d'une liste triée par clés décroissantes. Il porte les VALEURS de la dernière ligne
 * lue, pas seulement son identifiant : la page suivante reste juste si cette ligne a été supprimée.
 */
export function encodeKeyset(values: KeysetValue[]): string {
  const parts = values.map((v) => (v instanceof Date ? v.toISOString() : v));
  return Buffer.from(parts.join('|'), 'utf8').toString('base64url');
}

const isoOrEmpty = (day: Date) =>
  Number.isNaN(day.getTime()) ? '' : day.toISOString();

/** Valeurs du curseur : `dates` dates puis un UUID. `null` sans curseur, 400 s'il est illisible. */
export function decodeKeyset(
  raw: string | undefined,
  dates: number,
): KeysetValue[] | null {
  if (!raw) return null;
  const parts = Buffer.from(raw, 'base64url').toString('utf8').split('|');
  const id = parts[dates];
  const days = parts.slice(0, dates).map((part) => new Date(part));
  if (
    parts.length !== dates + 1 ||
    // Hors des années à quatre chiffres, la base refuserait la date.
    days.some((day) => !/^[1-9]\d{3}-/.test(isoOrEmpty(day))) ||
    !/^[0-9a-f-]{36}$/i.test(id)
  ) {
    throw new BadRequestException({
      statusCode: 400,
      code: INVALID_CURSOR_CODE,
      message: 'Invalid cursor',
    });
  }
  return [...days, id];
}

/** Condition Prisma « après cette ligne » pour un tri décroissant sur `fields`, dans l'ordre. */
export function afterKeyset(fields: string[], values: KeysetValue[] | null) {
  if (!values) return {};
  return {
    OR: fields.map((field, index) => ({
      ...Object.fromEntries(
        fields.slice(0, index).map((name, i) => [name, values[i]]),
      ),
      [field]: { lt: values[index] },
    })),
  };
}

/** Découpe une page lue avec `take: limit + 1` et calcule le curseur suivant. */
export function toKeysetPage<T>(
  rows: T[],
  limit: number,
  keys: (row: T) => KeysetValue[],
): { items: T[]; nextCursor: string | null } {
  const items = rows.slice(0, limit);
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: rows.length > limit && last ? encodeKeyset(keys(last)) : null,
  };
}
