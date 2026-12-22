import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ensureNotGuest } from '../common/guest';
import {
  effectivePremium,
  entitledSubscriptionsSelect,
} from '../common/operators';
import { AnimalsService } from './animals.service';
import {
  dayOf,
  LOST_SELECT,
  PUBLIC_SPECIES_SELECT,
  PublicAnimalService,
  PublicSpecies,
  toPublicSpecies,
} from './public-animal.service';
import { parsePublicContact, PublicContact } from './lost-contact';
import { LostNoticeDto } from './dto/lost-notice.dto';

/** Code de la 400 : ni contact public, ni message relayé possible, l'avis ne servirait à rien. */
export const LOST_CONTACT_REQUIRED_CODE = 'LOST_CONTACT_REQUIRED';

/** État de l'avis, vu par le propriétaire (la photo et le nom viennent de la fiche). */
export interface LostNoticeState {
  active: boolean;
  /** La page publique répond en ce moment (avis en cours, ou lien permanent actif). */
  online: boolean;
  slug: string | null;
  url: string | null;
  since: string | null;
  place: string | null;
  message: string | null;
  contact: PublicContact | null;
  distinctiveMarks: string | null;
  sterilized: boolean;
  identified: boolean;
  /** Le message « J'ai vu cet animal » peut-il arriver au propriétaire ? */
  relay: boolean;
  species: PublicSpecies | null;
}

/** Fonction, pas constante : le filtre des abonnements porte la date du jour. */
const stateSelect = () =>
  ({
    userId: true,
    archivedAt: true,
    publicSlug: true,
    publicEnabled: true,
    ...LOST_SELECT,
    speciesProfile: { select: PUBLIC_SPECIES_SELECT },
    user: {
      select: {
        isGuest: true,
        isPremium: true,
        role: true,
        emailVerifiedAt: true,
        subscriptions: entitledSubscriptionsSelect(),
      },
    },
  }) satisfies Prisma.AnimalSelect;

type AnimalState = Prisma.AnimalGetPayload<{
  select: ReturnType<typeof stateSelect>;
}>;

/**
 * Avis de recherche d'un animal perdu. Ouvert à tout compte, gratuit compris (sécurité de
 * l'animal) ; un invité doit d'abord créer un compte. Tant que l'avis est actif, la page publique
 * répond même sans Premium.
 */
@Injectable()
export class LostNoticeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly animals: AnimalsService,
    private readonly publicAnimals: PublicAnimalService,
  ) {}

  async get(
    animalId: string,
    userId: string,
    locale?: string,
  ): Promise<LostNoticeState> {
    return this.toState(await this.load(animalId, userId), locale);
  }

  /** Publie l'avis ou le remplace en entier. */
  async publish(
    animalId: string,
    userId: string,
    dto: LostNoticeDto,
    locale?: string,
  ): Promise<LostNoticeState> {
    const animal = await this.load(animalId, userId);
    ensureNotGuest(animal.user, 'lost_notice');
    if (animal.archivedAt) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ANIMAL_ARCHIVED',
        message: 'This animal is archived.',
      });
    }
    if (!dto.contact && !this.publicAnimals.canRelay(animal.user)) {
      throw new BadRequestException({
        statusCode: 400,
        code: LOST_CONTACT_REQUIRED_CODE,
        message: 'Add a phone number or an email address, or verify your own.',
      });
    }

    // L'adresse de la page d'abord : un avis publié a toujours un lien à partager.
    await this.animals.ensurePublicSlug(animalId);
    await this.prisma.animal.update({
      where: { id: animalId },
      data: {
        lostSince: new Date(`${dto.since}T00:00:00.000Z`),
        lostPlace: dto.place ?? null,
        lostMessage: dto.message ?? null,
        lostContact: dto.contact ?? null,
        ...(dto.distinctiveMarks !== undefined
          ? { distinctiveMarks: dto.distinctiveMarks }
          : {}),
      },
      select: { id: true },
    });
    return this.get(animalId, userId, locale);
  }

  /** « Il est retrouvé » : tout ce que l'avis rendait public est effacé, pas seulement masqué. */
  async close(
    animalId: string,
    userId: string,
    locale?: string,
  ): Promise<LostNoticeState> {
    await this.load(animalId, userId);
    await this.prisma.animal.update({
      where: { id: animalId },
      data: {
        lostSince: null,
        lostPlace: null,
        lostMessage: null,
        lostContact: null,
      },
      select: { id: true },
    });
    return this.get(animalId, userId, locale);
  }

  private async load(animalId: string, userId: string): Promise<AnimalState> {
    const animal = await this.prisma.animal.findUnique({
      where: { id: animalId },
      select: stateSelect(),
    });
    if (!animal) throw new NotFoundException('Animal not found');
    if (animal.userId !== userId) throw new ForbiddenException('Access denied');
    return animal;
  }

  private toState(animal: AnimalState, locale?: string): LostNoticeState {
    const active = animal.lostSince !== null;
    const permanent = animal.publicEnabled && effectivePremium(animal.user);
    return {
      active,
      online: animal.archivedAt === null && (active || permanent),
      slug: animal.publicSlug,
      url: animal.publicSlug
        ? this.animals.buildPublicUrl(animal.publicSlug, locale)
        : null,
      since: animal.lostSince ? dayOf(animal.lostSince) : null,
      place: animal.lostPlace,
      message: animal.lostMessage,
      contact: parsePublicContact(animal.lostContact),
      distinctiveMarks: animal.distinctiveMarks,
      sterilized: animal.sterilized === true,
      identified: Boolean(animal.identificationNumber),
      relay: this.publicAnimals.canRelay(animal.user),
      species: toPublicSpecies(animal.speciesProfile),
    };
  }
}
