import { Prisma } from '@prisma/client';

/**
 * Met en file, jusqu'à la fin de la transaction, les écritures d'un même compte dont la règle porte
 * sur plusieurs lignes ou plusieurs champs. Verrou consultatif : aucune ligne n'est retenue, donc
 * aucun ordre à respecter avec les transactions qui modifient le compte pour une autre raison.
 */
export async function queueAccountWrites(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<void> {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))::text`;
}
