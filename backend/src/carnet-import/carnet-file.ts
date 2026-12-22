import { BadRequestException, HttpException } from '@nestjs/common';
import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  CreateAnimalDto,
  IDENTIFICATION_TYPES,
} from '../animals/dto/animal.dto';
import { CreateHealthRecordDto } from '../animals/dto/health-record.dto';
import { healthRecordData } from '../animals/animal-health.service';
import {
  CARNET_FORMAT,
  CARNET_VERSION,
} from '../animals/carnet-export.service';
import { isPhotoSource } from '../animals/dto/is-photo-source.decorator';
import { measurementData } from '../animal-measurements/animal-measurements.service';
import { CreateAnimalMeasurementDto } from '../animal-measurements/dto/measurement.dto';
import { breedingData } from '../breeding/breeding.service';
import { CreateBreedingRecordDto } from '../breeding/dto/breeding-record.dto';
import { cleanText } from '../common/dto/text-rules';
import { CreateEnvironmentReadingDto } from '../environment-readings/dto/environment-reading.dto';
import { readingValues } from '../environment-readings/environment-readings.service';
import { CreateMedicationDto } from '../medications/dto/medication.dto';
import { medicationData } from '../medications/medications.service';
import {
  CreateActionLogDto,
  CreateRoutineDto,
} from '../routines/dto/routine.dto';
import { routineData } from '../routines/routines.service';
import { CreateVaccinationDto } from '../vaccinations/dto/vaccination.dto';
import { vaccinationData } from '../vaccinations/vaccinations.service';
import {
  CreateVetAppointmentDto,
  VET_APPOINTMENT_STATUSES,
} from '../vet-appointments/dto/vet-appointment.dto';
import { vetAppointmentData } from '../vet-appointments/vet-appointments.service';

/** Le fichier n'est pas un carnet exporté par Captivia. */
export const CARNET_FORMAT_CODE = 'CARNET_IMPORT_FORMAT';
/** Le fichier vient d'une version plus récente de l'app. */
export const CARNET_VERSION_CODE = 'CARNET_IMPORT_VERSION';
/** Une rubrique dépasse `MAX_ENTRIES`. */
export const CARNET_TOO_LARGE_CODE = 'CARNET_IMPORT_TOO_LARGE';

/** Entrées par rubrique : dix ans de pesées hebdomadaires en font 520. */
export const MAX_ENTRIES = 2000;

/** Aucune donnée de Captivia n'est aussi imbriquée : au-delà, c'est un fichier fabriqué. */
const MAX_DEPTH = 12;

type Row = Record<string, unknown>;

const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const refuse = (code: string, message: string) =>
  new BadRequestException({ statusCode: 400, code, message });

/** Texte nettoyé à toute profondeur, clés comprises : le fichier a pu être écrit par n'importe qui. */
function cleaned(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return cleanText(value);
  if (typeof value !== 'object' || value === null) return value;
  if (depth >= MAX_DEPTH) return null;
  if (Array.isArray(value))
    return value.map((item) => cleaned(item, depth + 1));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      cleanText(key),
      cleaned(item, depth + 1),
    ]),
  );
}

/** Champs connus du DTO seulement, règles de la création appliquées. `null` : entrée refusée. */
function accepted<T extends object>(
  type: ClassConstructor<T>,
  row: Row,
): T | null {
  const dto = plainToInstance(type, row);
  return validateSync(dto, { whitelist: true }).length === 0 ? dto : null;
}

/** Une rubrique : comment une ligne du fichier devient une ligne à écrire. */
function section<T extends object, D extends object>(
  type: ClassConstructor<T>,
  toData: (dto: T, row: Row) => D,
) {
  return (rows: unknown[]): { data: D[]; skipped: number } => {
    const data: D[] = [];
    for (const row of rows) {
      const dto = isRow(row) ? accepted(type, row) : null;
      if (!dto) continue;
      try {
        data.push(toData(dto, row as Row));
      } catch (error) {
        // Règle entre champs non tenue (fin avant le début…) : la ligne est laissée de côté.
        if (!(error instanceof HttpException)) throw error;
      }
    }
    return { data, skipped: rows.length - data.length };
  };
}

const pastInstant = (value: unknown): Date | null => {
  const date = typeof value === 'string' ? new Date(value) : null;
  const time = date?.getTime() ?? NaN;
  return time > Date.UTC(1900, 0, 1) && time <= Date.now() ? date : null;
};

