import {
  ArrayMaxSize,
  ArrayUnique,
  IsString,
  IsNotEmpty,
  IsOptional,
  MaxLength,
  IsArray,
  IsIn,
  IsInt,
  Matches,
  Min,
  Max,
  IsDateString,
  IsBoolean,
} from 'class-validator';
import { IsValidDate } from '../../animals/dto/is-valid-date.decorator';
import {
  OptionalNotNull,
  TIME_OF_DAY_PATTERN,
  Trim,
  TrimToNull,
} from '../../common/dto/field-rules';

export const MEDICATION_FREQUENCIES = [
  'daily',
  'every_x_hours',
  'weekly',
  'every_x_days',
  'every_x_months',
] as const;
export type MedicationFrequency = (typeof MEDICATION_FREQUENCIES)[number];

export const MEDICATION_KINDS = [
  'treatment',
  'dewormer',
  'antiparasitic',
  'supplement',
] as const;
export type MedicationKind = (typeof MEDICATION_KINDS)[number];

/** Plafond d'heures de prise par jour (même valeur que la contrainte SQL). */
export const MAX_INTAKE_TIMES = 12;

/** Champs facultatifs communs (`null` = effacé). Les règles entre champs sont dans le service. */
class MedicationOptionsDto {
  @OptionalNotNull()
  @IsString()
  @IsIn(MEDICATION_KINDS)
  kind?: MedicationKind;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(20)
  unit?: string | null;

  /** Requis avec `every_x_hours`, effacé avec les autres fréquences. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(24)
  intervalHours?: number | null;

  /** « Tous les N jours / mois » : requis avec ces deux fréquences, effacé avec les autres. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  intervalCount?: number | null;

  /** Heures de prise « HH:mm », heure locale. Vide : 08:00. */
  @OptionalNotNull()
  @IsArray()
  @ArrayMaxSize(MAX_INTAKE_TIMES)
  @ArrayUnique()
  @IsString({ each: true })
  @Matches(TIME_OF_DAY_PATTERN, {
    each: true,
    message: 'each value in times must be a time of day (HH:mm)',
  })
  times?: string[];

  @IsOptional()
  @IsDateString()
  @IsValidDate()
  endDate?: string | null;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;
}

export class CreateMedicationDto extends MedicationOptionsDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  dose: string;

  @IsString()
  @IsIn(MEDICATION_FREQUENCIES)
  frequency: MedicationFrequency;

  @IsDateString()
  @IsValidDate()
  startDate: string;
}

export class UpdateMedicationDto extends MedicationOptionsDto {
  @OptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @OptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  dose?: string;

  @OptionalNotNull()
  @IsString()
  @IsIn(MEDICATION_FREQUENCIES)
  frequency?: MedicationFrequency;

  @OptionalNotNull()
  @IsDateString()
  @IsValidDate()
  startDate?: string;

  @OptionalNotNull()
  @IsBoolean()
  active?: boolean;
}
