import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AnimalsService } from './animals.service';
import {
  CreateHealthRecordDto,
  UpdateHealthRecordDto,
} from './dto/health-record.dto';
import { PaginationQueryDto, toPage } from '../common/dto/pagination-query.dto';
import { calendarDate } from '../common/dto/field-rules';
import { rethrowGone } from '../common/helpers/record-gone';

/** Acte à écrire. Sert aussi à l'import d'un carnet. */
export function healthRecordData(dto: CreateHealthRecordDto) {
  return {
    type: dto.type,
    title: dto.title,
    date: calendarDate(dto.date),
    notes: dto.notes ?? null,
    details: dto.details ? (dto.details as object) : undefined,
  };
}

const gone = rethrowGone('Health record not found');

@Injectable()
export class AnimalHealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly animalsService: AnimalsService,
  ) {}

  async findAll(animalId: string, userId: string, page?: PaginationQueryDto) {
    await this.animalsService.assertOwned(animalId, userId);
    return this.prisma.animalHealthRecord.findMany({
      where: { animalId },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
      ...toPage(page),
    });
  }

  async findOne(animalId: string, recordId: string, userId: string) {
    await this.animalsService.assertOwned(animalId, userId);
    const record = await this.prisma.animalHealthRecord.findFirst({
      where: { id: recordId, animalId },
    });
    if (!record) {
      throw new NotFoundException('Health record not found');
    }
    return record;
  }

  async create(animalId: string, userId: string, dto: CreateHealthRecordDto) {
    await this.animalsService.assertWritable(animalId, userId);
    return this.prisma.animalHealthRecord.create({
      data: { animalId, ...healthRecordData(dto) },
    });
  }

  async update(
    animalId: string,
    recordId: string,
    userId: string,
    dto: UpdateHealthRecordDto,
  ) {
    await this.animalsService.assertWritable(animalId, userId);
    await this.findOne(animalId, recordId, userId);
    const data: Record<string, unknown> = {
      professionalVerifiedAt: null,
      professionalNumber: null,
      professionalCountry: null,
      professionalName: null,
    };
    if (dto.type !== undefined) data.type = dto.type;
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.date !== undefined) data.date = calendarDate(dto.date);
    if (dto.notes !== undefined) data.notes = dto.notes;
    if (dto.details !== undefined) data.details = dto.details ?? Prisma.DbNull;
    return this.prisma.animalHealthRecord
      .update({
        where: { id: recordId },
        data,
      })
      .catch(gone);
  }

  async remove(animalId: string, recordId: string, userId: string) {
    await this.animalsService.assertWritable(animalId, userId);
    await this.findOne(animalId, recordId, userId);
    return this.prisma.animalHealthRecord
      .delete({
        where: { id: recordId },
      })
      .catch(gone);
  }
}