const SECTIONS = {
  healthRecords: section(CreateHealthRecordDto, healthRecordData),
  measurements: section(CreateAnimalMeasurementDto, measurementData),
  vaccinations: section(CreateVaccinationDto, vaccinationData),
  medications: section(CreateMedicationDto, (dto, row) => ({
    ...medicationData(dto),
    active: row.active !== false,
  })),
  vetAppointments: section(CreateVetAppointmentDto, (dto, row) => ({
    ...vetAppointmentData(dto),
    status:
      VET_APPOINTMENT_STATUSES.find((status) => status === row.status) ??
      'scheduled',
  })),
  // Repris même sans Premium : ces entrées existent déjà, elles se liront sans se modifier.
  breedingRecords: section(CreateBreedingRecordDto, breedingData),
  routines: section(CreateRoutineDto, routineData),
  environmentReadings: section(CreateEnvironmentReadingDto, (dto) => {
    const takenAt = pastInstant(dto.takenAt);
    if (!takenAt) throw new BadRequestException('takenAt is required.');
    return { ...readingValues(dto), takenAt };
  }),
  actionLogs: section(CreateActionLogDto, (dto, row) => {
    const doneAt = pastInstant(row.doneAt);
    if (!doneAt) throw new BadRequestException('doneAt is required.');
    return { type: dto.type, note: dto.note ?? null, doneAt };
  }),
};
export type CarnetSection = keyof typeof SECTIONS;
export const CARNET_SECTIONS = Object.keys(SECTIONS) as CarnetSection[];

export type CarnetData = {
  [K in CarnetSection]: ReturnType<(typeof SECTIONS)[K]>['data'];
};

export interface ReadCarnet {
  animal: CreateAnimalDto;
  data: CarnetData;
  /** Entrées reprises et laissées de côté, par rubrique. */
  counts: Record<CarnetSection, { kept: number; skipped: number }>;
}

/** Une photo n'est reprise que contenue dans le fichier : une adresse, elle, peut pister ou disparaître. */
const embeddedPhotos = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [])
    .filter(
      (photo): photo is string =>
        typeof photo === 'string' &&
        photo.startsWith('data:') &&
        isPhotoSource(photo),
    )
    .slice(0, 1);

/** L'identité, champ par champ : un champ refusé est vidé, seuls le nom et l'espèce sont requis. */
function readAnimal(source: Row): CreateAnimalDto | null {
  const identity: Row = {
    name: source.name,
    speciesId: source.speciesId,
  };
  if (!accepted(CreateAnimalDto, identity)) return null;
  const text = (key: string): Row => ({ [key]: source[key] ?? null });
  for (const field of [
    text('birthDate'),
    text('sex'),
    text('notes'),
    text('sterilized'),
    text('distinctiveMarks'),
    text('allergies'),
    text('groupName'),
    {
      ...text('identificationNumber'),
      identificationType: IDENTIFICATION_TYPES.find(
        (type) => type === source.identificationType,
      ),
    },
  ]) {
    if (accepted(CreateAnimalDto, { ...identity, ...field }))
      Object.assign(identity, field);
  }
  return accepted(CreateAnimalDto, {
    ...identity,
    photos: embeddedPhotos(source.photos),
  });
}

/**
 * Lit un carnet exporté (`CarnetExportService`). Les identifiants du fichier, l'ancien propriétaire,
 * le lien public, l'avis de recherche et la parenté ne sont pas repris. Chaque entrée passe par les
 * règles de sa création ; celles qui ne les tiennent pas sont comptées et laissées de côté.
 */
export function readCarnet(file: unknown): ReadCarnet {
  if (!isRow(file) || !isRow(file.animal) || !isRow(file.sections)) {
    throw refuse(CARNET_FORMAT_CODE, 'This file is not a Captivia record.');
  }
  // Les premiers exports ne portaient ni format ni version : même contenu que la version 1.
  const { format = CARNET_FORMAT, version = CARNET_VERSION } = file;
  if (format !== CARNET_FORMAT || !Number.isInteger(version)) {
    throw refuse(CARNET_FORMAT_CODE, 'This file is not a Captivia record.');
  }
  if ((version as number) > CARNET_VERSION) {
    throw refuse(
      CARNET_VERSION_CODE,
      'This record comes from a newer version of Captivia.',
    );
  }
  const { photos } = file.animal;
  const animal = readAnimal({
    ...(cleaned({ ...file.animal, photos: null }) as Row),
    photos,
  });
  if (!animal) {
    throw refuse(CARNET_FORMAT_CODE, 'The record has no name or species.');
  }

  const data = {} as Record<CarnetSection, object[]>;
  const counts = {} as ReadCarnet['counts'];
  for (const name of CARNET_SECTIONS) {
    const rows = file.sections[name] ?? [];
    if (!Array.isArray(rows)) {
      throw refuse(CARNET_FORMAT_CODE, `The section ${name} is unreadable.`);
    }
    if (rows.length > MAX_ENTRIES) {
      throw refuse(
        CARNET_TOO_LARGE_CODE,
        `The section ${name} has more than ${MAX_ENTRIES} entries.`,
      );
    }
    const read = SECTIONS[name](rows.map((row) => cleaned(row)));
    data[name] = read.data;
    counts[name] = { kept: read.data.length, skipped: read.skipped };
  }
  return { animal, data: data as unknown as CarnetData, counts };
}
