import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AnimalsService } from '../animals/animals.service';
import { CreateMedicationDto, UpdateMedicationDto } from './dto/medication.dto';
import { PaginationQueryDto, toPage } from '../common/dto/pagination-query.dto';
import { calendarDate, dayKeyOf } from '../common/dto/field-rules';
import { rethrowGone } from '../common/helpers/record-gone';

/** « Tous les N mois » : au-delà de cinq ans, c'est une faute de frappe. */
const MAX_INTERVAL_MONTHS = 60;

interface ScheduleFields {
  frequency: string;
  intervalHours: number | null;
  intervalCount: number | null;
  times: string[];
}

/**
 * Rythme cohérent avec la fréquence : l'intervalle qui la concerne est requis, l'autre effacé.
 * « Toutes les N heures » part d'une seule heure (la première), les autres se déduisent.
 */
function normalizeMedicationSchedule(input: ScheduleFields): ScheduleFields {
  const { frequency } = input;
  const everyHours = frequency === 'every_x_hours';
  const everyCount =
    frequency === 'every_x_days' || frequency === 'every_x_months';
  if (everyHours && input.intervalHours == null) {
    throw new BadRequestException(
      'intervalHours is required when frequency is every_x_hours.',
    );
  }
  if (everyCount && input.intervalCount == null) {
    throw new BadRequestException(
      `intervalCount is required when frequency is ${frequency}.`,
    );
  }
  if (
    frequency === 'every_x_months' &&
    (input.intervalCount ?? 0) > MAX_INTERVAL_MONTHS
  ) {
    throw new BadRequestException(
      `intervalCount must not exceed ${MAX_INTERVAL_MONTHS} months.`,
    );
  }
  const times = [...input.times].sort();
  return {
    frequency,
    intervalHours: everyHours ? input.intervalHours : null,
    intervalCount: everyCount ? input.intervalCount : null,
    times: everyHours ? times.slice(0, 1) : times,
  };
}

/** La date de fin ne peut pas précéder la date de début (même règle que les rappels de vaccin). */
function assertEndDateValid(startDate: Date, endDate: Date | null) {
  if (endDate && dayKeyOf(endDate) < dayKeyOf(startDate)) {
    throw new BadRequestException(
      'endDate must be greater than or equal to startDate.',
    );
  }
}

/** Traitement à écrire, règles entre champs vérifiées (400). Sert aussi à l'import d'un carnet. */
export function medicationData(dto: CreateMedicationDto) {
  const startDate = calendarDate(dto.startDate);
  const endDate = dto.endDate ? calendarDate(dto.endDate) : null;
  assertEndDateValid(startDate, endDate);
  return {
    kind: dto.kind ?? 'treatment',
    name: dto.name,
    dose: dto.dose,
    unit: dto.unit ?? null,
    ...normalizeMedicationSchedule({
      frequency: dto.frequency,
      intervalHours: dto.intervalHours ?? null,
      intervalCount: dto.intervalCount ?? null,
      times: dto.times ?? [],
    }),
    startDate,
    endDate,
    notes: dto.notes ?? null,
  };
}

const gone = rethrowGone('Medication not found');

@Injectable()
export class MedicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly animalsService: AnimalsService,
  ) {}

  async findAll(animalId: string, userId: string, page?: PaginationQueryDto) {
    await this.animalsService.assertOwned(animalId, userId);
    return this.prisma.medication.findMany({
      where: { animalId },
      orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
      ...toPage(page),
    });
  }

  async findOne(
    animalId: string,
    medicationId: string,
    userId: string,
    client: Prisma.TransactionClient = this.prisma,
  ) {
    await this.animalsService.assertOwned(animalId, userId, client);
    const medication = await client.medication.findFirst({
      where: { id: medicationId, animalId },
    });
    if (!medication) {
      throw new NotFoundException('Medication not found');
    }
    return medication;
  }

  async create(animalId: string, userId: string, dto: CreateMedicationDto) {
    await this.animalsService.assertWritable(animalId, userId);
    return this.prisma.medication.create({
      data: { animalId, ...medicationData(dto) },
    });
  }

  async update(
    animalId: string,
    medicationId: string,
    userId: string,
    dto: UpdateMedicationDto,
  ) {
    return this.animalsService.editRecord(animalId, userId, async (tx) => {
      const existing = await this.findOne(animalId, medicationId, userId, tx);
      const startDate =
        dto.startDate !== undefined
          ? calendarDate(dto.startDate)
          : existing.startDate;
      const endDate =
        dto.endDate === undefined
          ? existing.endDate
          : dto.endDate
            ? calendarDate(dto.endDate)
            : null;
      // Contrôle sur les valeurs finales (champ modifié, sinon valeur enregistrée ; null = effacée),
      // seulement si une date change : arrêter un traitement ancien reste toujours possible.
      if (dto.startDate !== undefined || dto.endDate !== undefined) {
        assertEndDateValid(startDate, endDate);
      }
      const data: Record<string, unknown> = {
        professionalVerifiedAt: null,
        professionalNumber: null,
        professionalCountry: null,
        professionalName: null,
      };
      if (dto.kind !== undefined) data.kind = dto.kind;
      if (dto.name !== undefined) data.name = dto.name;
      if (dto.dose !== undefined) data.dose = dto.dose;
      if (dto.unit !== undefined) data.unit = dto.unit;
      // Même principe pour le rythme : recalculé en entier dès qu'un de ses champs change.
      if (
        dto.frequency !== undefined ||
        dto.intervalHours !== undefined ||
        dto.intervalCount !== undefined ||
        dto.times !== undefined
      ) {
        Object.assign(
          data,
          normalizeMedicationSchedule({
            frequency: dto.frequency ?? existing.frequency,
            intervalHours:
              dto.intervalHours !== undefined
                ? dto.intervalHours
                : existing.intervalHours,
            intervalCount:
              dto.intervalCount !== undefined
                ? dto.intervalCount
                : existing.intervalCount,
            times: dto.times ?? existing.times ?? [],
          }),
        );
      }
      if (dto.startDate !== undefined) data.startDate = startDate;
      if (dto.endDate !== undefined) data.endDate = endDate;
      if (dto.notes !== undefined) data.notes = dto.notes;
      if (dto.active !== undefined) data.active = dto.active;
      return tx.medication
        .update({
          where: { id: medicationId },
          data,
        })
        .catch(gone);
    });
  }

  async remove(animalId: string, medicationId: string, userId: string) {
    await this.animalsService.assertWritable(animalId, userId);
    await this.findOne(animalId, medicationId, userId);
    return this.prisma.medication
      .delete({
        where: { id: medicationId },
      })
      .catch(gone);
  }
}
