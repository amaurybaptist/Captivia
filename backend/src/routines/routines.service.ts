import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateRoutineDto,
  UpdateRoutineDto,
  CreateActionLogDto,
  RoutineListQueryDto,
} from './dto/routine.dto';
import { ensureAnimalOwnership } from '../common/helpers/ownership.helper';
import { toPage } from '../common/dto/pagination-query.dto';
import {
  SCHEDULE_TIME_REGEX,
  normalizeSchedule,
} from '../common/care-occurrences';
import { translateRoutineName } from '../common/routine-names';

/**
 * « Une seule fois » sans date valide (YYYY-MM-DD) ne se déclencherait jamais
 * (`matchesSchedule`) : refusé en 400 plutôt qu'enregistré silencieusement.
 */
function assertOnceHasDate(frequency: string, schedule: unknown): void {
  const sch = normalizeSchedule(schedule);
  const recurrence = sch.recurrence ?? frequency;
  if ((recurrence === 'once' || frequency === 'once') && !sch.date) {
    throw new BadRequestException(
      'schedule.date (YYYY-MM-DD) is required for a one-time routine.',
    );
  }
}

/** Bornes des champs numériques d'un horaire. */
const SCHEDULE_BOUNDS: Record<string, [number, number]> = {
  weekDay: [0, 6],
  dayOfMonth: [1, 31],
  intervalHours: [1, 24],
};

/**
 * Le moteur ignore une valeur hors bornes : une heure « 25:00 » donnerait une routine qui ne sonne
 * jamais. Elle est refusée à l'enregistrement, avec le nom du champ.
 */
function assertScheduleValues(schedule: Record<string, unknown>): void {
  const { time } = schedule;
  if (
    time !== undefined &&
    (typeof time !== 'string' || !SCHEDULE_TIME_REGEX.test(time))
  ) {
    throw new BadRequestException('schedule.time must be HH:mm (00:00-23:59).');
  }
  for (const [field, [min, max]] of Object.entries(SCHEDULE_BOUNDS)) {
    const value = schedule[field];
    if (value === undefined || value === null) continue;
    if (
      !Number.isInteger(value) ||
      Number(value) < min ||
      Number(value) > max
    ) {
      throw new BadRequestException(
        `schedule.${field} must be an integer between ${min} and ${max}.`,
      );
    }
  }
}

/**
 * Horaire tel que l'interface le lit : les jours des modèles (« monday ») deviennent des numéros
 * (0 = dimanche), et `weekDay` est toujours rempli pour une routine hebdomadaire.
 */
export function scheduleView(schedule: Prisma.JsonValue): Prisma.JsonValue {
  const { days, weekDay } = normalizeSchedule(schedule);
  if (!days || typeof schedule !== 'object' || Array.isArray(schedule)) {
    return schedule;
  }
  return {
    ...schedule,
    days,
    weekDay:
      weekDay !== undefined && days.includes(weekDay) ? weekDay : days[0],
  };
}

/** Routine rendue dans la langue voulue (nom recommandé traduit, nom personnel inchangé). */
export function routineView<
  T extends { name?: string | null; schedule: Prisma.JsonValue },
>(routine: T, locale: string): T {
  return {
    ...routine,
    ...(routine.name
      ? { name: translateRoutineName(routine.name, locale) }
      : {}),
    schedule: scheduleView(routine.schedule),
  };
}

/** Langue demandée, sinon celle du compte. */
export async function routineLocale(
  prisma: PrismaService,
  userId: string,
  requested?: string,
): Promise<string> {
  if (requested) return requested;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { locale: true },
  });
  return user?.locale ?? 'fr';
}

@Injectable()
export class RoutinesService {
  constructor(private readonly prisma: PrismaService) {}

  async createRoutine(
    userId: string,
    animalId: string,
    createRoutineDto: CreateRoutineDto,
    requestedLocale?: string,
  ) {
    await ensureAnimalOwnership(this.prisma, animalId, userId);
    assertScheduleValues(createRoutineDto.schedule);
    assertOnceHasDate(createRoutineDto.frequency, createRoutineDto.schedule);

    const routine = await this.prisma.routine.create({
      data: {
        animalId,
        name: createRoutineDto.name || undefined,
        type: createRoutineDto.type,
        frequency: createRoutineDto.frequency,
        schedule: createRoutineDto.schedule,
        active:
          createRoutineDto.active !== undefined
            ? createRoutineDto.active
            : true,
      },
    });
    return routineView(
      routine,
      await routineLocale(this.prisma, userId, requestedLocale),
    );
  }

