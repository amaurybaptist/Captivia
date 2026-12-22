import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/** Code de la 409 « identifiant déjà pris par un autre enregistrement ». */
export const ID_TAKEN_CODE = 'ID_TAKEN';

const isDuplicateId = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

/**
 * Création rejouable : l'appareil choisit l'identifiant, donc un envoi répété (réseau lent, double
 * appui, suppression rétablie) retrouve la même ligne au lieu d'en ajouter une. `replace` ne touche
 * que les lignes de l'appelant et rend leur nombre.
 */
export async function createOnce<T>(
  id: string | undefined,
  create: () => Promise<T>,
  replace: (id: string) => Promise<{ count: number }>,
  read: (id: string) => Promise<T>,
): Promise<T> {
  try {
    return await create();
  } catch (error) {
    if (!id || !isDuplicateId(error)) throw error;
    const { count } = await replace(id);
    if (count === 0) {
      throw new ConflictException({
        statusCode: 409,
        code: ID_TAKEN_CODE,
        message: 'This id is already used.',
      });
    }
    return read(id);
  }
}
