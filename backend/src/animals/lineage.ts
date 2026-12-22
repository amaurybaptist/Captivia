import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { dayKeyOf } from '../common/dto/field-rules';

/** Codes des 400 de parenté : le client affiche le message traduit correspondant. */
export const PARENT_IS_DESCENDANT_CODE = 'PARENT_IS_DESCENDANT';
export const PARENT_BORN_AFTER_CHILD_CODE = 'PARENT_BORN_AFTER_CHILD';
export const SAME_ANIMAL_BOTH_PARENTS_CODE = 'SAME_ANIMAL_BOTH_PARENTS';
export const SEX_CONFLICTS_WITH_OFFSPRING_CODE = 'SEX_CONFLICTS_WITH_OFFSPRING';
export const LINEAGE_SPECIES_MISMATCH_CODE = 'LINEAGE_SPECIES_MISMATCH';

/** Ce qui décide de la cohérence d'une famille ; `animalId` absent : animal en cours de création. */
export interface LineageState {
  animalId?: string;
  ownerId: string;
  speciesId: number;
  birthDate: Date | null;
  sex: string | null;
  fatherId: string | null;
  motherId: string | null;
}

type LineageClient = Pick<
  Prisma.TransactionClient,
  'animal' | 'speciesProfile' | '$queryRaw'
>;

const ROLES = [
  { key: 'fatherId', sex: 'male', message: 'Father must be a male animal' },
  { key: 'motherId', sex: 'female', message: 'Mother must be a female animal' },
] as const;

const RELATIVE_SELECT = {
  userId: true,
  sex: true,
  birthDate: true,
  speciesProfile: { select: { category: true } },
} as const;

const refuse = (code: string, message: string) =>
  new BadRequestException({ statusCode: 400, code, message });

function assertBornBefore(parent: Date | null, child: Date | null) {
  if (parent && child && dayKeyOf(parent) > dayKeyOf(child)) {
    throw refuse(
      PARENT_BORN_AFTER_CHILD_CODE,
      'A parent cannot be born after its offspring.',
    );
  }
}

/** Deux espèces, voire deux genres, peuvent se croiser ; un mammifère et un reptile, non. */
function assertSameClass(a: string | undefined, b: string | undefined) {
  if (a && b && a.trim().toLowerCase() !== b.trim().toLowerCase()) {
    throw refuse(
      LINEAGE_SPECIES_MISMATCH_CODE,
      'Linked parents and offspring must belong to the same class.',
    );
  }
}

/** L'animal figure-t-il parmi les ascendants de `parentId` ? `UNION` écarte les doublons : la remontée s'arrête même sur une boucle déjà enregistrée. */
async function descendsFrom(
  prisma: LineageClient,
  parentId: string,
  animalId: string,
): Promise<boolean> {
  const found = await prisma.$queryRaw<{ id: string }[]>`
    WITH RECURSIVE ancestors(id) AS (
      SELECT ${parentId}::text
      UNION
      SELECT parent.id
      FROM ancestors
      JOIN "Animal" child ON child."id" = ancestors.id
      CROSS JOIN LATERAL (VALUES (child."fatherId"), (child."motherId")) AS parent(id)
      WHERE parent.id IS NOT NULL
    )
    SELECT id FROM ancestors WHERE id = ${animalId} LIMIT 1
  `;
  return found.length > 0;
}

/**
 * Vérifie une famille avant écriture. Un parent nouvellement choisi doit appartenir au même compte,
 * avoir un sexe compatible (inconnu accepté) et ne pas descendre de l'animal. Naissance et classe
 * sont comparées dès que l'un des deux côtés change, petits compris. Un lien ancien et resté tel
 * quel n'est pas rejugé : il ne doit pas bloquer la correction d'un autre champ.
 */
export async function assertLineage(
  prisma: LineageClient,
  next: LineageState,
  before: LineageState | null,
): Promise<void> {
  const speciesChanged = !!before && before.speciesId !== next.speciesId;
  const birthChanged =
    !!before &&
    (before.birthDate && dayKeyOf(before.birthDate)) !==
      (next.birthDate && dayKeyOf(next.birthDate));

  const sexChanged = !!before && before.sex !== next.sex;

  if (
    next.fatherId &&
    next.fatherId === next.motherId &&
    (before?.fatherId !== next.fatherId || before?.motherId !== next.motherId)
  ) {
    throw refuse(
      SAME_ANIMAL_BOTH_PARENTS_CODE,
      'The same animal cannot be both father and mother.',
    );
  }

  let category: Promise<string | undefined> | undefined;
  const ownCategory = () =>
    (category ??= prisma.speciesProfile
      .findUnique({
        where: { speciesId: next.speciesId },
        select: { category: true },
      })
      .then((species) => species?.category));

  for (const { key, sex, message } of ROLES) {
    const parentId = next[key];
    if (!parentId) continue;
    const linked = !before || before[key] !== parentId;
    if (!linked && !speciesChanged && !birthChanged) continue;
    if (parentId === next.animalId) {
      throw new BadRequestException('An animal cannot be its own parent');
    }

    const parent = await prisma.animal.findUnique({
      where: { id: parentId },
      select: RELATIVE_SELECT,
    });
    if (linked) {
      if (!parent || parent.userId !== next.ownerId) {
        throw new BadRequestException('Parent must belong to the same owner');
      }
      if (parent.sex && parent.sex !== 'unknown' && parent.sex !== sex) {
        throw new BadRequestException(message);
      }
      if (
        next.animalId &&
        (await descendsFrom(prisma, parentId, next.animalId))
      ) {
        throw refuse(
          PARENT_IS_DESCENDANT_CODE,
          'A descendant cannot be chosen as a parent.',
        );
      }
    }
    if (!parent) continue;
    if (linked || birthChanged) {
      assertBornBefore(parent.birthDate, next.birthDate);
    }
    if (linked || speciesChanged) {
      assertSameClass(parent.speciesProfile?.category, await ownCategory());
    }
  }

  if (sexChanged && next.animalId) {
    const contradicted =
      next.sex === 'female'
        ? { fatherId: next.animalId }
        : next.sex === 'male'
          ? { motherId: next.animalId }
          : null;
    if (
      contradicted &&
      (await prisma.animal.findFirst({
        where: contradicted,
        select: { id: true },
      }))
    ) {
      throw refuse(
        SEX_CONFLICTS_WITH_OFFSPRING_CODE,
        'This animal is linked as a parent in a role its new sex rules out.',
      );
    }
  }

  if (!next.animalId || (!speciesChanged && !birthChanged)) return;
  const offspring = await prisma.animal.findMany({
    where: { OR: [{ fatherId: next.animalId }, { motherId: next.animalId }] },
    select: RELATIVE_SELECT,
  });
  for (const child of offspring) {
    if (birthChanged) assertBornBefore(next.birthDate, child.birthDate);
    if (speciesChanged) {
      assertSameClass(child.speciesProfile?.category, await ownCategory());
    }
  }
}
