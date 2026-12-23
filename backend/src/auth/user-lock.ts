import { Prisma, User } from '@prisma/client';

/** Colonnes de User relues sous verrou (SELECT … FOR UPDATE). */
export type LockedUser = Pick<
  User,
  | 'id'
  | 'email'
  | 'locale'
  | 'timezone'
  | 'tokenVersion'
  | 'passwordHash'
  | 'emailVerifiedAt'
  | 'isGuest'
>;

/**
 * Verrouille la ligne User jusqu'à la fin de la transaction interactive `tx`.
 *
 * Toutes les opérations qui créent ou révoquent des refresh tokens d'un compte (refresh, logout,
 * logout-all, changement et reset du mot de passe) commencent par ce verrou : elles sont donc
 * sérialisées. En READ COMMITTED, chaque instruction exécutée après l'obtention du verrou voit
 * les écritures validées par la transaction qui le détenait : un jeton inséré par une rotation
 * concurrente ne peut plus échapper à l'`updateMany` d'une révocation (revue de sécurité, constat 1).
 */
export async function lockUserRow(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<LockedUser | null> {
  const rows = await tx.$queryRaw<LockedUser[]>(
    Prisma.sql`SELECT "id", "email", "locale", "timezone", "tokenVersion", "passwordHash", "emailVerifiedAt", "isGuest"
               FROM "User" WHERE "id" = ${userId} FOR UPDATE`,
  );
  return rows[0] ?? null;
}

/** Vrai pour une violation d'unicité (P2002) : adresse prise pendant la requête. */
export function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}
