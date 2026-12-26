import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AnimalsService } from '../animals/animals.service';
import {
  CreateVaccinationDto,
  UpdateVaccinationDto,
} from './dto/vaccination.dto';
import { PaginationQueryDto, toPage } from '../common/dto/pagination-query.dto';
import { calendarDate, dayKeyOf } from '../common/dto/field-rules';
import { rethrowGone } from '../common/helpers/record-gone';

/** Le rappel (nextDueDate) ne peut pas être antérieur à la date du vaccin. */
function assertNextDueDateValid(date: Date, nextDueDate: Date | null) {
  if (nextDueDate && dayKeyOf(nextDueDate) < dayKeyOf(date)) {
    throw new BadRequestException(
      'nextDueDate must be greater than or equal to the vaccination date.',
    );
  }
}

/** Vaccin à écrire, règles entre champs vérifiées (400). Sert aussi à l'import d'un carnet. */
export function vaccinationData(dto: CreateVaccinationDto) {
  const date = calendarDate(dto.date);
  const nextDueDate = dto.nextDueDate ? calendarDate(dto.nextDueDate) : null;
  assertNextDueDateValid(date, nextDueDate);
  return {
    name: dto.name,
    date,
    nextDueDate,
    batchNumber: dto.batchNumber ?? null,
    barcode: dto.barcode ?? null,
    labelPhoto: dto.labelPhoto ?? null,
    vetName: dto.vetName ?? null,
    notes: dto.notes ?? null,
  };
}

const gone = rethrowGone('Vaccination not found');

@Injectable()
export class VaccinationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly animalsService: AnimalsService,
  ) {}

  async findAll(animalId: string, userId: string, page?: PaginationQueryDto) {
    await this.animalsService.assertOwned(animalId, userId);
    return this.prisma.vaccination.findMany({
      where: { animalId },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
      ...toPage(page),
    });
  }

  async findOne(
    animalId: string,
    vaccinationId: string,
    userId: string,
    client: Prisma.TransactionClient = this.prisma,
  ) {
    await this.animalsService.assertOwned(animalId, userId, client);
    const vaccination = await client.vaccination.findFirst({
      where: { id: vaccinationId, animalId },
    });
    if (!vaccination) {
      throw new NotFoundException('Vaccination not found');
    }
    return vaccination;
  }

  async create(animalId: string, userId: string, dto: CreateVaccinationDto) {
    await this.animalsService.assertWritable(animalId, userId);
    return this.prisma.vaccination.create({
      data: { animalId, ...vaccinationData(dto) },
    });
  }

  async update(
    animalId: string,
    vaccinationId: string,
    userId: string,
    dto: UpdateVaccinationDto,
  ) {
    return this.animalsService.editRecord(animalId, userId, async (tx) => {
      const existing = await this.findOne(animalId, vaccinationId, userId, tx);
      const date =
        dto.date !== undefined ? calendarDate(dto.date) : existing.date;
      const nextDueDate =
        dto.nextDueDate === undefined
          ? existing.nextDueDate
          : dto.nextDueDate
            ? calendarDate(dto.nextDueDate)
            : null;
      // Seulement si une date change : corriger le nom d'une fiche ancienne reste possible.
      if (dto.date !== undefined || dto.nextDueDate !== undefined) {
        assertNextDueDateValid(date, nextDueDate);
      }

      const data: Record<string, unknown> = {};
      if (dto.name !== undefined) data.name = dto.name;
      if (dto.date !== undefined) data.date = date;
      if (dto.nextDueDate !== undefined) data.nextDueDate = nextDueDate;
      if (dto.batchNumber !== undefined) data.batchNumber = dto.batchNumber;
      if (dto.vetName !== undefined) data.vetName = dto.vetName;
      if (dto.notes !== undefined) data.notes = dto.notes;
      if (dto.barcode !== undefined) data.barcode = dto.barcode;
      if (dto.labelPhoto !== undefined) data.labelPhoto = dto.labelPhoto;
      // Une entrée modifiée par son propriétaire devient une déclaration personnelle.
      if (Object.keys(data).length > 0) {
        data.visitSubmittedAt = null;
        data.professionalVerifiedAt = null;
        data.professionalNumber = null;
        data.professionalCountry = null;
      }
      return tx.vaccination
        .update({
          where: { id: vaccinationId },
          data,
        })
        .catch(gone);
    });
  }

  async remove(animalId: string, vaccinationId: string, userId: string) {
    await this.animalsService.assertWritable(animalId, userId);
    await this.findOne(animalId, vaccinationId, userId);
    return this.prisma.vaccination
      .delete({
        where: { id: vaccinationId },
      })
      .catch(gone);
  }
}
