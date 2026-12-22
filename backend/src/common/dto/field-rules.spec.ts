import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { UpdateAnimalDto } from '../../animals/dto/animal.dto';
import {
  CreateHealthRecordDto,
  UpdateHealthRecordDto,
} from '../../animals/dto/health-record.dto';
import { UpdateAnimalMeasurementDto } from '../../animal-measurements/dto/measurement.dto';
import { UpdateBreedingRecordDto } from '../../breeding/dto/breeding-record.dto';
import {
  CreateMedicationDto,
  UpdateMedicationDto,
} from '../../medications/dto/medication.dto';
import { UpdateVaccinationDto } from '../../vaccinations/dto/vaccination.dto';
import {
  CreateVetAppointmentDto,
  UpdateVetAppointmentDto,
} from '../../vet-appointments/dto/vet-appointment.dto';
import { calendarDate } from './field-rules';

/** Champs refusés, dans l'ordre des noms. */
function rejected(dto: new () => object, body: object): string[] {
  return validateSync(plainToInstance(dto, body))
    .map((e) => e.property)
    .sort();
}

const inDays = (n: number) =>
  new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

describe('Règles de champ du carnet', () => {
  it.each([
    [UpdateAnimalDto, ['name', 'photos', 'speciesId']],
    [UpdateHealthRecordDto, ['date', 'title', 'type']],
    [
      UpdateMedicationDto,
      ['active', 'dose', 'frequency', 'kind', 'name', 'startDate', 'times'],
    ],
    [UpdateVetAppointmentDto, ['date', 'reminderDays', 'status', 'vetName']],
    [UpdateVaccinationDto, ['date', 'name']],
    [UpdateAnimalMeasurementDto, ['measuredAt']],
    [UpdateBreedingRecordDto, ['date', 'eventType']],
  ])(
    '%p : null refusé sur les champs obligatoires de la base (400, pas 500)',
    (dto: new () => object, fields) => {
      const body = Object.fromEntries(fields.map((f) => [f, null]));
      expect(rejected(dto, body)).toEqual(fields);
      expect(rejected(dto, {})).toEqual([]);
    },
  );

  it('null reste accepté là où il efface', () => {
    expect(
      rejected(UpdateAnimalDto, {
        birthDate: null,
        sex: null,
        notes: null,
        identificationNumber: null,
        identificationType: null,
        sterilized: null,
        distinctiveMarks: null,
        allergies: null,
        fatherId: null,
        motherId: null,
        groupName: null,
      }),
    ).toEqual([]);
    expect(
      rejected(UpdateMedicationDto, {
        unit: null,
        endDate: null,
        intervalHours: null,
        intervalCount: null,
        notes: null,
      }),
    ).toEqual([]);
    expect(rejected(UpdateVetAppointmentDto, { reminderHours: null })).toEqual(
      [],
    );
    expect(rejected(UpdateVaccinationDto, { nextDueDate: null })).toEqual([]);
    expect(rejected(UpdateAnimalMeasurementDto, { heightCm: null })).toEqual(
      [],
    );
  });

  it('un texte facultatif vidé devient null, un texte est débarrassé de ses espaces', () => {
    const dto = plainToInstance(UpdateAnimalDto, {
      allergies: '   ',
      identificationNumber: ' 250269812345678 ',
      name: ' Rex ',
    });
    expect(dto).toMatchObject({
      allergies: null,
      identificationNumber: '250269812345678',
      name: 'Rex',
    });
  });

  it.each(['2026-W10', '2026-02-30', '0026-03-01', '2026-10', 'demain'])(
    'acte de santé daté « %s » : refusé',
    (date) => {
      expect(
        rejected(CreateHealthRecordDto, {
          type: 'surgery',
          title: 'Détartrage',
          date,
        }),
      ).toEqual(['date']);
    },
  );

  it('acte de santé : titre blanc refusé', () => {
    expect(
      rejected(CreateHealthRecordDto, {
        type: 'surgery',
        title: '   ',
        date: '2026-01-10',
      }),
    ).toEqual(['title']);
  });

  it('un fait passé ne se date pas dans le futur ; le lendemain reste toléré (fuseaux)', () => {
    expect(rejected(UpdateAnimalDto, { birthDate: inDays(2) })).toEqual([
      'birthDate',
    ]);
    expect(rejected(UpdateAnimalDto, { birthDate: inDays(1) })).toEqual([]);
    expect(rejected(UpdateVaccinationDto, { date: inDays(3) })).toEqual([
      'date',
    ]);
    // Une échéance, un début de traitement ou un rendez-vous sont faits pour être à venir.
    expect(
      rejected(UpdateVaccinationDto, { nextDueDate: inDays(300) }),
    ).toEqual([]);
    expect(rejected(UpdateMedicationDto, { startDate: inDays(30) })).toEqual(
      [],
    );
  });

  it('heures de prise : HH:mm, sans doublon, douze au plus', () => {
    const base = {
      name: 'Métacam',
      dose: '0,5',
      frequency: 'daily',
      startDate: '2026-10-01',
    };
    const withTimes = (times: unknown) =>
      rejected(CreateMedicationDto, { ...base, times });
    expect(withTimes(['08:00', '20:30'])).toEqual([]);
    expect(withTimes(['8:00'])).toEqual(['times']);
    expect(withTimes(['24:00'])).toEqual(['times']);
    expect(withTimes(['08:00', '08:00'])).toEqual(['times']);
    expect(
      withTimes(
        Array.from(
          { length: 13 },
          (_, h) => `${String(h).padStart(2, '0')}:00`,
        ),
      ),
    ).toEqual(['times']);
  });

  it('rendez-vous : rappel de 1 à 24 heures avant', () => {
    const base = { vetName: 'Dr Martin', date: '2026-10-01T10:00:00.000Z' };
    const withHours = (reminderHours: unknown) =>
      rejected(CreateVetAppointmentDto, { ...base, reminderHours });
    expect(withHours(2)).toEqual([]);
    expect(withHours(null)).toEqual([]);
    expect(withHours(0)).toEqual(['reminderHours']);
    expect(withHours(25)).toEqual(['reminderHours']);
  });

  it('un jour calendaire garde le jour écrit', () => {
    expect(calendarDate('2026-10-01T22:00:00-04:00').toISOString()).toBe(
      '2026-10-01T00:00:00.000Z',
    );
  });
});
