import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { createOnce } from '../common/client-id';
import {
  afterKeyset,
  decodeKeyset,
  toKeysetPage,
} from '../common/pagination/keyset';
import {
  CreateEnvironmentReadingDto,
  ListEnvironmentReadingsQueryDto,
  READING_VALUE_FIELDS,
  READINGS_DEFAULT_LIMIT,
  UpdateEnvironmentReadingDto,
} from './dto/environment-reading.dto';

/** Code de la 409 « animal archivé : carnet en lecture seule » (commun au carnet de santé). */
export const ANIMAL_ARCHIVED_CODE = 'ANIMAL_ARCHIVED';
/** Code de la 400 « relevé sans aucune mesure ». */
export const READING_EMPTY_CODE = 'READING_EMPTY';

const READING_SELECT = {
  id: true,
  takenAt: true,
  temperatureC: true,
  hotspotC: true,
  humidity: true,
  ph: true,
  ammonia: true,
  nitrite: true,
  nitrate: true,
  gh: true,
  kh: true,
  salinity: true,
  waterChangePercent: true,
  notes: true,
} as const satisfies Prisma.EnvironmentReadingSelect;

type ReadingValues = Partial<
  Record<(typeof READING_VALUE_FIELDS)[number], number | null>
>;

function assertHasValue(values: ReadingValues): void {
  if (READING_VALUE_FIELDS.every((field) => values[field] == null)) {
    throw new BadRequestException({
      statusCode: 400,
      code: READING_EMPTY_CODE,
      message: 'A reading needs at least one value.',
    });
  }
}

/** Mesures à écrire, au moins une (400). Sert aussi à l'import d'un carnet. */
export function readingValues(dto: CreateEnvironmentReadingDto) {
  assertHasValue(dto);
  return {
    ...Object.fromEntries(
      READING_VALUE_FIELDS.map((field) => [field, dto[field] ?? null]),
    ),
    notes: dto.notes ?? null,
  };
}

/** Relevés des conditions de vie d'un animal (eau d'un aquarium, air d'un terrarium). */
@Injectable()
export class EnvironmentReadingsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(
    animalId: string,
    userId: string,
    query: Partial<ListEnvironmentReadingsQueryDto> = {},
  ) {
    await this.assertOwned(animalId, userId);
    const limit = query.limit ?? READINGS_DEFAULT_LIMIT;
    const rows = await this.prisma.environmentReading.findMany({
      where: {
        animalId,
        ...(query.from ? { takenAt: { gte: new Date(query.from) } } : {}),
        ...afterKeyset(['takenAt', 'id'], decodeKeyset(query.cursor, 1)),
      },
      orderBy: [{ takenAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: READING_SELECT,
    });
    return toKeysetPage(rows, limit, (row) => [row.takenAt, row.id]);
  }

  async findOne(animalId: string, readingId: string, userId: string) {
    await this.assertOwned(animalId, userId);
    return this.getReading(animalId, readingId);
  }

  async create(
    animalId: string,
    userId: string,
    dto: CreateEnvironmentReadingDto,
  ) {
    await this.assertWritable(animalId, userId);
    const { id, takenAt } = dto;
    // Toutes les mesures sont écrites : un envoi répété après correction remplace le premier.
    const values = readingValues(dto);
    return createOnce(
      id,
      () =>
        this.prisma.environmentReading.create({
          data: {
            ...values,
            id,
            animalId,
            takenAt: takenAt ? new Date(takenAt) : new Date(),
          },
          select: READING_SELECT,
        }),
      (known) =>
        this.prisma.environmentReading.updateMany({
          where: { id: known, animalId },
          data: {
            ...values,
            ...(takenAt ? { takenAt: new Date(takenAt) } : {}),
          },
        }),
      (known) => this.getReading(animalId, known),
    );
  }

  async update(
    animalId: string,
    readingId: string,
    userId: string,
    dto: UpdateEnvironmentReadingDto,
  ) {
    await this.assertWritable(animalId, userId);
    const existing = await this.getReading(animalId, readingId);
    const { takenAt, ...changes } = dto;
    // Seuls les champs envoyés changent ; un relevé garde toujours une mesure.
    const values = Object.fromEntries(
      Object.entries(changes).filter(([, value]) => value !== undefined),
    );
    assertHasValue({ ...existing, ...values });
    return this.prisma.environmentReading.update({
      where: { id: readingId },
      data: {
        ...values,
        ...(takenAt ? { takenAt: new Date(takenAt) } : {}),
      },
      select: READING_SELECT,
    });
  }

  async remove(
    animalId: string,
    readingId: string,
    userId: string,
  ): Promise<void> {
    await this.assertWritable(animalId, userId);
    const { count } = await this.prisma.environmentReading.deleteMany({
      where: { id: readingId, animalId },
    });
    if (count === 0) throw new NotFoundException('Reading not found');
  }

  private async getReading(animalId: string, readingId: string) {
    const reading = await this.prisma.environmentReading.findFirst({
      where: { id: readingId, animalId },
      select: READING_SELECT,
    });
    if (!reading) throw new NotFoundException('Reading not found');
    return reading;
  }

  /** Existence et appartenance, sans charger l'animal (ses photos peuvent peser plusieurs Mo). */
  private async assertOwned(animalId: string, userId: string) {
    const animal = await this.prisma.animal.findUnique({
      where: { id: animalId },
      select: { userId: true, archivedAt: true },
    });
    if (!animal) throw new NotFoundException('Animal not found');
    if (animal.userId !== userId) throw new ForbiddenException('Access denied');
    return animal;
  }

  private async assertWritable(animalId: string, userId: string) {
    const { archivedAt } = await this.assertOwned(animalId, userId);
    if (archivedAt) {
      throw new ConflictException({
        statusCode: 409,
        code: ANIMAL_ARCHIVED_CODE,
        message: 'This animal is archived: its record is read-only.',
      });
    }
  }
}
