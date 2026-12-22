import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  NotContains,
  ValidateNested,
} from 'class-validator';
import { CARE_TYPES, CareType } from '../../common/care-engine';
import type { CareStatus } from '../../grade/grade.service';

const INSTANT_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

/** Statut d'un soin de l'agenda : `type`, `sourceId` et `date` de l'élément, et le geste. */
export class OccurrenceStatusDto {
  @IsIn(CARE_TYPES, {
    message: `type must be one of: ${CARE_TYPES.join(', ')}`,
  })
  type: CareType;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  // PostgreSQL refuse l'octet nul : une clé qui en contient n'existe pas.
  @NotContains('\u0000', { message: 'sourceId is invalid' })
  sourceId: string;

  @IsString()
  @Matches(INSTANT_REGEX, {
    message: 'scheduledAt must be an ISO 8601 instant with its time zone',
  })
  scheduledAt: string;

  @IsIn(['done', 'skipped', 'pending'], {
    message: 'status must be done, skipped or pending',
  })
  status: CareStatus;

  /** Avec `pending` : rappeler ce soin dans N minutes ; `null` annule un report. */
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(120)
  snoozeMinutes?: number | null;
}

/** Plusieurs soins d'un coup (« tout ignorer »). */
export class OccurrenceStatusBatchDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => OccurrenceStatusDto)
  occurrences: OccurrenceStatusDto[];
}
