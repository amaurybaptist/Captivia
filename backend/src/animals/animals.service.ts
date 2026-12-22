import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import {
  ArchiveReason,
  CreateAnimalDto,
  UpdateAnimalDto,
} from './dto/animal.dto';
import { queueAccountWrites } from '../common/helpers/account-queue';
import { rethrowGone } from '../common/helpers/record-gone';
import { calendarDate } from '../common/dto/field-rules';
import { ensureAnimalOwnership } from '../common/helpers/ownership.helper';
import {
  effectivePremium,
  entitledSubscriptionsSelect,
} from '../common/operators';
import { EntitlementService } from '../entitlement/entitlement.service';
import { PaginationQueryDto, toPage } from '../common/dto/pagination-query.dto';
import { ensureNotGuest } from '../common/guest';
import { SpeciesCatalogService } from '../species/species-catalog.service';
import { assertLineage, type LineageState } from './lineage';

/**
 * D-16 : le carnet de santé est complet pour tous ; la seule limite de l'offre gratuite est le
 * nombre d'animaux. Invité et compte gratuit : 1 animal ; Premium (compte + abonnement) : plusieurs.
 * Un animal archivé (décédé, confié) ne compte pas : son carnet reste lisible sans prendre la place.
 */
export const FREE_ANIMAL_LIMIT = 1;

/** Code de la 403 « limite d'animaux atteinte » (le client propose compte et/ou Premium). */
export const ANIMAL_LIMIT_CODE = 'ANIMAL_LIMIT';

/** Code de la 409 « animal archivé » : son carnet se lit et s'exporte, on n'y ajoute plus rien. */
export const ANIMAL_ARCHIVED_CODE = 'ANIMAL_ARCHIVED';

/** Locales supportées pour construire l'URL publique (liste blanche, défaut : fr). */
export const PUBLIC_LINK_LOCALES = [
  'fr',
  'en',
  'es',
  'de',
  'it',
  'pt',
] as const;

/** Slug public : base64url, 10 à 64 caractères (les anciens slugs font 16 caractères alphanumériques). */
export const PUBLIC_SLUG_PATTERN = /^[A-Za-z0-9_-]{10,64}$/;

export interface PublicLinkState {
  enabled: boolean;
  showHealth: boolean;
  slug: string | null;
  url: string | null;
}

/** Premium effectif : rôle opérateur, activation manuelle ou abonnement store non échu (common/operators). */
export const isEffectivelyPremium = effectivePremium;

