import {
  IsString,
  IsOptional,
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsObject,
  MaxLength,
} from 'class-validator';
import { IsValidDate } from './is-valid-date.decorator';
import {
  IsNotInFuture,
  OptionalNotNull,
  Trim,
  StorableJson,
  TrimToNull,
} from '../../common/dto/field-rules';

/**
 * `vaccine` : ancienne façon de noter un vaccin, encore lue et acceptée (fiches déjà saisies,
 * applications installées). Les vaccins ont leur propre rubrique, avec rappel : /vaccinations.
 */
export const HEALTH_RECORD_TYPES = [
  'vaccine',
  'surgery',
  'specific_food',
  'medical_history',
  'analysis',
  'document',
] as const;
export type HealthRecordType = (typeof HEALTH_RECORD_TYPES)[number];

export class CreateHealthRecordDto {
  @IsString()
  @IsIn(HEALTH_RECORD_TYPES)
  type: HealthRecordType;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @IsDateString()
  @IsValidDate()
  @IsNotInFuture()
  date: string;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(5000)
  notes?: string | null;

  @IsOptional()
  @StorableJson()
  @IsObject()
  details?: Record<string, unknown> | null;
}

export class UpdateHealthRecordDto {
  @OptionalNotNull()
  @IsString()
  @IsIn(HEALTH_RECORD_TYPES)
  type?: HealthRecordType;

  @OptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string;

  @OptionalNotNull()
  @IsDateString()
  @IsValidDate()
  @IsNotInFuture()
  date?: string;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(5000)
  notes?: string | null;

  @IsOptional()
  @StorableJson()
  @IsObject()
  details?: Record<string, unknown> | null;
}