  async findAllRoutines(
    userId: string,
    animalId: string,
    query?: Partial<RoutineListQueryDto>,
  ) {
    await ensureAnimalOwnership(this.prisma, animalId, userId);
    const locale = await routineLocale(this.prisma, userId, query?.locale);
    const routines = await this.prisma.routine.findMany({
      where: { animalId },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      ...toPage(query),
    });
    return routines.map((routine) => routineView(routine, locale));
  }

  async getRoutine(
    userId: string,
    animalId: string,
    routineId: string,
    requestedLocale?: string,
  ) {
    const routine = await this.findOneRoutine(userId, animalId, routineId);
    return routineView(
      routine,
      await routineLocale(this.prisma, userId, requestedLocale),
    );
  }

  async findOneRoutine(userId: string, animalId: string, routineId: string) {
    const routine = await this.prisma.routine.findUnique({
      where: { id: routineId },
      include: { animal: true },
    });

    if (!routine) {
      throw new NotFoundException('Routine not found');
    }

    if (routine.animalId !== animalId || routine.animal.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    return routine;
  }

  async updateRoutine(
    userId: string,
    animalId: string,
    routineId: string,
    updateRoutineDto: UpdateRoutineDto,
    requestedLocale?: string,
  ) {
    const existing = await this.findOneRoutine(userId, animalId, routineId);
    if (updateRoutineDto.schedule) {
      assertScheduleValues(updateRoutineDto.schedule);
    }
    // Contrôle sur la fréquence et le planning finaux, seulement s'ils changent (une pause
    // reste possible pour une ancienne routine).
    if (
      updateRoutineDto.frequency !== undefined ||
      updateRoutineDto.schedule !== undefined
    ) {
      assertOnceHasDate(
        updateRoutineDto.frequency ?? existing.frequency,
        updateRoutineDto.schedule ?? existing.schedule,
      );
    }

    const routine = await this.prisma.routine.update({
      where: { id: routineId },
      data: updateRoutineDto,
    });
    return routineView(
      routine,
      await routineLocale(this.prisma, userId, requestedLocale),
    );
  }

  async deleteRoutine(userId: string, animalId: string, routineId: string) {
    await this.findOneRoutine(userId, animalId, routineId);

    return this.prisma.routine.delete({
      where: { id: routineId },
    });
  }

  async logAction(
    userId: string,
    animalId: string,
    createActionLogDto: CreateActionLogDto,
  ) {
    await ensureAnimalOwnership(this.prisma, animalId, userId);

    return this.prisma.actionLog.create({
      data: {
        animalId,
        type: createActionLogDto.type,
        note: createActionLogDto.note || null,
      },
    });
  }

  async getHistory(
    userId: string,
    animalId: string,
    limit = 100,
    offset = 0,
    requestedLocale?: string,
  ) {
    await ensureAnimalOwnership(this.prisma, animalId, userId);
    const locale = await routineLocale(this.prisma, userId, requestedLocale);
    const entries = await this.prisma.actionLog.findMany({
      where: { animalId },
      orderBy: [{ doneAt: 'desc' }, { id: 'asc' }],
      take: limit,
      skip: offset,
    });
    // Une routine cochée inscrit son nom : il suit la langue, comme la routine.
    return entries.map((entry) => ({
      ...entry,
      note: translateRoutineName(entry.note, locale),
    }));
  }

  async deleteHistoryEntry(userId: string, animalId: string, logId: string) {
    const log = await this.prisma.actionLog.findUnique({
      where: { id: logId },
      include: { animal: true },
    });

    if (!log) {
      throw new NotFoundException('History entry not found');
    }

    if (log.animalId !== animalId || log.animal.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    return this.prisma.actionLog.delete({
      where: { id: logId },
    });
  }
}
