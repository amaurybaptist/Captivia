import {
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { speciesGroup } from '../species/species-groups';
import { MailService } from '../mail/mail.service';
import {
  effectivePremium,
  entitledSubscriptionsSelect,
} from '../common/operators';
import { createRateLimiter } from '../common/guards/rate-limit.guard';
import { AnimalsService, PUBLIC_SLUG_PATTERN } from './animals.service';
import { parsePublicContact, PublicContact } from './lost-contact';
import { renderSighting } from './sighting.mail';
import { SightingDto } from './dto/lost-notice.dto';
import { isNoticeOnline, LOST_CHECK_SELECT } from './lost-notice.policy';

/** Avis de recherche tel que le voit une personne qui a trouvé l'animal. */
export interface PublicLostNotice {
  /** Jour de la disparition (AAAA-MM-JJ). */
  since: string;
  place: string | null;
  message: string | null;
  contact: PublicContact | null;
  distinctiveMarks: string | null;
  /** Vrai seulement s'il est renseigné : un animal non stérilisé n'est jamais signalé comme tel. */
  sterilized: boolean;
  /** Puce, tatouage ou bague enregistré. Le numéro, preuve de propriété, n'est jamais publié. */
  identified: boolean;
  /** « J'ai vu cet animal » : un message peut être relayé au propriétaire. */
  relay: boolean;
}

export interface PublicSpecies {
  commonName: string;
  scientificName: string;
  category: string;
  /** Animal courant (« dog ») ou, à défaut, la catégorie : silhouette sans photo. */
  group: string;
  /** Noms courants sourcés, par langue (hors français). */
  names: Record<string, string>;
}

export interface PublicAnimalProfile {
  name: string;
  species: PublicSpecies | null;
  sex: string | null;
  birthYear: number | null;
  photo: string | null;
  /** Photo laissée de côté (`photo=0`), à demander ensuite : le contact n'attend pas l'image. */
  photoLater?: true;
  vaccinations?: { name: string; date: Date }[];
  /** Présent uniquement pendant un avis de recherche. */
  lost?: PublicLostNotice;
}

/** Messages relayés à un même propriétaire, toutes personnes confondues, par heure. */
export const SIGHTING_LIMIT_PER_ANIMAL = 10;
/** Et par jour : une boîte de réception reste utilisable même si quelqu'un s'acharne. */
export const SIGHTING_DAILY_LIMIT_PER_ANIMAL = 40;

/** Code de la 503 : l'e-mail n'est pas parti, la personne doit le savoir. */
export const SIGHTING_NOT_SENT_CODE = 'SIGHTING_NOT_SENT';

export const PUBLIC_SPECIES_SELECT = {
  commonNameFr: true,
  scientificName: true,
  category: true,
  subcategory: true,
  names: { select: { locale: true, name: true } },
} satisfies Prisma.SpeciesProfileSelect;

export function toPublicSpecies(
  profile: Prisma.SpeciesProfileGetPayload<{
    select: typeof PUBLIC_SPECIES_SELECT;
  }> | null,
): PublicSpecies | null {
  if (!profile) return null;
  return {
    commonName: profile.commonNameFr,
    scientificName: profile.scientificName,
    category: profile.category,
    group:
      speciesGroup(profile.scientificName, profile.subcategory) ??
      profile.category,
    names: Object.fromEntries(profile.names.map((n) => [n.locale, n.name])),
  };
}

export const LOST_SELECT = {
  lostSince: true,
  lostPlace: true,
  lostMessage: true,
  lostContact: true,
  distinctiveMarks: true,
  sterilized: true,
  identificationNumber: true,
  notificationEvents: LOST_CHECK_SELECT,
} satisfies Prisma.AnimalSelect;

type LostFields = Prisma.AnimalGetPayload<{ select: typeof LOST_SELECT }>;

/** Jour calendaire (AAAA-MM-JJ) d'une date stockée à minuit UTC. */
export const dayOf = (date: Date): string => date.toISOString().slice(0, 10);

/**
 * Page publique d'un animal (QR code, lien partagé) et relais des messages « J'ai vu cet animal ».
 *
 * La page répond dans deux cas : lien activé par un propriétaire Premium, ou avis de recherche en
 * cours (ouvert à tout compte). Sinon 404, la même réponse que pour un lien qui n'a jamais existé.
 */
@Injectable()
export class PublicAnimalService {
  private readonly perAnimal = createRateLimiter(
    'sighting-animal',
    SIGHTING_LIMIT_PER_ANIMAL,
    60 * 60,
  );
  private readonly perAnimalDaily = createRateLimiter(
    'sighting-animal-day',
    SIGHTING_DAILY_LIMIT_PER_ANIMAL,
    24 * 60 * 60,
  );

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly animals: AnimalsService,
  ) {}

  /**
   * Un message peut-il arriver au propriétaire ? Adresse vérifiée (sinon on écrirait à un inconnu) et
   * envoi d'e-mails configuré : on ne propose jamais un formulaire dont le message se perdrait.
   */
  canRelay(owner: { emailVerifiedAt: Date | null }): boolean {
    return owner.emailVerifiedAt !== null && this.mailDelivers;
  }

  /** Faux en production sans SMTP : confirmer son adresse n'y changerait rien. */
  get mailDelivers(): boolean {
    return !this.mail.simulated || process.env.NODE_ENV !== 'production';
  }

  /** Profil public — LISTE BLANCHE stricte : ni identifiant, ni notes, ni numéro de puce, ni propriétaire. */
  async getProfile(
    slug: string,
    { withPhoto = true }: { withPhoto?: boolean } = {},
  ): Promise<PublicAnimalProfile> {
    if (!PUBLIC_SLUG_PATTERN.test(slug)) {
      throw new NotFoundException('Animal not found');
    }

    const animal = await this.prisma.animal.findFirst({
      where: {
        publicSlug: slug,
        archivedAt: null,
        OR: [{ publicEnabled: true }, { lostSince: { not: null } }],
      },
      select: {
        name: true,
        sex: true,
        birthDate: true,
        photos: true,
        publicEnabled: true,
        publicShowHealth: true,
        ...LOST_SELECT,
        user: {
          select: {
            isPremium: true,
            role: true,
            emailVerifiedAt: true,
            subscriptions: entitledSubscriptionsSelect(),
          },
        },
        speciesProfile: { select: PUBLIC_SPECIES_SELECT },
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

    const permanent =
      animal?.publicEnabled === true && effectivePremium(animal.user);
    const lost = animal ? this.toLostNotice(animal, animal.user) : null;
    if (!animal || (!permanent && !lost)) {
      throw new NotFoundException('Animal not found');
    }

    // Une photo enregistrée dans la fiche pèse plus que tout le reste ; un lien https ne coûte rien.
    const photo = animal.photos?.[0] ?? null;
    const later = !withPhoto && photo?.startsWith('data:') === true;
    const profile: PublicAnimalProfile = {
      name: animal.name,
      species: toPublicSpecies(animal.speciesProfile),
      sex: animal.sex,
      birthYear: animal.birthDate ? animal.birthDate.getUTCFullYear() : null,
      photo: later ? null : photo,
    };
    if (later) profile.photoLater = true;
    if (lost) profile.lost = lost;

    // Les vaccins suivent le lien permanent : un avis seul ne les rend jamais publics.
    if (permanent && animal.publicShowHealth) {
      profile.vaccinations = mergeVaccinations([
        ...animal.vaccinations.map((v) => ({ name: v.name, date: v.date })),
        ...animal.healthRecords.map((r) => ({ name: r.title, date: r.date })),
      ]);
    }

    return profile;
  }

  /** Relaie un message au propriétaire, sans dévoiler son adresse et sans rien conserver. */
  async relaySighting(slug: string, dto: SightingDto): Promise<void> {
    const animal = PUBLIC_SLUG_PATTERN.test(slug)
      ? await this.prisma.animal.findFirst({
          where: {
            publicSlug: slug,
            archivedAt: null,
            lostSince: { not: null },
          },
          select: {
            id: true,
            name: true,
            lostSince: true,
            notificationEvents: LOST_CHECK_SELECT,
            user: {
              select: { email: true, locale: true, emailVerifiedAt: true },
            },
          },
        })
      : null;
    if (
      !animal?.user.email ||
      !isNoticeOnline(animal) ||
      !this.canRelay(animal.user)
    ) {
      throw new NotFoundException('Animal not found');
    }
    // Un robot a rempli le champ invisible : même réponse, rien ne part.
    if (dto.website) return;

    try {
      await this.perAnimal.consume(animal.id);
      await this.perAnimalDaily.consume(animal.id);
    } catch {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: 'Too many messages',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const result = await this.mail.send({
      to: animal.user.email,
      ...renderSighting(animal.user.locale, {
        animalName: animal.name,
        message: dto.message,
        contact: dto.contact ?? null,
        sheetUrl: this.animals.buildAppUrl(
          `/mes-animaux/${animal.id}`,
          animal.user.locale,
        ),
      }),
    });
    if (!result.sent) {
      // Rien n'est arrivé au propriétaire : le message ne compte pas dans sa limite.
      await Promise.all([
        this.perAnimal.reward(animal.id),
        this.perAnimalDaily.reward(animal.id),
      ]).catch(() => undefined);
      throw new ServiceUnavailableException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: SIGHTING_NOT_SENT_CODE,
        message: 'The message could not be sent.',
      });
    }
  }

  private toLostNotice(
    animal: LostFields,
    owner: { emailVerifiedAt: Date | null },
  ): PublicLostNotice | null {
    if (!animal.lostSince || !isNoticeOnline(animal)) return null;
    return {
      since: dayOf(animal.lostSince),
      place: animal.lostPlace,
      message: animal.lostMessage,
      contact: parsePublicContact(animal.lostContact),
      distinctiveMarks: animal.distinctiveMarks,
      sterilized: animal.sterilized === true,
      identified: Boolean(animal.identificationNumber),
      relay: this.canRelay(owner),
    };
  }
}

/** Fusion des deux carnets, du plus récent au plus ancien, sans doublon nom + jour. */
function mergeVaccinations(entries: { name: string; date: Date }[]) {
  const seen = new Set<string>();
  return entries
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .filter((entry) => {
      const key = `${entry.name.trim().toLowerCase()}|${dayOf(entry.date)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
