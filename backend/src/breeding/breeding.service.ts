import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AnimalsService } from '../animals/animals.service';
import {
  CreateBreedingRecordDto,
  UpdateBreedingRecordDto,
} from './dto/breeding-record.dto';
import { PaginationQueryDto, toPage } from '../common/dto/pagination-query.dto';
import { calendarDate } from '../common/dto/field-rules';
import { rethrowGone } from '../common/helpers/record-gone';

/**
 * Le nombre de petits est requis pour une naissance ou une éclosion (0 est une réponse) ; le
 * nombre d'œufs d'une ponte reste facultatif, une couvée ne se compte pas toujours.
 */
function validateBirthOffspringCount(
  eventType: string,
  offspringCount: number | null | undefined,
) {
  if (
    (eventType === 'birth' || eventType === 'hatching') &&
    (offspringCount === null || offspringCount === undefined)
  ) {
    throw new BadRequestException(
      `offspringCount is required when eventType is ${eventType}`,
    );
  }
}

/** Événement à écrire, règles entre champs vérifiées (400). Sert aussi à l'import d'un carnet. */
export function breedingData(dto: CreateBreedingRecordDto) {
  validateBirthOffspringCount(dto.eventType, dto.offspringCount);
  return {
    eventType: dto.eventType,
    date: calendarDate(dto.date),
    partnerName: dto.partnerName ?? null,
    offspringCount: dto.offspringCount ?? null,
    notes: dto.notes ?? null,
  };
}

const gone = rethrowGone('Breeding record not found');

@Injectable()
export class BreedingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly animalsService: AnimalsService,
  ) {}

  async findAll(animalId: string, userId: string, page?: PaginationQueryDto) {
    await this.animalsService.assertOwned(animalId, userId);
    return this.prisma.breedingRecord.findMany({
      where: { animalId },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
      ...toPage(page),
    });
  }

  async findOne(
    animalId: string,
    recordId: string,
    userId: string,
    client: Prisma.TransactionClient = this.prisma,
  ) {
    await this.animalsService.assertOwned(animalId, userId, client);
    const record = await client.breedingRecord.findFirst({
      where: { id: recordId, animalId },
    });
    if (!record) {
      throw new NotFoundException('Breeding record not found');
    }
    return record;
  }

  async create(animalId: string, userId: string, dto: CreateBreedingRecordDto) {
    await this.animalsService.assertWritable(animalId, userId);
    return this.prisma.breedingRecord.create({
      data: { animalId, ...breedingData(dto) },
    });
  }

  async update(
    animalId: string,
    recordId: string,
    userId: string,
    dto: UpdateBreedingRecordDto,
  ) {
    return this.animalsService.editRecord(animalId, userId, async (tx) => {
      const existing = await this.findOne(animalId, recordId, userId, tx);
      const eventType = dto.eventType ?? existing.eventType;
      const offspringCount =
        dto.offspringCount !== undefined
          ? dto.offspringCount
          : existing.offspringCount;
      validateBirthOffspringCount(eventType, offspringCount);

      const data: Record<string, unknown> = {};
      if (dto.eventType !== undefined) data.eventType = dto.eventType;
      if (dto.date !== undefined) data.date = calendarDate(dto.date);
      if (dto.partnerName !== undefined) data.partnerName = dto.partnerName;
      if (dto.offspringCount !== undefined)
        data.offspringCount = dto.offspringCount;
      if (dto.notes !== undefined) data.notes = dto.notes;

      return tx.breedingRecord
        .update({
          where: { id: recordId },
          data,
        })
        .catch(gone);
    });
  }

  async remove(animalId: string, recordId: string, userId: string) {
    await this.animalsService.assertWritable(animalId, userId);
    await this.findOne(animalId, recordId, userId);
    return this.prisma.breedingRecord
      .delete({
        where: { id: recordId },
      })
      .catch(gone);
  }
}
