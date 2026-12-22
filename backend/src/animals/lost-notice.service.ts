import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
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
import {
  dueChecks,
  eraseLostNotice,
  isCheckDue,
  isNoticeOnline,
  LOST_CHECK_TYPE,
  offlineAt,
  renewLostCheck,
} from './lost-notice.policy';
import { renderLostCheck } from './lost-check.mail';

/** Code de la 400 : ni contact public, ni message relayé possible, l'avis ne servirait à rien. */
export const LOST_CONTACT_REQUIRED_CODE = 'LOST_CONTACT_REQUIRED';
/** Code de la 409 : rien à confirmer, l'avis a été retiré (autre appareil, animal retrouvé). */
export const LOST_NOTICE_MISSING_CODE = 'LOST_NOTICE_MISSING';

/** E-mails « Toujours perdu ? » par exécution ; le reste part le lendemain. */
const MAX_CHECKS_PER_RUN = 200;

/** État de l'avis, vu par le propriétaire (la photo et le nom viennent de la fiche). */
export interface LostNoticeState {
  /** Avis publié et visible de tous. */
  active: boolean;
  /** Avis resté sans réponse : plus public, gardé en brouillon avec tous ses champs. */
  lapsed: boolean;
  /** « Toujours perdu ? » est à demander. */
  askStillLost: boolean;
  /** Jour où l'avis sort de la page publique sans nouvelle confirmation (AAAA-MM-JJ). */
  onlineUntil: string | null;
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
  /** Faux si aucun e-mail ne part de ce serveur : le message relayé n'est même pas proposé. */
  relayOffered: boolean;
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
  private readonly logger = new Logger(LostNoticeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly animals: AnimalsService,
    private readonly publicAnimals: PublicAnimalService,
    private readonly mail: MailService,
  ) {}

  async get(animalId: string, userId: string): Promise<LostNoticeState> {
    return this.toState(await this.load(animalId, userId));
  }