/** URL de base publique, construite côté serveur uniquement (jamais depuis le client). */
function publicWebBaseUrl(): string {
  const raw =
    (process.env.PUBLIC_WEB_URL || process.env.FRONTEND_URL || '').trim() ||
    'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

function normalizePublicLocale(locale?: string): string {
  const l = (locale || '').trim().toLowerCase();
  return (PUBLIC_LINK_LOCALES as readonly string[]).includes(l) ? l : 'fr';
}

function generatePublicSlug(): string {
  // 18 octets aléatoires = 144 bits, 24 caractères base64url
  return randomBytes(18).toString('base64url');
}

const PARENT_SELECT = {
  id: true,
  name: true,
  sex: true,
  photos: true,
} as const;

/**
 * Les photos sont stockées en data URL (jusqu'à 3 Mo par animal) : une liste ou un parent n'en montre
 * qu'une, les autres ne quittent pas le serveur. La fiche de l'animal garde les siennes.
 */
const withFirstPhoto = <T extends { photos: string[] }>(animal: T): T => ({
  ...animal,
  photos: animal.photos.slice(0, 1),
});
const withLightParents = <
  P extends { photos: string[] },
  T extends { father?: P | null; mother?: P | null },
>(
  animal: T,
): T => ({
  ...animal,
  ...(animal.father ? { father: withFirstPhoto(animal.father) } : {}),
  ...(animal.mother ? { mother: withFirstPhoto(animal.mother) } : {}),
});
/** Champs qui décident de la cohérence d'une famille. */
const LINEAGE_SELECT = {
  speciesId: true,
  birthDate: true,
  sex: true,
  fatherId: true,
  motherId: true,
} as const;
type LineageFields = Pick<
  LineageState,
  'speciesId' | 'birthDate' | 'sex' | 'fatherId' | 'motherId'
>;
const LINEAGE_FIELDS = Object.keys(LINEAGE_SELECT) as (keyof LineageFields)[];

/** Code de la 400 « référence inconnue » (espèce ou parent supprimé entre-temps). */
export const ANIMAL_REFERENCE_CODE = 'SPECIES_NOT_FOUND';

/**
 * Échec de clé étrangère Prisma (P2003) → 400 explicite avec un `code` (jamais une 500) :
 * l'espèce (ou un parent) a disparu entre la vérification et l'écriture.
 */
function rethrowForeignKeyError(error: unknown): never {
  if ((error as { code?: string })?.code === 'P2003') {
    const raw = (error as { meta?: { field_name?: unknown } }).meta?.field_name;
    const field = typeof raw === 'string' ? raw : '';
    throw new BadRequestException({
      statusCode: 400,
      code: field.includes('speciesId')
        ? ANIMAL_REFERENCE_CODE
        : 'INVALID_REFERENCE',
      message: 'Unknown reference.',
    });
  }
  throw error;
}

const gone = rethrowGone('Animal not found');

@Injectable()
export class AnimalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entitlement: EntitlementService,
    private readonly speciesCatalog: SpeciesCatalogService,
  ) {}

  async create(userId: string, createAnimalDto: CreateAnimalDto) {
    // Espèce absente du catalogue (choisie dans le repli GBIF) : fiche minimale créée depuis
    // GBIF, ou 400 explicite avec un `code` — jamais une 500 de clé étrangère (audit 5).
    await this.speciesCatalog.ensureSpecies(createAnimalDto.speciesId);
    return this.prisma
      .$transaction(async (tx) => {
        await queueAccountWrites(tx, userId);
        await this.assertAnimalSlot(tx, userId);

        // Module F — parenté vérifiée avant écriture
        await assertLineage(
          tx,
          {
            ownerId: userId,
            speciesId: createAnimalDto.speciesId,
            birthDate: createAnimalDto.birthDate
              ? calendarDate(createAnimalDto.birthDate)
              : null,
            sex: createAnimalDto.sex ?? null,
            fatherId: createAnimalDto.fatherId ?? null,
            motherId: createAnimalDto.motherId ?? null,
          },
          null,
        );

        return tx.animal.create({
          data: {
            userId,
            speciesId: createAnimalDto.speciesId,
            name: createAnimalDto.name,
            birthDate: createAnimalDto.birthDate
              ? calendarDate(createAnimalDto.birthDate)
              : null,
            sex: createAnimalDto.sex || null,
            photos: createAnimalDto.photos || [],
            notes: createAnimalDto.notes || null,
            identificationNumber: createAnimalDto.identificationNumber ?? null,
            identificationType: createAnimalDto.identificationNumber
              ? (createAnimalDto.identificationType ?? null)
              : null,
            sterilized: createAnimalDto.sterilized ?? null,
            distinctiveMarks: createAnimalDto.distinctiveMarks ?? null,
            allergies: createAnimalDto.allergies ?? null,
            fatherId: createAnimalDto.fatherId ?? null,
            motherId: createAnimalDto.motherId ?? null,
            groupName: createAnimalDto.groupName ?? null,
          },
          include: {
            father: { select: PARENT_SELECT },
            mother: { select: PARENT_SELECT },
          },
        });
      })
      .then(withLightParents)
      .catch(rethrowForeignKeyError);
  }

  /**
   * Vérifie, sous verrou de la ligne du compte, qu'il reste une place d'animal (création et
   * réactivation). Le verrou sérialise les demandes concurrentes : sans lui, deux requêtes
   * parallèles liraient le même compteur et dépasseraient la limite gratuite.
   */
  private async assertAnimalSlot(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<void> {
    const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE
      `;
    if (!locked || locked.length === 0) {
      throw new NotFoundException('User not found');
    }
    const user = await tx.user.findUnique({
      where: { id: userId },
      include: {
        _count: { select: { animals: { where: { archivedAt: null } } } },
      },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Plusieurs animaux = compte ET Premium : un invité reste à 1 animal quoi qu'il arrive.
    if (
      user._count.animals >= FREE_ANIMAL_LIMIT &&
      (user.isGuest ||
        (!isEffectivelyPremium(user) &&
          // Abonnement store (W6-08) : requête unique dans la transaction verrouillée.
          !(await this.entitlement.isPremium(userId, tx))))
    ) {
      throw new ForbiddenException({
        statusCode: 403,
        code: ANIMAL_LIMIT_CODE,
        message: user.isGuest
          ? 'Free users can only have 1 animal. Create an account, then subscribe to Premium for more animals.'
          : 'Free users can only have 1 animal. Upgrade to premium for unlimited animals.',
      });
    }
  }

  /** Existence et appartenance, sans charger l'animal (ses photos peuvent peser plusieurs Mo). */
  async assertOwned(
    id: string,
    userId: string,
    client: Prisma.TransactionClient = this.prisma,
  ): Promise<{ archivedAt: Date | null }> {
    const animal = await client.animal.findUnique({
      where: { id },
      select: { userId: true, archivedAt: true },
    });
    if (!animal) {
      throw new NotFoundException('Animal not found');
    }
    if (animal.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }
    return { archivedAt: animal.archivedAt ?? null };
  }

  /** Comme `assertOwned`, et refuse d'écrire dans le carnet d'un animal archivé (409). */
  async assertWritable(
    id: string,
    userId: string,
    client: Prisma.TransactionClient = this.prisma,
  ): Promise<void> {
    const { archivedAt } = await this.assertOwned(id, userId, client);
    if (archivedAt) {
      throw new ConflictException({
        statusCode: 409,
        code: ANIMAL_ARCHIVED_CODE,
        message: 'This animal is archived: its record is read-only.',
      });
    }
  }

  /**
   * Modification d'une fiche dont la règle porte sur plusieurs champs : relue et écrite dans la
   * file du compte, sinon deux modifications partielles se valident chacune sur l'ancien état.
   */
  async editRecord<T>(
    id: string,
    userId: string,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await queueAccountWrites(tx, userId);
      await this.assertWritable(id, userId, tx);
      return work(tx);
    });
  }

  /**
   * Archive l'animal : il sort du quotidien (agenda, rappels, limite gratuite) et son carnet reste
   * lisible. Rejouable : un animal déjà archivé garde sa date, seul le motif change.
   */
  async archive(id: string, userId: string, reason: ArchiveReason) {
    return this.prisma
      .$transaction(async (tx) => {
        await queueAccountWrites(tx, userId);
        const { archivedAt } = await this.assertOwned(id, userId, tx);
        return tx.animal.update({
          where: { id },
          data: {
            archiveReason: reason,
            ...(archivedAt ? {} : { archivedAt: new Date() }),
          },
          select: { id: true, archivedAt: true, archiveReason: true },
        });
      })
      .catch(gone);
  }

  /** Réactive l'animal, s'il reste une place (même règle et même verrou qu'à la création). */
  async unarchive(id: string, userId: string) {
    const { archivedAt } = await this.assertOwned(id, userId);
    const select = {
      id: true,
      archivedAt: true,
      archiveReason: true,
    } as const;
    if (!archivedAt) {
      return this.prisma.animal.findUniqueOrThrow({ where: { id }, select });
    }
    return this.prisma
      .$transaction(async (tx) => {
        await queueAccountWrites(tx, userId);
        // Relu sous verrou : un double appui réactive une fois, le second appel répond comme le premier.
        const current = await tx.animal.findUniqueOrThrow({
          where: { id },
          select,
        });
        if (!current.archivedAt) return current;
        await this.assertAnimalSlot(tx, userId);
        return tx.animal.update({
          where: { id },
          data: { archivedAt: null, archiveReason: null },
          select,
        });
      })
      .catch(gone);
  }

  async findAll(userId: string, page?: PaginationQueryDto) {
    const animals = await this.prisma.animal.findMany({
      where: { userId },
      include: {
        routines: {
          where: { active: true },
          orderBy: { createdAt: 'desc' },
        },
        father: { select: PARENT_SELECT },
        mother: { select: PARENT_SELECT },
        // Sert à proposer en parents les races et espèces proches, pas seulement la même fiche.
        speciesProfile: {
          select: {
            commonNameFr: true,
            scientificName: true,
            subcategory: true,
          },
        },
        _count: {
          select: {
            routines: true,
            history: true,
          },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      ...toPage(page),
    });
    return animals.map((animal) => withLightParents(withFirstPhoto(animal)));
  }

  async findOne(id: string, userId: string) {
    const animal = await this.prisma.animal.findUnique({
      where: { id },
      include: {
        routines: {
          orderBy: { createdAt: 'desc' },
        },
        history: {
          orderBy: { doneAt: 'desc' },
          take: 50,
        },
        father: { select: PARENT_SELECT },
        mother: { select: PARENT_SELECT },
      },
    });

    if (!animal) {
      throw new NotFoundException('Animal not found');
    }

    if (animal.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    return withLightParents(animal);
  }

  async update(id: string, userId: string, updateAnimalDto: UpdateAnimalDto) {
    await this.assertOwned(id, userId);

    const updateData: Partial<{
      speciesId: number;
      name: string;
      birthDate: Date | null;
      sex: string | null;
      photos: string[];
      notes: string | null;
      fatherId: string | null;
      motherId: string | null;
      groupName: string | null;
      identificationNumber: string | null;
      identificationType: string | null;
      sterilized: boolean | null;
      distinctiveMarks: string | null;
      allergies: string | null;
    }> = {};

    if (updateAnimalDto.speciesId !== undefined) {
      await this.speciesCatalog.ensureSpecies(updateAnimalDto.speciesId);
      updateData.speciesId = updateAnimalDto.speciesId;
    }
    if (updateAnimalDto.name !== undefined) {
      updateData.name = updateAnimalDto.name;
    }
    if (updateAnimalDto.birthDate !== undefined) {
      updateData.birthDate = updateAnimalDto.birthDate
        ? calendarDate(updateAnimalDto.birthDate)
        : null;
    }
    if (updateAnimalDto.sex !== undefined) {
      updateData.sex = updateAnimalDto.sex;
    }
    if (updateAnimalDto.photos !== undefined) {
      updateData.photos = updateAnimalDto.photos;
    }
    if (updateAnimalDto.notes !== undefined) {
      updateData.notes = updateAnimalDto.notes;
    }

    for (const field of [
      'identificationNumber',
      'identificationType',
      'distinctiveMarks',
      'allergies',
    ] as const) {
      if (updateAnimalDto[field] !== undefined) {
        updateData[field] = updateAnimalDto[field];
      }
    }
    // Le type décrit le numéro : effacé avec lui, et jamais posé seul.
    const typeAlone =
      !!updateData.identificationType &&
      updateData.identificationNumber === undefined &&
      !(
        await this.prisma.animal.findUnique({
          where: { id },
          select: { identificationNumber: true },
        })
      )?.identificationNumber;
    if (updateData.identificationNumber === null || typeAlone) {
      updateData.identificationType = null;
    }
    if (updateAnimalDto.sterilized !== undefined) {
      updateData.sterilized = updateAnimalDto.sterilized;
    }

    // Module F — parenté (null = effacer le lien)
    if (updateAnimalDto.fatherId !== undefined) {
      updateData.fatherId = updateAnimalDto.fatherId;
    }
    if (updateAnimalDto.motherId !== undefined) {
      updateData.motherId = updateAnimalDto.motherId;
    }
    if (updateAnimalDto.groupName !== undefined) {
      updateData.groupName = updateAnimalDto.groupName ?? null;
    }

    const write = async (client: Prisma.TransactionClient) =>
      withLightParents(
        await client.animal.update({
          where: { id },
          data: updateData,
          include: {
            father: { select: PARENT_SELECT },
            mother: { select: PARENT_SELECT },
          },
        }),
      );

    const touchesLineage = LINEAGE_FIELDS.some(
      (field) => updateData[field] !== undefined,
    );
    if (!touchesLineage) return write(this.prisma).catch(gone);

    // Filiation relue et vérifiée sous verrou : deux liens posés en même temps (A père de B, B père
    // de A) se valideraient sinon l'un et l'autre.
    return this.prisma
      .$transaction(async (tx) => {
        await queueAccountWrites(tx, userId);
        const fresh = await tx.animal.findUniqueOrThrow({
          where: { id },
          select: LINEAGE_SELECT,
        });
        const before = { ...fresh, animalId: id, ownerId: userId };
        const pick = <K extends keyof LineageFields>(
          field: K,
        ): LineageFields[K] =>
          updateData[field] === undefined ? before[field] : updateData[field];
        await assertLineage(
          tx,
          {
            ...before,
            speciesId: pick('speciesId'),
            birthDate: pick('birthDate'),
            sex: pick('sex'),
            fatherId: pick('fatherId'),
            motherId: pick('motherId'),
          },
          before,
        );
        return write(tx);
      })
      .catch(gone)
      .catch(rethrowForeignKeyError);
  }

  /** Module F — portée : animaux dont fatherId ou motherId == id. */
  async getOffspring(id: string, userId: string, page?: PaginationQueryDto) {
    await ensureAnimalOwnership(this.prisma, id, userId);

    const offspring = await this.prisma.animal.findMany({
      where: { userId, OR: [{ fatherId: id }, { motherId: id }] },
      select: {
        id: true,
        name: true,
        sex: true,
        birthDate: true,
        photos: true,
        fatherId: true,
        motherId: true,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      ...toPage(page),
    });
    return offspring.map(withFirstPhoto);
  }

  async remove(id: string, userId: string) {
    await ensureAnimalOwnership(this.prisma, id, userId);

    return this.prisma.animal
      .delete({
        where: { id },
      })
      .catch(gone);
  }

  private buildPublicUrl(slug: string, locale?: string): string {
    return `${publicWebBaseUrl()}/${normalizePublicLocale(locale)}/animal-public/${slug}`;
  }

  private toPublicLinkState(
    animal: {
      publicEnabled: boolean;
      publicShowHealth: boolean;
      publicSlug: string | null;
    },
    locale?: string,
  ): PublicLinkState {
    return {
      enabled: animal.publicEnabled,
      showHealth: animal.publicShowHealth,
      slug: animal.publicSlug,
      url: animal.publicSlug
        ? this.buildPublicUrl(animal.publicSlug, locale)
        : null,
    };
  }

  private async assertPremium(userId: string): Promise<void> {
    // Mode invité : publier une page publique exige un compte (403 GUEST_ACCOUNT, avant tout).
    const account = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { isGuest: true },
    });
    ensureNotGuest(account, 'public_link');
    if (!(await this.entitlement.isPremium(userId))) {
      throw new ForbiddenException(
        'Premium subscription required to share a public page for your animal.',
      );
    }
    // W2-04 : publier une page publique exige une adresse e-mail vérifiée.
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { emailVerifiedAt: true },
    });
    if (!user?.emailVerifiedAt) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'EMAIL_NOT_VERIFIED',
        message:
          'Verify your email address before sharing a public page for your animal.',
      });
    }
  }

  private async readPublicLinkState(
    animalId: string,
    locale?: string,
  ): Promise<PublicLinkState> {
    const fresh = await this.prisma.animal.findUnique({
      where: { id: animalId },
      select: { publicEnabled: true, publicShowHealth: true, publicSlug: true },
    });
    if (!fresh) throw new NotFoundException('Animal not found');
    return this.toPublicLinkState(fresh, locale);
  }

  /** État du lien public (sans effet de bord : ne crée jamais de slug). */
  async getPublicLink(
    animalId: string,
    userId: string,
    locale?: string,
  ): Promise<PublicLinkState> {
    const animal = await ensureAnimalOwnership(this.prisma, animalId, userId);
    return this.toPublicLinkState(animal, locale);
  }

  /**
   * Active / désactive le partage public et/ou l'affichage des vaccins.
   * Activer exige le premium ; désactiver est toujours possible.
   * Le slug est créé à la première activation. L'URL est construite côté serveur.
   */
  async updatePublicLink(
    animalId: string,
    userId: string,
    input: { enabled?: boolean; showHealth?: boolean },
    locale?: string,
  ): Promise<PublicLinkState> {
    const animal = await ensureAnimalOwnership(this.prisma, animalId, userId);

    // Archivé, l'animal n'a plus de page : rien ne s'y prépare, tout peut s'y couper.
    if (input.enabled === true || input.showHealth === true) {
      await this.assertWritable(animalId, userId);
    }
    if (input.enabled === true) {
      await this.assertPremium(userId);
    }

    const data: { publicEnabled?: boolean; publicShowHealth?: boolean } = {};
    if (input.enabled !== undefined) data.publicEnabled = input.enabled;
    if (input.showHealth !== undefined)
      data.publicShowHealth = input.showHealth;

    if (Object.keys(data).length > 0) {
      await this.prisma.animal.update({ where: { id: animalId }, data });
    }

    // Slug créé à la première activation (updateMany conditionnel : pas d'écrasement concurrent)
    if (input.enabled === true && !animal.publicSlug) {
      await this.assignNewSlug(animalId, false);
    }

    return this.readPublicLinkState(animalId, locale);
  }

  /** Génère un nouveau slug : l'ancien lien (QR imprimé) cesse immédiatement de fonctionner. */
  async regeneratePublicLink(
    animalId: string,
    userId: string,
    locale?: string,
  ): Promise<PublicLinkState> {
    await this.assertWritable(animalId, userId);
    await this.assertPremium(userId);
    await this.assignNewSlug(animalId, true);
    return this.readPublicLinkState(animalId, locale);
  }

  private async assignNewSlug(
    animalId: string,
    replaceExisting: boolean,
  ): Promise<void> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await this.prisma.animal.updateMany({
          where: replaceExisting
            ? { id: animalId }
            : { id: animalId, publicSlug: null },
          data: { publicSlug: generatePublicSlug() },
        });
        return;
      } catch (e) {
        // Collision d'unicité (probabilité négligeable) : on retente avec un autre slug
        if ((e as { code?: string })?.code !== 'P2002' || attempt === 2)
          throw e;
      }
    }
  }

  /**
   * Profil public (QR) — LISTE BLANCHE stricte. Jamais d'id interne, de notes, de details,
   * d'identité du propriétaire, de numéro d'identification ni d'allergies. 404 si le lien est
   * inexistant, désactivé, si l'animal est archivé ou si le premium du propriétaire a expiré.
   */
  async getPublicProfile(slug: string) {
    if (!PUBLIC_SLUG_PATTERN.test(slug)) {
      throw new NotFoundException('Animal not found');
    }

    const animal = await this.prisma.animal.findFirst({
      where: { publicSlug: slug, publicEnabled: true, archivedAt: null },
      select: {
        name: true,
        sex: true,
        birthDate: true,
        photos: true,
        publicShowHealth: true,
        user: {
          select: {
            isPremium: true,
            role: true,
            subscriptions: entitledSubscriptionsSelect(),
          },
        },
        speciesProfile: {
          select: { commonNameFr: true, scientificName: true },
        },
        vaccinations: {
          select: { name: true, date: true },
          orderBy: { date: 'desc' },
          take: 50,
        },
        healthRecords: {
          where: { type: 'vaccine' },
          select: { title: true, date: true },
          orderBy: { date: 'desc' },
          take: 50,
        },
      },
    });

    if (!animal || !isEffectivelyPremium(animal.user)) {
      throw new NotFoundException('Animal not found');
    }

    const result: {
      name: string;
      species: { commonName: string; scientificName: string } | null;
      sex: string | null;
      birthYear: number | null;
      photo: string | null;
      vaccinations?: { name: string; date: Date }[];
    } = {
      name: animal.name,
      species: animal.speciesProfile
        ? {
            commonName: animal.speciesProfile.commonNameFr,
            scientificName: animal.speciesProfile.scientificName,
          }
        : null,
      sex: animal.sex,
      birthYear: animal.birthDate ? animal.birthDate.getUTCFullYear() : null,
      photo: animal.photos?.[0] ?? null,
    };

    if (animal.publicShowHealth) {
      const merged = [
        ...animal.vaccinations.map((v) => ({ name: v.name, date: v.date })),
        ...animal.healthRecords.map((r) => ({ name: r.title, date: r.date })),
      ];
      // Dédoublonnage nom + jour (un vaccin saisi dans les deux carnets)
      const seen = new Set<string>();
      result.vaccinations = merged
        .sort((a, b) => b.date.getTime() - a.date.getTime())
        .filter((v) => {
          const key = `${v.name.trim().toLowerCase()}|${v.date.toISOString().slice(0, 10)}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
    }

    return result;
  }
}
