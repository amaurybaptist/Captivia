import {
  IsString,
  IsInt,
  IsOptional,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsUUID,
  MinLength,
  MaxLength,
  Max,
  Min,
  ArrayMaxSize,
} from 'class-validator';
import { Type } from 'class-transformer';
import { IsValidDate } from './is-valid-date.decorator';
import { IsPhotoSource } from './is-photo-source.decorator';
import {
  IsNotInFuture,
  OptionalNotNull,
  Trim,
  TrimToNull,
} from '../../common/dto/field-rules';

/** Moyen d'identification. Le numéro n'est jamais publié (page du QR code). */
export const IDENTIFICATION_TYPES = [
  'microchip',
  'tattoo',
  'ring',
  'other',
] as const;

/** Plus grand entier de la colonne `speciesId`. */
const MAX_INT4 = 2_147_483_647;

export const ARCHIVE_REASONS = ['deceased', 'rehomed', 'other'] as const;
export type ArchiveReason = (typeof ARCHIVE_REASONS)[number];

/** Champs facultatifs communs à la création et à la modification (`null` = effacé). */
class AnimalIdentityDto {
  @IsOptional()
  @IsDateString()
  @IsValidDate()
  @IsNotInFuture()
  birthDate?: string | null;

  @IsOptional()
  @IsString()
  @IsIn(['male', 'female', 'unknown'])
  sex?: string | null;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(64)
  identificationNumber?: string | null;

  @IsOptional()
  @IsString()
  @IsIn(IDENTIFICATION_TYPES)
  identificationType?: string | null;

  /** `null` : non précisé. */
  @IsOptional()
  @IsBoolean()
  sterilized?: boolean | null;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(500)
  distinctiveMarks?: string | null;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(500)
  allergies?: string | null;

  // Module F — parenté & groupement
  @IsOptional()
  @IsUUID()
  fatherId?: string | null;

  @IsOptional()
  @IsUUID()
  motherId?: string | null;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(100)
  groupName?: string | null;
}

export class CreateAnimalDto extends AnimalIdentityDto {
  @IsInt()
  @Min(1)
  @Max(MAX_INT4)
  @Type(() => Number)
  speciesId: number;

  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsPhotoSource()
  photos?: string[];
}

export class UpdateAnimalDto extends AnimalIdentityDto {
  @OptionalNotNull()
  @IsInt()
  @Min(1)
  @Max(MAX_INT4)
  @Type(() => Number)
  speciesId?: number;

  @OptionalNotNull()
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;

  /** Tableau vide : photo retirée. */
  @OptionalNotNull()
  @IsArray()
  @ArrayMaxSize(20)
  @IsPhotoSource()
  photos?: string[];
}

export class ArchiveAnimalDto {
  @IsString()
  @IsIn(ARCHIVE_REASONS)
  reason: ArchiveReason;
}
