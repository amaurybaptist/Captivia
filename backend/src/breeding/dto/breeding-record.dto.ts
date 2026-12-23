import {
  IsString,
  IsOptional,
  MaxLength,
  IsIn,
  IsInt,
  Min,
  Max,
  IsDateString,
} from 'class-validator';
import { IsValidDate } from '../../animals/dto/is-valid-date.decorator';
import {
  IsNotInFuture,
  OptionalNotNull,
  TrimToNull,
} from '../../common/dto/field-rules';

/** `laying`, `incubation`, `hatching` : espèces qui pondent (oiseaux, reptiles, amphibiens, poissons). */
export const BREEDING_EVENT_TYPES = [
  'heat',
  'mating',
  'pregnancy',
  'birth',
  'weaning',
  'laying',
  'incubation',
  'hatching',
] as const;
export type BreedingEventType = (typeof BREEDING_EVENT_TYPES)[number];

/** Une ponte d'amphibien ou de poisson se compte en milliers d'œufs. */
export const MAX_OFFSPRING_COUNT = 100_000;

/** Champs facultatifs communs (`null` = effacé). */
class BreedingOptionsDto {
  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(100)
  partnerName?: string | null;

  /** Nés, éclos ou œufs, selon l'événement. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_OFFSPRING_COUNT)
  offspringCount?: number | null;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;
}

export class CreateBreedingRecordDto extends BreedingOptionsDto {
  @IsString()
  @IsIn(BREEDING_EVENT_TYPES)
  eventType: BreedingEventType;

  @IsDateString()
  @IsValidDate()
  @IsNotInFuture()
  date: string;
}

export class UpdateBreedingRecordDto extends BreedingOptionsDto {
  @OptionalNotNull()
  @IsString()
  @IsIn(BREEDING_EVENT_TYPES)
  eventType?: BreedingEventType;

  @OptionalNotNull()
  @IsDateString()
  @IsValidDate()
  @IsNotInFuture()
  date?: string;
}