  /** Publie l'avis ou le remplace en entier. */
  async publish(
    animalId: string,
    userId: string,
    dto: LostNoticeDto,
  ): Promise<LostNoticeState> {
    const animal = await this.load(animalId, userId);
    this.ensurePublishable(animal, dto.contact);

    // L'adresse de la page d'abord : un avis publié a toujours un lien à partager.
    await this.animals.ensurePublicSlug(animalId);
    await this.prisma.$transaction(async (tx) => {
      await tx.animal.update({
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
      await renewLostCheck(tx, animalId, userId);
    });
    return this.get(animalId, userId);
  }

  /** « Toujours perdu » : l'avis repart pour une période, ou revient en ligne tel quel. */
  async confirm(animalId: string, userId: string): Promise<LostNoticeState> {
    const animal = await this.load(animalId, userId);
    if (!animal.lostSince) this.throwMissing();
    this.ensurePublishable(animal, animal.lostContact);
    await this.prisma.$transaction(async (tx) => {
      // Retiré ou archivé entre-temps : rien à prolonger.
      const kept = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "Animal"
        WHERE "id" = ${animalId} AND "lostSince" IS NOT NULL AND "archivedAt" IS NULL
        FOR UPDATE`;
      if (kept.length === 0) this.throwMissing();
      await renewLostCheck(tx, animalId, userId);
    });
    return this.get(animalId, userId);
  }

  /** « Il est retrouvé » : tout ce que l'avis rendait public est effacé, pas seulement masqué. */
  async close(animalId: string, userId: string): Promise<LostNoticeState> {
    await this.load(animalId, userId);
    await this.prisma.$transaction((tx) => eraseLostNotice(tx, animalId));
    return this.get(animalId, userId);
  }

  /**
   * Maintenance quotidienne : demande « Toujours perdu ? » par e-mail, une seule fois par période.
   * `notifiedAt` est posé avant l'envoi (aucun doublon entre deux instances) et retiré si l'envoi
   * échoue, pour réessayer le lendemain. Renvoie le nombre d'e-mails partis.
   */
  async askStillLost(now: Date = new Date()): Promise<number> {
    const checks = await this.prisma.notificationEvent.findMany({
      where: {
        type: LOST_CHECK_TYPE,
        scheduledAt: dueChecks(now),
        notifiedAt: null,
        animal: { lostSince: { not: null }, archivedAt: null },
        user: { emailVerifiedAt: { not: null } },
      },
      orderBy: { scheduledAt: 'asc' },
      take: MAX_CHECKS_PER_RUN,
      select: {
        id: true,
        scheduledAt: true,
        animal: { select: { id: true, name: true } },
        user: { select: { email: true, locale: true, emailVerifiedAt: true } },
      },
    });
    let sent = 0;
    for (const { id, scheduledAt, animal, user } of checks) {
      if (!animal || !user.email || !this.publicAnimals.canRelay(user)) {
        continue;
      }
      // Confirmé ou retiré depuis la lecture : l'échéance a changé, rien à demander.
      const claimed = await this.prisma.notificationEvent.updateMany({
        where: { id, scheduledAt, notifiedAt: null },
        data: { notifiedAt: now },
      });
      if (claimed.count !== 1) continue;
      const result = await this.mail.send({
        to: user.email,
        ...renderLostCheck(user.locale, {
          animalName: animal.name,
          offlineAt: offlineAt({
            lostSince: scheduledAt,
            notificationEvents: [{ scheduledAt }],
          })!,
          sheetUrl: this.animals.buildAppUrl(
            `/mes-animaux/${animal.id}#avis`,
            user.locale,
          ),
        }),
      });
      if (result.sent) {
        sent++;
        continue;
      }
      await this.prisma.notificationEvent.updateMany({
        where: { id, scheduledAt, notifiedAt: now },
        data: { notifiedAt: null },
      });
      this.logger.warn('E-mail « Toujours perdu ? » non parti, à reprendre.');
    }
    return sent;
  }

  private throwMissing(): never {
    throw new ConflictException({
      statusCode: 409,
      code: LOST_NOTICE_MISSING_CODE,
      message: 'There is no lost notice to confirm.',
    });
  }

  private ensurePublishable(
    animal: AnimalState,
    contact: string | null | undefined,
  ): void {
    ensureNotGuest(animal.user, 'lost_notice');
    if (animal.archivedAt) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ANIMAL_ARCHIVED',
        message: 'This animal is archived.',
      });
    }
    if (!contact && !this.publicAnimals.canRelay(animal.user)) {
      throw new BadRequestException({
        statusCode: 400,
        code: LOST_CONTACT_REQUIRED_CODE,
        message: 'Add a phone number or an email address, or verify your own.',
      });
    }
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

  private toState(animal: AnimalState): LostNoticeState {
    const kept = animal.archivedAt === null;
    const active = kept && isNoticeOnline(animal);
    const end = active ? offlineAt(animal) : null;
    const permanent = animal.publicEnabled && effectivePremium(animal.user);
    return {
      active,
      lapsed: kept && animal.lostSince !== null && !active,
      askStillLost: active && isCheckDue(animal),
      onlineUntil: end ? dayOf(end) : null,
      online: kept && (active || permanent),
      slug: animal.publicSlug,
      url: animal.publicSlug
        ? this.animals.buildPublicUrl(animal.publicSlug)
        : null,
      since: animal.lostSince ? dayOf(animal.lostSince) : null,
      place: animal.lostPlace,
      message: animal.lostMessage,
      contact: parsePublicContact(animal.lostContact),
      distinctiveMarks: animal.distinctiveMarks,
      sterilized: animal.sterilized === true,
      identified: Boolean(animal.identificationNumber),
      relay: this.publicAnimals.canRelay(animal.user),
      relayOffered: this.publicAnimals.mailDelivers,
      species: toPublicSpecies(animal.speciesProfile),
    };
  }
}
