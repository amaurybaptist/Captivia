import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AnimalsService } from '../animals/animals.service';
import {
  CreateAnimalMeasurementDto,
  UpdateAnimalMeasurementDto,
} from './dto/measurement.dto';
import { PaginationQueryDto, toPage } from '../common/dto/pagination-query.dto';
import { calendarDate } from '../common/dto/field-rules';
import { rethrowGone } from '../common/helpers/record-gone';

/** Mesure à écrire, au moins un poids ou une taille (400). Sert aussi à l'import d'un carnet. */
export function measurementData(dto: CreateAnimalMeasurementDto) {
  if (dto.weightKg == null && dto.heightCm == null) {
    throw new BadRequestException(
      'At least one of weightKg or heightCm is required for a measurement.',
    );
  }
  return {
    weightKg: dto.weightKg ?? null,
    heightCm: dto.heightCm ?? null,
    measuredAt: calendarDate(dto.measuredAt),
    notes: dto.notes ?? null,
  };
}

const gone = rethrowGone('Measurement not found');

@Injectable()
export class AnimalMeasurementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly animalsService: AnimalsService,
  ) {}

  async findAll(animalId: string, userId: string, page?: PaginationQueryDto) {
    await this.animalsService.assertOwned(animalId, userId);
    return this.prisma.animalMeasurement.findMany({
      where: { animalId },
      orderBy: [{ measuredAt: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
      ...toPage(page),
    });
  }

  async findOne(
    animalId: string,
    measurementId: string,
    userId: string,
    client: Prisma.TransactionClient = this.prisma,
  ) {
    await this.animalsService.assertOwned(animalId, userId, client);
    const measurement = await client.animalMeasurement.findFirst({
      where: { id: measurementId, animalId },
    });
    if (!measurement) {
      throw new NotFoundException('Measurement not found');
    }
    return measurement;
  }

  async create(
    animalId: string,
    userId: string,
    dto: CreateAnimalMeasurementDto,
  ) {
    await this.animalsService.assertWritable(animalId, userId);
    return this.prisma.animalMeasurement.create({
      data: { animalId, ...measurementData(dto) },
    });
  }

  async update(
    animalId: string,
    measurementId: string,
    userId: string,
    dto: UpdateAnimalMeasurementDto,
  ) {
    return this.animalsService.editRecord(animalId, userId, async (tx) => {
      const existing = await this.findOne(animalId, measurementId, userId, tx);
      // Champ vidé (null) : effacé ; mais une mesure garde toujours un poids ou une taille.
      const weightKg =
        dto.weightKg !== undefined ? dto.weightKg : existing.weightKg;
      const heightCm =
        dto.heightCm !== undefined ? dto.heightCm : existing.heightCm;
      if (weightKg == null && heightCm == null) {
        throw new BadRequestException(
          'At least one of weightKg or heightCm is required for a measurement.',
        );
      }
      const data: Record<string, unknown> = {
        professionalVerifiedAt: null,
        professionalNumber: null,
        professionalCountry: null,
        professionalName: null,
      };
      if (dto.weightKg !== undefined) data.weightKg = dto.weightKg;
      if (dto.heightCm !== undefined) data.heightCm = dto.heightCm;
      if (dto.measuredAt !== undefined)
        data.measuredAt = calendarDate(dto.measuredAt);
      if (dto.notes !== undefined) data.notes = dto.notes;
      return tx.animalMeasurement
        .update({
          where: { id: measurementId },
          data,
        })
        .catch(gone);
    });
  }

  async remove(animalId: string, measurementId: string, userId: string) {
    await this.animalsService.assertWritable(animalId, userId);
    await this.findOne(animalId, measurementId, userId);
    return this.prisma.animalMeasurement
      .delete({
        where: { id: measurementId },
      })
      .catch(gone);
  }
}
