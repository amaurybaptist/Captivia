import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AgendaService } from '../agenda/agenda.service';
import type { AgendaItem } from '../agenda/agenda.types';
import { AnimalsService } from '../animals/animals.service';
import {
  PUBLIC_SPECIES_SELECT,
  PublicSpecies,
  toPublicSpecies,
} from '../animals/public-animal.service';
import { BackgroundTasks } from '../common/background-tasks';
import { queueAccountWrites } from '../common/helpers/account-queue';
import { careSourceKey, CareType } from '../common/care-engine';
import { addDays, localDay, resolveTimeZone } from '../common/timezone';
import { GradeService } from '../grade/grade.service';
import { MailService } from '../mail/mail.service';
import { PushDispatcher } from '../notifications/push-dispatcher';
import {
  daysOf,
  hashShareToken,
  MAX_NOTES_PER_DAY,
  NOTE_MAIL_INTERVAL_MS,
  NOTES_SHOWN,
  phaseOf,
} from './care-share.policy';
import { CareShareNote, toNote } from './care-share.service';
import {
  renderSitterNoteMail,
  renderSitterNotePush,
} from './care-share.messages';

const DAY_MS = 86_400_000;
/** Dernière ouverture notée au plus une fois par période : pas d'écriture à chaque lecture. */
const VIEW_TRACKING_MS = 5 * 60 * 1000;

export const CARE_SHARE_UNKNOWN_CODE = 'CARE_SHARE_UNKNOWN';
export const CARE_SHARE_ENDED_CODE = 'CARE_SHARE_ENDED';
export const CARE_SHARE_READ_ONLY_CODE = 'CARE_SHARE_READ_ONLY';
export const CARE_SHARE_NOT_STARTED_CODE = 'CARE_SHARE_NOT_STARTED';
export const CARE_SHARE_CARE_CHANGED_CODE = 'CARE_SHARE_CARE_CHANGED';
export const CARE_SHARE_NOTES_CODE = 'CARE_SHARE_NOTES';

/** Soin vu par la personne qui garde : ni identifiant de compte, ni report, ni historique. */
export interface SharedCare {
  id: string;
  type: AgendaItem['type'];
  kind: string | null;
  animalId: string;
  date: string;
  day: string;
  title: string;
  detail: string | null;
  status: AgendaItem['status'];
  late: boolean;
  /** Coché depuis ce lien : la personne peut revenir sur son geste. */
  mine: boolean;
}

/** Ce qui change dans la page après un geste. */
export type CareGesture = Pick<SharedCare, 'id' | 'status' | 'late' | 'mine'>;

const gestureOf = ({ id, status, late, mine }: SharedCare): CareGesture => ({
  id,
  status,
  late,
  mine,
});

export interface SharedAnimal {
  id: string;
  name: string;
  speciesId: number;
  species: PublicSpecies | null;
  allergies: string | null;
  hasPhoto: boolean;
}

export interface CareShareView {
  label: string;
  phase: 'upcoming' | 'active';
  /** Jour et fuseau du propriétaire : les heures de la page s'y lisent. */
  today: string;
  timeZone: string;
  startsOn: string;
  endsOn: string;
  canCheck: boolean;
  instructions: string | null;
  contactName: string | null;
  contactPhone: string | null;
  vetName: string | null;
  vetPhone: string | null;
  animals: SharedAnimal[];
  /** Hier (pour un oubli), aujourd'hui et demain, dans la période de garde. */
  cares: SharedCare[];
  notes: CareShareNote[];
}

const SELECT = {
  id: true,
  userId: true,
  label: true,
  startsAt: true,
  endsAt: true,
  revokedAt: true,
  lastViewedAt: true,
  instructions: true,
  contactName: true,
  contactPhone: true,
  vetName: true,
  vetPhone: true,
  canCheck: true,
  user: { select: { timezone: true, locale: true } },
  animals: {
    where: { animal: { archivedAt: null } },
    select: { animalId: true },
  },
} satisfies Prisma.CareShareSelect;

type OpenShare = Prisma.CareShareGetPayload<{ select: typeof SELECT }>;

/**
 * Page de la personne qui garde, sans compte : elle voit les soins, les consignes et les contacts des
 * animaux confiés, et rien d'autre du carnet. Toute lecture repart du jeton ; un animal archivé ou
 * retiré du lien disparaît aussitôt.
 */
