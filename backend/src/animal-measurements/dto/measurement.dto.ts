import {
  IsOptional,
  IsNumber,
  IsString,
  IsPositive,
  Max,
  IsDateString,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { IsValidDate } from '../../animals/dto/is-valid-date.decorator';
import {
  IsNotInFuture,
  OptionalNotNull,
  TrimToNull,
} from '../../common/dto/field-rules';

/** Poids et taille : strictement positifs (un poids de 0 ou négatif est une erreur de saisie). */
class MeasurementValuesDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  @Max(10000)
  weightKg?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  @Max(10000)
  heightCm?: number | null;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class CreateAnimalMeasurementDto extends MeasurementValuesDto {
  @IsDateString()
  @IsValidDate()
  @IsNotInFuture()
  measuredAt: string;
}

export class UpdateAnimalMeasurementDto extends MeasurementValuesDto {
  @OptionalNotNull()
  @IsDateString()
  @IsValidDate()
  @IsNotInFuture()
  measuredAt?: string;
}
