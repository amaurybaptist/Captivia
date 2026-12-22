import { Prisma } from '@prisma/client';
import { REFRESH_REPLAY_GRACE_MS } from './auth.constants';

/**
 * Successeur d'un refresh token consommé, s'il n'a jamais servi et que le délai le permet ; sinon
 * `null`. Un successeur vierge signifie que la réponse de la rotation s'est perdue : l'appareil ne
 * connaît que l'ancien jeton, qui vaut encore preuve de session (renouvellement ET rattachement).
 */
export async function unusedSuccessor(
  tx: Prisma.TransactionClient,
  record: { replacedById: string | null; revokedAt: Date | null },
  isGuest: boolean,
  now: Date,
): Promise<{ id: string } | null> {
  if (!record.replacedById || !record.revokedAt) return null;
  const age = now.getTime() - record.revokedAt.getTime();
  if (!isGuest && age > REFRESH_REPLAY_GRACE_MS) return null;
  return tx.refreshToken.findFirst({
    where: { id: record.replacedById, revokedAt: null, replacedById: null },
    select: { id: true },
  });
}
