import { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

/** Signalements ouverts dont le contenu existe encore. */
export const OPEN_CONTENT_REPORTS = {
  status: 'OPEN' as const,
  OR: [{ postId: { not: null } }, { commentId: { not: null } }],
};

/** Un signalement rouvert repart de zéro : ni décision, ni date, ni notification. */
export const REOPENED = {
  status: 'OPEN' as const,
  resolvedAt: null,
  decisionId: null,
  notifiedAt: null,
};

/**
 * Signalements encore ouverts dont le contenu vient de disparaître (supprimé par son auteur, départ
 * de la communauté) : clos sans décision, ils n'attendent plus personne.
 */
export async function closeOrphanReports(
  db: Prisma.TransactionClient | PrismaService,
): Promise<void> {
  await db.communityReport.updateMany({
    where: { status: 'OPEN', postId: null, commentId: null },
    data: { status: 'DISMISSED', resolvedAt: new Date() },
  });
}
