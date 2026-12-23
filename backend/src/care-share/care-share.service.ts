import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AnimalsService } from '../animals/animals.service';
import { queueAccountWrites } from '../common/helpers/account-queue';
import {
  addDays,
  dayNumber,
  localDay,
  resolveTimeZone,
} from '../common/timezone';
import { CreateCareShareDto, UpdateCareShareDto } from './dto/care-share.dto';
import {
  daysOf,
  hashShareToken,
  MAX_OPEN_SHARES,
  MAX_SHARE_AHEAD_DAYS,
  MAX_SHARE_DAYS,
  newShareToken,
  NOTES_SHOWN,
  periodOf,
  phaseOf,
  SharePhase,
} from './care-share.policy';

/** Codes d'erreur traduits par les clients. */
export const CARE_SHARE_PERIOD_CODE = 'CARE_SHARE_PERIOD';
export const CARE_SHARE_LIMIT_CODE = 'CARE_SHARE_LIMIT';
export const CARE_SHARE_REVOKED_CODE = 'CARE_SHARE_REVOKED';

export interface CareShareNote {
  id: string;
  note: string;
  animalId: string | null;
  createdAt: string;
}

export interface CareShareState {
  id: string;
  label: string;
  phase: SharePhase;
  /** Premier et dernier jour, dans le fuseau du compte. */
  startsOn: string;
  endsOn: string;
  animals: { id: string; name: string }[];
  instructions: string | null;
  contactName: string | null;
  contactPhone: string | null;
  vetName: string | null;
  vetPhone: string | null;
  canCheck: boolean;
  revokedAt: string | null;
  lastViewedAt: string | null;
  createdAt: string;
  /** Soins cochés par la personne qui garde, depuis le début. */
  checks: number;
  /** Derniers mots, du plus récent au plus ancien. */
  notes: CareShareNote[];
}

