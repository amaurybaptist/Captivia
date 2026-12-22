import { UserRole } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

/** Destinataire d'une alerte de modération. */
export interface OperatorContact {
  id: string;
  email: string;
  locale: string | null;
}

/**
 * Opérateurs joignables (rôle OPERATOR, adresse vérifiée). Lu ici, hors du module communauté :
 * celui-ci ne sélectionne l'adresse d'un compte que pour notifier l'auteur d'un contenu ou d'un
 * signalement (`community-separation.spec.ts`).
 */
export async function verifiedOperators(
  prisma: PrismaService,
): Promise<OperatorContact[]> {
  const rows = await prisma.user.findMany({
    where: {
      role: UserRole.OPERATOR,
      emailVerifiedAt: { not: null },
      email: { not: null },
    },
    select: { id: true, email: true, locale: true },
    orderBy: { createdAt: 'asc' },
  });
  return rows.flatMap((r) =>
    r.email ? [{ id: r.id, email: r.email, locale: r.locale }] : [],
  );
}

/** Vrai si un autre opérateur que `userId` peut trancher (rôle et adresse vérifiée). */
export async function hasOtherVerifiedOperator(
  prisma: PrismaService,
  userId: string,
): Promise<boolean> {
  const others = await prisma.user.count({
    where: {
      role: UserRole.OPERATOR,
      emailVerifiedAt: { not: null },
      id: { not: userId },
    },
  });
  return others > 0;
}