@Injectable()
export class CareShareGuestService implements OnModuleDestroy {
  private readonly logger = new Logger(CareShareGuestService.name);
  private readonly background = new BackgroundTasks(this.logger);

  constructor(
    private readonly prisma: PrismaService,
    private readonly agenda: AgendaService,
    private readonly grade: GradeService,
    private readonly animals: AnimalsService,
    private readonly mail: MailService,
    private readonly push: PushDispatcher,
  ) {}

  onModuleDestroy(): Promise<void> {
    return this.settled();
  }

  /** Fin des envois en cours (arrêt de l'application, tests). */
  settled(): Promise<void> {
    return this.background.settled();
  }

  async view(
    token: string,
    locale?: string,
    now = new Date(),
  ): Promise<CareShareView> {
    const share = await this.open(token, now);
    const animalIds = share.animals.map((a) => a.animalId);
    const timeZone = resolveTimeZone(share.user.timezone);
    const { startsOn, endsOn } = daysOf(share, timeZone);
    const today = localDay(now, timeZone);

    const [animals, cares, notes] = await Promise.all([
      this.prisma.animal.findMany({
        where: { id: { in: animalIds } },
        select: {
          id: true,
          name: true,
          speciesId: true,
          allergies: true,
          speciesProfile: { select: PUBLIC_SPECIES_SELECT },
        },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
      this.cares(
        share,
        [addDays(today, -1), startsOn].sort()[1],
        [addDays(today, 1), endsOn].sort()[0],
        now,
        locale,
      ),
      this.prisma.careShareEntry.findMany({
        where: { shareId: share.id, kind: 'note' },
        orderBy: { createdAt: 'desc' },
        take: NOTES_SHOWN,
      }),
      this.trackView(share, now),
    ]);
    const withPhoto = new Set(await this.photoOwners(animalIds));

    return {
      label: share.label,
      phase: phaseOf(share, now) === 'upcoming' ? 'upcoming' : 'active',
      today,
      timeZone,
      startsOn,
      endsOn,
      canCheck: share.canCheck,
      instructions: share.instructions,
      contactName: share.contactName,
      contactPhone: share.contactPhone,
      vetName: share.vetName,
      vetPhone: share.vetPhone,
      animals: animals.map((a) => ({
        id: a.id,
        name: a.name,
        speciesId: a.speciesId,
        species: toPublicSpecies(a.speciesProfile),
        allergies: a.allergies,
        hasPhoto: withPhoto.has(a.id),
      })),
      cares,
      notes: notes.map(toNote),
    };
  }

  /** Photo d'un animal confié, lue à part : elle peut peser plusieurs centaines de Ko. */
  async photo(token: string, animalId: string, now = new Date()) {
    const share = await this.open(token, now);
    if (!share.animals.some((a) => a.animalId === animalId)) {
      throw new NotFoundException('Animal not found');
    }
    const animal = await this.prisma.animal.findUnique({
      where: { id: animalId },
      select: { photos: true },
    });
    return { photo: animal?.photos[0] ?? null };
  }

  /** Coche ou décoche un soin d'hier ou d'aujourd'hui ; la page reçoit l'état à jour du soin. */
  async check(
    token: string,
    itemId: string,
    done: boolean,
    now = new Date(),
  ): Promise<CareGesture> {
    const share = await this.open(token, now);
    if (!share.canCheck) {
      throw new ForbiddenException({
        statusCode: 403,
        code: CARE_SHARE_READ_ONLY_CODE,
        message: 'This care link is read-only.',
      });
    }
    this.ensureStarted(share, now);
    const care = await this.findCare(share, itemId, now);
    // Déjà dans l'état voulu : un double appui ou un second essai réussit.
    if ((care.status === 'done') === done) return gestureOf(care);
    // Ce que le propriétaire a noté lui-même ne se défait pas d'ici.
    if (!done && !care.mine) this.careChanged();

    const [type, sourceId] = itemId.split(':') as [CareType, string];
    const entry = {
      shareId: share.id,
      sourceKey: careSourceKey(type, sourceId),
      scheduledAt: new Date(care.date),
    };
    await this.grade.setOccurrenceStatuses(
      share.userId,
      [
        {
          type,
          sourceId,
          scheduledAt: care.date,
          status: done ? 'done' : 'pending',
        },
      ],
      now,
      {
        record: async (tx) => {
          // Lien arrêté pendant le geste : tout est annulé avec la transaction.
          await this.ensureStillOpen(tx, share.id);
          await tx.careShareEntry.deleteMany({
            where: {
              kind: 'check',
              sourceKey: entry.sourceKey,
              scheduledAt: entry.scheduledAt,
              share: { userId: share.userId },
            },
          });
          if (!done) return;
          await tx.careShareEntry.create({
            data: {
              ...entry,
              kind: 'check',
              animalId: care.animalId,
              createdAt: now,
            },
            select: { id: true },
          });
        },
      },
    );
    return gestureOf(await this.findCare(share, itemId, now));
  }

  /** Un mot pour le propriétaire, prévenu par ses canaux habituels. */
  async leaveNote(
    token: string,
    note: string,
    animalId: string | null,
    now = new Date(),
  ): Promise<CareShareNote> {
    const share = await this.open(token, now);
    if (animalId && !share.animals.some((a) => a.animalId === animalId)) {
      throw new NotFoundException('Animal not found');
    }
    const { entry, mailable } = await this.prisma.$transaction(async (tx) => {
      // En file : la limite de mots tient même pour des envois simultanés.
      await queueAccountWrites(tx, share.userId);
      await this.ensureStillOpen(tx, share.id);
      const recent = await tx.careShareEntry.findMany({
        where: {
          shareId: share.id,
          kind: 'note',
          createdAt: { gt: new Date(now.getTime() - DAY_MS) },
        },
        select: { createdAt: true },
        take: MAX_NOTES_PER_DAY,
      });
      if (recent.length >= MAX_NOTES_PER_DAY) {
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            code: CARE_SHARE_NOTES_CODE,
            message: 'Too many notes today.',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      return {
        entry: await tx.careShareEntry.create({
          data: {
            shareId: share.id,
            kind: 'note',
            note,
            animalId,
            createdAt: now,
          },
        }),
        mailable: recent.every(
          (n) => n.createdAt.getTime() <= now.getTime() - NOTE_MAIL_INTERVAL_MS,
        ),
      };
    });
    this.background.run('Mot de garde', () =>
      this.notifyOwner(share, note, animalId, mailable),
    );
    return toNote(entry);
  }

  // ---------------------------------------------------------------------------

  /** Lien ouvert désigné par le jeton. Inconnu ou arrêté : 404 ; terminé : 410. */
  private async open(token: string, now: Date): Promise<OpenShare> {
    const share = await this.prisma.careShare.findUnique({
      where: { tokenHash: hashShareToken(token) },
      select: SELECT,
    });
    const phase = share && phaseOf(share, now);
    if (!share || phase === 'revoked') {
      throw new NotFoundException({
        statusCode: 404,
        code: CARE_SHARE_UNKNOWN_CODE,
        message: 'This care link does not exist or has been stopped.',
      });
    }
    if (phase === 'ended') {
      throw new GoneException({
        statusCode: 410,
        code: CARE_SHARE_ENDED_CODE,
        message: 'This care period is over.',
      });
    }
    return share;
  }

  private async ensureStillOpen(
    tx: Prisma.TransactionClient,
    shareId: string,
  ): Promise<void> {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "CareShare"
      WHERE "id" = ${shareId} AND "revokedAt" IS NULL FOR UPDATE`;
    if (rows.length === 0) {
      throw new NotFoundException({
        statusCode: 404,
        code: CARE_SHARE_UNKNOWN_CODE,
        message: 'This care link has been stopped.',
      });
    }
  }

  private ensureStarted(share: OpenShare, now: Date): void {
    if (phaseOf(share, now) === 'active') return;
    throw new ConflictException({
      statusCode: 409,
      code: CARE_SHARE_NOT_STARTED_CODE,
      message: 'This care period has not started yet.',
    });
  }

  private careChanged(): never {
    throw new ConflictException({
      statusCode: 409,
      code: CARE_SHARE_CARE_CHANGED_CODE,
      message: 'This care has changed: reload the page.',
    });
  }

  /** Le soin désigné, s'il est bien dans ce que la page montre aujourd'hui ou hier. */
  private async findCare(
    share: OpenShare,
    itemId: string,
    now: Date,
  ): Promise<SharedCare> {
    const timeZone = resolveTimeZone(share.user.timezone);
    const today = localDay(now, timeZone);
    const at = new Date(
      itemId.slice(itemId.indexOf(':', itemId.indexOf(':') + 1) + 1),
    );
    if (Number.isNaN(at.getTime())) {
      throw new BadRequestException('itemId is invalid');
    }
    const day = localDay(at, timeZone);
    const { startsOn } = daysOf(share, timeZone);
    const inReach =
      day <= today && day >= addDays(today, -1) && day >= startsOn;
    const care = inReach
      ? (await this.cares(share, day, day, now)).find((c) => c.id === itemId)
      : undefined;
    return care ?? this.careChanged();
  }

  private async cares(
    share: OpenShare,
    from: string,
    to: string,
    now: Date,
    locale?: string,
  ): Promise<SharedCare[]> {
    const animalIds = share.animals.map((a) => a.animalId);
    if (animalIds.length === 0 || to < from) return [];
    const [{ items }, checks] = await Promise.all([
      this.agenda.getAgenda(share.userId, from, to, now, {
        animalIds,
        locale: locale ?? share.user.locale,
      }),
      this.prisma.careShareEntry.findMany({
        where: { shareId: share.id, kind: 'check' },
        select: { sourceKey: true, scheduledAt: true },
        orderBy: { createdAt: 'desc' },
        take: 5000,
      }),
    ]);
    const mine = new Set(
      checks.map((c) => `${c.sourceKey}|${c.scheduledAt?.getTime()}`),
    );
    return items.flatMap((item) => {
      // Un rappel de vaccin est l'affaire du propriétaire ; un rendez-vous annulé n'a plus lieu.
      if (
        !item.animalId ||
        item.type === 'vaccination' ||
        item.status === 'cancelled'
      ) {
        return [];
      }
      const key = `${careSourceKey(item.type, item.sourceId)}|${Date.parse(item.date)}`;
      return [
        {
          id: item.id,
          type: item.type,
          kind: item.kind,
          animalId: item.animalId,
          date: item.date,
          day: item.day,
          title: item.title,
          detail: item.detail,
          status: item.status,
          late: item.late,
          mine: item.status === 'done' && mine.has(key),
        },
      ];
    });
  }

  private async photoOwners(animalIds: string[]): Promise<string[]> {
    if (animalIds.length === 0) return [];
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Animal"
      WHERE "id" IN (${Prisma.join(animalIds)}) AND cardinality("photos") > 0`;
    return rows.map((r) => r.id);
  }

  private async trackView(share: OpenShare, now: Date): Promise<void> {
    const last = share.lastViewedAt?.getTime() ?? 0;
    if (now.getTime() - last < VIEW_TRACKING_MS) return;
    await this.prisma.careShare.updateMany({
      where: { id: share.id },
      data: { lastViewedAt: now },
    });
  }

  /** Push sur les appareils ; e-mail si le compte l'a choisi ou si aucun appareil n'est atteint. */
  private async notifyOwner(
    share: OpenShare,
    note: string,
    animalId: string | null,
    mailable: boolean,
  ): Promise<void> {
    const [owner, animal] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: share.userId },
        select: {
          email: true,
          emailVerifiedAt: true,
          locale: true,
          notificationPreferences: {
            select: { deliveryChannel: true },
            take: 1,
          },
        },
      }),
      animalId
        ? this.prisma.animal.findUnique({
            where: { id: animalId },
            select: { name: true },
          })
        : null,
    ]);
    if (!owner) return;
    const channel = owner.notificationPreferences[0]?.deliveryChannel ?? 'push';
    const data = {
      label: share.label,
      note,
      animalName: animal?.name ?? null,
      locale: owner.locale,
    };
    const reached =
      channel === 'email'
        ? 0
        : (
            await this.push.deliver(
              share.userId,
              renderSitterNotePush({ ...data, shareId: share.id }),
            )
          ).sent;
    if (channel === 'push' && reached > 0) return;
    if (!mailable || !owner.email || !owner.emailVerifiedAt) return;
    await this.mail.send({
      to: owner.email,
      ...renderSitterNoteMail({
        ...data,
        url: this.animals.buildAppUrl('/mes-animaux/garde', owner.locale),
      }),
    });
  }
}