const SELECT = {
  id: true,
  label: true,
  startsAt: true,
  endsAt: true,
  revokedAt: true,
  lastViewedAt: true,
  createdAt: true,
  instructions: true,
  contactName: true,
  contactPhone: true,
  vetName: true,
  vetPhone: true,
  canCheck: true,
  animals: {
    select: { animal: { select: { id: true, name: true } } },
    orderBy: { animal: { name: 'asc' } },
  },
  entries: {
    where: { kind: 'note' },
    select: { id: true, note: true, animalId: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
    take: NOTES_SHOWN,
  },
  _count: { select: { entries: { where: { kind: 'check' } } } },
} satisfies Prisma.CareShareSelect;

type ShareRow = Prisma.CareShareGetPayload<{ select: typeof SELECT }>;

/** Liens de garde, côté propriétaire. Ouverts à tout compte, gratuit compris ; pas aux invités. */
@Injectable()
export class CareShareService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly animals: AnimalsService,
  ) {}

  async list(userId: string, now = new Date()): Promise<CareShareState[]> {
    const { timeZone } = await this.settings(userId);
    const shares = await this.prisma.careShare.findMany({
      where: { userId },
      select: SELECT,
      orderBy: [{ startsAt: 'desc' }, { id: 'asc' }],
      take: 100,
    });
    return shares.map((share) => toState(share, timeZone, now));
  }

  /** Le lien n'est rendu qu'ici et au renouvellement : la base n'en garde que l'empreinte. */
  async create(userId: string, dto: CreateCareShareDto, now = new Date()) {
    const { timeZone, locale } = await this.settings(userId);
    this.checkPeriod(dto.startsOn, dto.endsOn, timeZone, now);
    if (dto.startsOn < localDay(now, timeZone)) this.badPeriod('in the past');
    const { animalIds, startsOn, endsOn, ...texts } = dto;
    const token = newShareToken();
    const share = await this.prisma.$transaction(async (tx) => {
      // Écritures du compte en file : deux créations simultanées ne dépassent pas la limite.
      await queueAccountWrites(tx, userId);
      await this.checkAnimals(tx, userId, animalIds);
      const open = await tx.careShare.count({
        where: { userId, revokedAt: null, endsAt: { gte: now } },
      });
      if (open >= MAX_OPEN_SHARES) {
        throw new ConflictException({
          statusCode: 409,
          code: CARE_SHARE_LIMIT_CODE,
          message: `At most ${MAX_OPEN_SHARES} care links can be open.`,
        });
      }
      return tx.careShare.create({
        data: {
          userId,
          tokenHash: hashShareToken(token),
          ...periodOf(startsOn, endsOn, timeZone),
          ...texts,
          animals: { create: animalIds.map((animalId) => ({ animalId })) },
        },
        select: SELECT,
      });
    });
    return {
      share: toState(share, timeZone, now),
      url: this.linkOf(token, locale),
    };
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateCareShareDto,
    now = new Date(),
  ): Promise<CareShareState> {
    const { timeZone } = await this.settings(userId);
    const share = await this.prisma.$transaction(async (tx) => {
      const current = await this.lock(tx, userId, id);
      const { animalIds, startsOn, endsOn, ...texts } = dto;
      const days = daysOf(current, timeZone);
      const from = startsOn ?? days.startsOn;
      const to = endsOn ?? days.endsOn;
      const moved = from !== days.startsOn || to !== days.endsOn;
      if (moved) this.checkPeriod(from, to, timeZone, now);
      if (animalIds) {
        await this.checkAnimals(tx, userId, animalIds);
        await tx.careShareAnimal.deleteMany({ where: { shareId: id } });
        await tx.careShareAnimal.createMany({
          data: animalIds.map((animalId) => ({ shareId: id, animalId })),
        });
      }
      return tx.careShare.update({
        where: { id },
        data: { ...texts, ...(moved ? periodOf(from, to, timeZone) : {}) },
        select: SELECT,
      });
    });
    return toState(share, timeZone, now);
  }

  /** Nouveau lien pour la même garde : l'ancien cesse aussitôt. */
  async renewLink(userId: string, id: string) {
    const { locale } = await this.settings(userId);
    const token = newShareToken();
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, userId, id);
      await tx.careShare.update({
        where: { id },
        data: { tokenHash: hashShareToken(token), lastViewedAt: null },
        select: { id: true },
      });
    });
    return { url: this.linkOf(token, locale) };
  }

  /** Le lien cesse de répondre ; ce que la personne a coché et écrit reste lisible 90 jours. */
  async revoke(
    userId: string,
    id: string,
    now = new Date(),
  ): Promise<CareShareState> {
    const { timeZone } = await this.settings(userId);
    await this.prisma.careShare.updateMany({
      where: { id, userId, revokedAt: null },
      data: { revokedAt: now },
    });
    const share = await this.prisma.careShare.findFirst({
      where: { id, userId },
      select: SELECT,
    });
    if (!share) throw new NotFoundException('Care link not found');
    return toState(share, timeZone, now);
  }

  /** Efface le lien, les mots et l'origine des coches ; les soins faits restent faits. */
  async remove(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.careShare.deleteMany({
      where: { id, userId },
    });
    if (count === 0) throw new NotFoundException('Care link not found');
  }

  private linkOf(token: string, locale: string): string {
    return `${this.animals.buildAppUrl('/garde', locale)}#${token}`;
  }

  private async settings(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { timezone: true, locale: true },
    });
    return { timeZone: resolveTimeZone(user.timezone), locale: user.locale };
  }

  /** Lien du compte, verrouillé et encore ouvert. */
  private async lock(
    tx: Prisma.TransactionClient,
    userId: string,
    id: string,
  ): Promise<ShareRow> {
    await queueAccountWrites(tx, userId);
    await tx.$queryRaw`SELECT 1 FROM "CareShare" WHERE "id" = ${id} AND "userId" = ${userId} FOR UPDATE`;
    const share = await tx.careShare.findFirst({
      where: { id, userId },
      select: SELECT,
    });
    if (!share) throw new NotFoundException('Care link not found');
    if (share.revokedAt) {
      throw new ConflictException({
        statusCode: 409,
        code: CARE_SHARE_REVOKED_CODE,
        message: 'This care link has been stopped.',
      });
    }
    return share;
  }

  /** Animaux du compte, encore suivis. */
  private async checkAnimals(
    tx: Prisma.TransactionClient,
    userId: string,
    animalIds: string[],
  ): Promise<void> {
    const count = await tx.animal.count({
      where: { id: { in: animalIds }, userId, archivedAt: null },
    });
    if (count !== animalIds.length) {
      throw new NotFoundException('Animal not found');
    }
  }

  private checkPeriod(
    startsOn: string,
    endsOn: string,
    timeZone: string,
    now: Date,
  ): void {
    const today = localDay(now, timeZone);
    const days = dayNumber(endsOn) - dayNumber(startsOn) + 1;
    if (days < 1) this.badPeriod('ends before it starts');
    if (days > MAX_SHARE_DAYS) this.badPeriod(`over ${MAX_SHARE_DAYS} days`);
    if (endsOn < today) this.badPeriod('already over');
    if (startsOn > addDays(today, MAX_SHARE_AHEAD_DAYS)) {
      this.badPeriod('too far ahead');
    }
  }

  private badPeriod(why: string): never {
    throw new BadRequestException({
      statusCode: 400,
      code: CARE_SHARE_PERIOD_CODE,
      message: `Invalid period: ${why}.`,
    });
  }
}

export function toNote(entry: {
  id: string;
  note: string | null;
  animalId: string | null;
  createdAt: Date;
}): CareShareNote {
  return {
    id: entry.id,
    note: entry.note ?? '',
    animalId: entry.animalId,
    createdAt: entry.createdAt.toISOString(),
  };
}

function toState(share: ShareRow, timeZone: string, now: Date): CareShareState {
  return {
    id: share.id,
    label: share.label,
    phase: phaseOf(share, now),
    ...daysOf(share, timeZone),
    animals: share.animals.map(({ animal }) => animal),
    instructions: share.instructions,
    contactName: share.contactName,
    contactPhone: share.contactPhone,
    vetName: share.vetName,
    vetPhone: share.vetPhone,
    canCheck: share.canCheck,
    revokedAt: share.revokedAt?.toISOString() ?? null,
    lastViewedAt: share.lastViewedAt?.toISOString() ?? null,
    createdAt: share.createdAt.toISOString(),
    checks: share._count.entries,
    notes: share.entries.map(toNote),
  };
}
