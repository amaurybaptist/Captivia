import {
  IsString,
  IsNotEmpty,
  IsOptional,
  MaxLength,
  IsDateString,
  Matches,
} from 'class-validator';
import { IsValidDate } from '../../animals/dto/is-valid-date.decorator';
import {
  IsNotInFuture,
  OptionalNotNull,
  Trim,
  TrimToNull,
} from '../../common/dto/field-rules';

/** Champs facultatifs communs (`null` = effacé). */
class VaccinationOptionsDto {
  @IsOptional()
  @IsDateString()
  @IsValidDate()
  nextDueDate?: string | null;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(100)
  batchNumber?: string | null;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(100)
  vetName?: string | null;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(200)
  barcode?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(160000)
  @Matches(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/)
  labelPhoto?: string | null;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class CreateVaccinationDto extends VaccinationOptionsDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @IsDateString()
  @IsValidDate()
  @IsNotInFuture()
  date: string;
}

export class UpdateVaccinationDto extends VaccinationOptionsDto {
  @OptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @OptionalNotNull()
  @IsDateString()
  @IsValidDate()
  @IsNotInFuture()
  date?: string;
}
